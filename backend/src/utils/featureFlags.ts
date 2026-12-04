import { RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';

/** 平台级功能开关：默认全部开启，升级后不改变现有行为 */
export const FEATURE_DEFS = [
  { key: 'registration', label: '账号注册', description: '关闭后登录页隐藏注册入口，注册接口返回「暂停注册」' },
  { key: 'publish', label: '商品发布', description: '关闭后不能新建或编辑商品，已上架商品仍可浏览和交易' },
  { key: 'trade', label: '下单交易', description: '关闭后不能创建新订单，已有订单可继续处理' },
  { key: 'chat', label: '站内私信', description: '关闭后不能发起会话或发送私信，历史消息仍可查看' },
  { key: 'review', label: '交易评价', description: '关闭后不能提交新评价，已有评价正常展示' },
  { key: 'feedback', label: '用户反馈', description: '关闭后前台反馈入口隐藏，已建工单仍可在后台处理' },
  { key: 'ai', label: 'AI 助手', description: '关闭后前台 AI 悬浮助手与发布页 AI 文案入口隐藏' },
] as const;

export type FeatureKey = (typeof FEATURE_DEFS)[number]['key'];
export type FeatureFlags = Record<FeatureKey, boolean>;

const SETTING_PREFIX = 'feature.';

const defaultFlags = (): FeatureFlags =>
  FEATURE_DEFS.reduce((acc, item) => {
    acc[item.key] = true;
    return acc;
  }, {} as FeatureFlags);

const isFeatureKey = (key: string): key is FeatureKey =>
  FEATURE_DEFS.some((item) => item.key === key);

/** 读取全量开关；未写入数据库的项按「开启」处理 */
export const getFeatureFlags = async (): Promise<FeatureFlags> => {
  const flags = defaultFlags();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT setting_key, setting_value
       FROM system_settings
      WHERE setting_key LIKE '${SETTING_PREFIX}%'`
  );
  for (const row of rows) {
    const key = String(row.setting_key || '').replace(SETTING_PREFIX, '');
    if (isFeatureKey(key)) {
      flags[key] = String(row.setting_value) === '1';
    }
  }
  return flags;
};

/** 保存开关（只接受已知 key；仅超管路由可调用） */
export const saveFeatureFlags = async (
  input: Partial<Record<string, unknown>>,
  updatedBy: number | null
): Promise<FeatureFlags> => {
  const next = await getFeatureFlags();
  for (const [key, value] of Object.entries(input || {})) {
    if (!isFeatureKey(key)) continue;
    next[key] = Boolean(value);
    await pool.query(
      `INSERT INTO system_settings (setting_key, setting_value, updated_by)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
      [`${SETTING_PREFIX}${key}`, next[key] ? '1' : '0', updatedBy]
    );
  }
  return next;
};

/** 单个开关是否开启（读取失败时按开启，避免误伤线上） */
export const isFeatureEnabled = async (key: FeatureKey): Promise<boolean> => {
  try {
    return (await getFeatureFlags())[key];
  } catch (error) {
    console.error('[FeatureFlags] 读取失败，按开启处理:', error);
    return true;
  }
};
