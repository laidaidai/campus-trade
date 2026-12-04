/**
 * AI Agent 核心 —— 真流式 tool-calling 循环 + 纵深安全护栏
 *
 * 关键设计：
 *   1. streamLLM 是真正的异步生成器：每从上游 SSE 读到一个 delta 片段就立刻 yield，
 *      controller 立即 res.write 推给前端，彻底消除缓冲等待与“整段弹出”。
 *   2. 支持外部 AbortSignal 透传（客户端断开或点击停止生成时立刻中止上游请求）。
 *   3. 集成三层安全护栏（前置注入/越界拦截 + 不可覆写系统边界 + 输出流式熔断），
 *      确保 AI 严格限定在校园二手交易平台范围内且防提示词破解。
 */

import { getAiConfig } from '../../config/ai';
import { toolDefinitions, executeTool, ProductCard } from './tools';
import {
  REFUSAL_OFF_TOPIC,
  buildGuardedSystemPrompt,
  checkUserMessage,
  hasOutputViolation,
  sanitizeConversationHistory,
  wrapUntrustedUserMessage,
} from './guardrail';

export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

export interface ChatMessage {
  role: ChatRole;
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

/** Agent 对外抛出的事件，controller 负责转成 SSE */
export type AgentEvent =
  | { type: 'delta'; content: string }
  | { type: 'replace'; content: string }
  | { type: 'tool_start'; name: string }
  | { type: 'cards'; cards: ProductCard[] }
  | { type: 'done' }
  | { type: 'error'; message: string };

type StreamChunk =
  | { kind: 'delta'; content: string }
  | { kind: 'finish'; content: string; toolCalls: ToolCall[] };

/**
 * 合并超时信号与外部取消信号，任一触发即中止上游 fetch
 */
function createLinkedController(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    abort: () => controller.abort(),
    isTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * 真正的流式 Chat Completions 异步生成器：
 * 边从上游 SSE 读取边 yield delta，不攒数组。
 */
async function* streamLLM(
  messages: ChatMessage[],
  options: { allowTools: boolean; signal?: AbortSignal }
): AsyncGenerator<StreamChunk> {
  const cfg = getAiConfig();
  const activeTools = options.allowTools
    ? toolDefinitions.filter((t) => (cfg.enabledTools as string[]).includes(t.function.name))
    : [];

  const linked = createLinkedController(cfg.timeoutMs, options.signal);

  try {
    const payload: Record<string, unknown> = {
      model: cfg.model,
      messages,
      max_tokens: cfg.maxTokens,
      temperature: cfg.temperature,
      stream: true,
    };
    if (activeTools.length > 0) {
      payload.tools = activeTools;
      payload.tool_choice = 'auto';
    }

    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal: linked.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let upstreamHint = text.slice(0, 300);
      try {
        const parsed = JSON.parse(text) as {
          error?: { message?: string; code?: string } | string;
          message?: string;
        };
        const msg =
          typeof parsed.error === 'string'
            ? parsed.error
            : parsed.error?.message || parsed.message;
        if (msg) {
          upstreamHint = `${msg}${
            parsed.error && typeof parsed.error !== 'string' && parsed.error.code
              ? ` (code=${parsed.error.code})`
              : ''
          }`;
        }
      } catch {
        /* 纯文本响应保持原样 */
      }
      console.error(`[AI] 上游错误 ${res.status}: ${upstreamHint}`);
      throw new Error(`AI 接口返回 ${res.status}: ${upstreamHint}`);
    }

    if (!res.body) throw new Error('AI 接口未返回流式响应');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    const toolCallMap = new Map<number, { id: string; name: string; args: string }>();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const dataStr = line.slice(5).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          let chunk: any;
          try {
            chunk = JSON.parse(dataStr);
          } catch {
            continue;
          }

          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;

          if (typeof delta.content === 'string' && delta.content) {
            content += delta.content;
            yield { kind: 'delta', content: delta.content };
          }

          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = typeof tc.index === 'number' ? tc.index : 0;
              const entry = toolCallMap.get(idx) ?? { id: '', name: '', args: '' };
              if (tc.id) entry.id = tc.id;
              if (tc.function?.name) entry.name += tc.function.name;
              if (tc.function?.arguments) entry.args += tc.function.arguments;
              toolCallMap.set(idx, entry);
            }
          }
        }
      }
    } finally {
      reader.cancel().catch(() => {});
    }

    const toolCalls: ToolCall[] = [...toolCallMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .filter(([, v]) => v.name)
      .map(([idx, v]) => ({
        id: v.id || `call_${idx}`,
        type: 'function' as const,
        function: { name: v.name, arguments: v.args || '{}' },
      }));

    yield { kind: 'finish', content, toolCalls };
  } catch (err) {
    if (linked.isTimedOut()) {
      throw new Error('AI_TIMEOUT');
    }
    throw err;
  } finally {
    linked.cleanup();
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 护栏拦截时也以轻量流式节奏逐片吐出，保持前端一致的打字机观感
 */
async function* streamStaticReply(
  text: string,
  signal?: AbortSignal
): AsyncGenerator<AgentEvent> {
  const chars = Array.from(text);
  const step = 4;
  for (let i = 0; i < chars.length; i += step) {
    if (signal?.aborted) return;
    yield { type: 'delta', content: chars.slice(i, i + step).join('') };
    await sleep(14);
  }
  yield { type: 'done' };
}

/**
 * 运行 Agent，以异步生成器实时产出 SSE 事件。
 */
export async function* runAgent(params: {
  userId: number;
  username: string;
  history: ChatMessage[];
  userMessage: string;
  signal?: AbortSignal;
}): AsyncGenerator<AgentEvent> {
  const cfg = getAiConfig();
  if (!cfg.enabled) {
    yield { type: 'error', message: 'AI 助手未启用，请联系管理员配置 AI_API_KEY' };
    return;
  }

  // 第一层防御：前置输入护栏（零 token 拦截越狱注入与明显站外任务）
  const guard = checkUserMessage(params.userMessage);
  if (!guard.allowed && guard.reply) {
    yield* streamStaticReply(guard.reply, params.signal);
    return;
  }

  // 第二层防御：清洗历史 + 不可覆写系统边界 + 用户输入数据定界
  const safeHistory = sanitizeConversationHistory(
    params.history.slice(-cfg.maxHistoryMessages)
  );
  const messages: ChatMessage[] = [
    { role: 'system', content: buildGuardedSystemPrompt(cfg.systemPrompt, params.username) },
    ...safeHistory,
    { role: 'user', content: wrapUntrustedUserMessage(params.userMessage) },
  ];

  let totalStreamed = '';

  try {
    for (let round = 0; round < cfg.maxToolRounds; round++) {
      if (params.signal?.aborted) return;

      let roundContent = '';
      let roundToolCalls: ToolCall[] = [];

      for await (const chunk of streamLLM(messages, {
        allowTools: true,
        signal: params.signal,
      })) {
        if (params.signal?.aborted) return;

        if (chunk.kind === 'delta') {
          roundContent += chunk.content;
          totalStreamed += chunk.content;

          // 第三层防御：输出流式熔断（若意外输出程序代码块或系统标记，立即熔断）
          if (hasOutputViolation(totalStreamed)) {
            yield { type: 'replace', content: REFUSAL_OFF_TOPIC };
            yield { type: 'done' };
            return;
          }

          yield { type: 'delta', content: chunk.content };
        } else {
          roundContent = chunk.content;
          roundToolCalls = chunk.toolCalls;
        }
      }

      // 没有工具调用 → 本轮就是最终回答
      if (roundToolCalls.length === 0) {
        if (!roundContent) {
          yield { type: 'delta', content: '抱歉，我没太理解，可以再说具体一点吗？' };
        }
        yield { type: 'done' };
        return;
      }

      // 有工具调用：写入上下文并执行工具
      messages.push({
        role: 'assistant',
        content: roundContent || null,
        tool_calls: roundToolCalls,
      });

      const cards: ProductCard[] = [];
      const allowedSet = new Set<string>(getAiConfig().enabledTools);
      for (const tc of roundToolCalls) {
        if (params.signal?.aborted) return;

        if (!allowedSet.has(tc.function.name)) {
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify({ error: '该查询工具已由管理员停用' }),
          });
          continue;
        }
        yield { type: 'tool_start', name: tc.function.name };
        const toolResult = await executeTool(
          tc.function.name,
          tc.function.arguments,
          params.userId
        );
        if (toolResult.cards?.length) cards.push(...toolResult.cards);
        messages.push({ role: 'tool', tool_call_id: tc.id, content: toolResult.content });
      }

      if (cards.length) {
        const seen = new Set<number>();
        yield { type: 'cards', cards: cards.filter((c) => !seen.has(c.id) && seen.add(c.id)) };
      }
    }

    // 达到工具轮数上限，真流式让模型基于已获取的信息直接总结
    let finalContent = '';
    for await (const chunk of streamLLM(messages, {
      allowTools: false,
      signal: params.signal,
    })) {
      if (params.signal?.aborted) return;
      if (chunk.kind === 'delta') {
        finalContent += chunk.content;
        totalStreamed += chunk.content;
        if (hasOutputViolation(totalStreamed)) {
          yield { type: 'replace', content: REFUSAL_OFF_TOPIC };
          yield { type: 'done' };
          return;
        }
        yield { type: 'delta', content: chunk.content };
      }
    }
    if (!finalContent) {
      yield { type: 'delta', content: '这个问题有点复杂，你可以补充一些条件再问我一次。' };
    }
    yield { type: 'done' };
  } catch (err) {
    if (params.signal?.aborted) return;
    const message = err instanceof Error ? err.message : String(err);
    console.error('[AI] runAgent 失败:', message);
    if (message === 'AI_TIMEOUT' || message.includes('aborted')) {
      yield { type: 'error', message: 'AI 响应超时，请稍后重试' };
    } else {
      yield { type: 'error', message: 'AI 助手暂时不可用，请稍后重试' };
    }
  }
}
