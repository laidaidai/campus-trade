import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKEND_PORT = Number(process.env.PORT || 3000);
const VITE_PORT = Number(process.env.VITE_PORT || 5199);
const IS_WIN = process.platform === 'win32';
const NPM = IS_WIN ? 'npm.cmd' : 'npm';

let backend = null;
let frontend = null;
let startedBackend = false;
let shuttingDown = false;

const log = (message) => console.log(`\x1b[36m[dev]\x1b[0m ${message}`);
const error = (message) => console.error(`\x1b[31m[dev]\x1b[0m ${message}`);

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkHealth() {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: '127.0.0.1',
        port: BACKEND_PORT,
        path: '/health',
        timeout: 1200
      },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(600);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => resolve(false));
  });
}

function pipeWithPrefix(stream, prefix) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      process.stdout.write(`${prefix} ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer) process.stdout.write(`${prefix} ${buffer}\n`);
  });
}

function stopChild(child) {
  if (!child || child.exitCode !== null) return;

  if (IS_WIN) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    });
    return;
  }

  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // 进程可能已经退出
    }
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('正在停止开发服务...');
  stopChild(frontend);
  stopChild(backend);
  setTimeout(() => process.exit(code), 400);
}

function startBackend() {
  startedBackend = true;
  backend = spawn(NPM, ['--prefix', 'backend', 'run', 'dev'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(BACKEND_PORT) },
    stdio: ['inherit', 'pipe', 'pipe'],
    detached: !IS_WIN
  });

  pipeWithPrefix(backend.stdout, '[后端]');
  pipeWithPrefix(backend.stderr, '[后端]');

  backend.on('exit', (code, signal) => {
    if (shuttingDown) return;
    error(`后端已退出（code=${code ?? 'null'}, signal=${signal ?? 'null'}）`);
    shutdown(code || 1);
  });
}

function startFrontend() {
  frontend = spawn(NPM, ['--prefix', 'frontend', 'run', 'dev'], {
    cwd: ROOT,
    env: { ...process.env, VITE_PORT: String(VITE_PORT) },
    stdio: ['inherit', 'pipe', 'pipe'],
    detached: !IS_WIN
  });

  pipeWithPrefix(frontend.stdout, '[前端]');
  pipeWithPrefix(frontend.stderr, '[前端]');

  frontend.on('exit', (code, signal) => {
    if (shuttingDown) return;
    error(`前端已退出（code=${code ?? 'null'}, signal=${signal ?? 'null'}）`);
    shutdown(code || 1);
  });
}

async function waitForBackend(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkHealth()) return true;
    if (backend && backend.exitCode !== null) return false;
    await delay(500);
  }
  return false;
}

async function main() {
  log(`后端端口：${BACKEND_PORT}，前端端口：${VITE_PORT}`);

  const backendRunning = await checkHealth();
  const frontendRunning = await isPortOpen(VITE_PORT);

  if (frontendRunning) {
    if (backendRunning) {
      log('前后端都已经在运行，无需重复启动');
      return;
    }
    error(`端口 ${VITE_PORT} 已被占用，但后端没有正常运行`);
    error(`请先停止占用进程：lsof -nP -iTCP:${VITE_PORT} -sTCP:LISTEN`);
    process.exit(1);
  }

  if (backendRunning) {
    log('后端已经在运行，跳过启动，直接启动前端');
  } else if (await isPortOpen(BACKEND_PORT)) {
    error(`端口 ${BACKEND_PORT} 已被占用，但它不是正常的后端服务`);
    error(`请先停止占用进程：lsof -nP -iTCP:${BACKEND_PORT} -sTCP:LISTEN`);
    process.exit(1);
  } else {
    log('启动后端，等待健康检查通过...');
    startBackend();

    const healthy = await waitForBackend();
    if (!healthy) {
      error('后端未能在 120 秒内通过 /health 检查，前端不会启动');
      error('请查看上方后端日志，确认数据库和 .env 配置');
      shutdown(1);
      return;
    }
    log('后端已就绪');
  }

  log('启动前端...');
  startFrontend();
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

main().catch((err) => {
  error(err?.stack || String(err));
  if (startedBackend) stopChild(backend);
  process.exit(1);
});
