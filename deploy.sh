#!/usr/bin/env bash
# Campus Trade · 校园交易 · 快速部署脚本
# 适用：Linux / macOS，Node.js 20+，MySQL 8+
# 用法：
#   ./deploy.sh                 安装依赖、构建前后端、启动/重启服务
#   ./deploy.sh --skip-install  跳过 npm 安装，直接构建并重启
#   ./deploy.sh --init-db       初始化全新数据库（危险，需显式确认）
#
# 首次使用：
#   cp backend/.env.example backend/.env
#   编辑 backend/.env，填写数据库、JWT、邮件等配置
#
# 默认单端口运行：后端 3000 同时提供 API、上传文件和前端页面。
# 如果使用 Nginx，反代到 http://127.0.0.1:3000 即可。

set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

ENV_FILE="$ROOT_DIR/backend/.env"
SKIP_INSTALL=0
INIT_DB=0

usage() {
  cat <<'EOF'
Campus Trade · 校园交易 · 快速部署脚本

用法：
  ./deploy.sh                 安装依赖、构建前后端、启动/重启服务
  ./deploy.sh --skip-install  跳过 npm 安装，直接构建并重启
  ./deploy.sh --init-db       初始化全新数据库（会重建同名表，需显式确认）
  ./deploy.sh --help          查看本说明

首次使用：
  cp backend/.env.example backend/.env
  编辑 backend/.env，填写数据库、JWT、邮件等配置

全新数据库初始化（危险）：
  CONFIRM_DB_INIT=YES ./deploy.sh --init-db

默认单端口运行：后端 3000 同时提供 API、上传文件和前端页面。
使用 Nginx 时，反代到 http://127.0.0.1:3000 即可。
EOF
}

for arg in "$@"; do
  case "$arg" in
    --skip-install) SKIP_INSTALL=1 ;;
    --init-db) INIT_DB=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "未知参数：$arg" >&2
      echo "使用 ./deploy.sh --help 查看用法" >&2
      exit 1
      ;;
  esac
done

log()  { printf '\n\033[1;36m[deploy]\033[0m %s\n' "$*"; }
warn() { printf '\n\033[1;33m[deploy]\033[0m %s\n' "$*"; }
fail() { printf '\n\033[1;31m[deploy]\033[0m %s\n' "$*" >&2; exit 1; }

env_value() {
  local key="$1" default="${2:-}" value
  value="$(grep -E "^[[:space:]]*${key}=" "$ENV_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2- || true)"
  value="${value%$'\r'}"
  value="${value%\"}"; value="${value#\"}"
  value="${value%\'}"; value="${value#\'}"
  printf '%s' "${value:-$default}"
}

port_free() {
  node -e "
    const net = require('net');
    const server = net.createServer();
    server.once('error', () => process.exit(1));
    server.once('listening', () => server.close(() => process.exit(0)));
    server.listen(Number(process.argv[1]), '0.0.0.0');
  " "$1" >/dev/null 2>&1
}

# ---------- 基础检查 ----------
command -v node >/dev/null 2>&1 || fail "未找到 node，请先安装 Node.js 20+"
command -v npm  >/dev/null 2>&1 || fail "未找到 npm，请先安装 Node.js 20+"

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || fail "Node.js 版本过低：$(node -v)，需要 20+"

[ -f "$ENV_FILE" ] || fail "缺少 backend/.env。请先执行：cp backend/.env.example backend/.env，并填写配置"

PORT="${PORT:-$(env_value PORT 3000)}"
DB_HOST="$(env_value DB_HOST 127.0.0.1)"
DB_PORT="$(env_value DB_PORT 3306)"
DB_USER="$(env_value DB_USER root)"
DB_PASSWORD="$(env_value DB_PASSWORD '')"
DB_NAME="$(env_value DB_NAME campus_trade)"

# ---------- 可选：初始化全新数据库 ----------
if [ "$INIT_DB" -eq 1 ]; then
  [ "${CONFIRM_DB_INIT:-}" = "YES" ] || fail "拒绝执行数据库初始化：会重建同名表。确认是全新库后，使用 CONFIRM_DB_INIT=YES ./deploy.sh --init-db"
  command -v mysql >/dev/null 2>&1 || fail "未找到 mysql 客户端，无法初始化数据库"

  warn "正在重建数据库 $DB_NAME 的所有表；已有数据会丢失。"
  MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
    -e "CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"

  log "导入表结构..."
  MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" \
    < "$ROOT_DIR/backend/database/schema.template.sql"

  log "导入演示数据..."
  MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" \
    < "$ROOT_DIR/backend/database/seed.demo.sql"
  MYSQL_PWD="$DB_PASSWORD" mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" \
    < "$ROOT_DIR/backend/database/seed.full-demo.sql"
fi

# ---------- 安装依赖 ----------
if [ "$SKIP_INSTALL" -eq 0 ]; then
  log "安装后端依赖..."
  if [ -f "$ROOT_DIR/backend/package-lock.json" ]; then
    npm --prefix "$ROOT_DIR/backend" ci
  else
    npm --prefix "$ROOT_DIR/backend" install
  fi

  log "安装前端依赖..."
  if [ -f "$ROOT_DIR/frontend/package-lock.json" ]; then
    npm --prefix "$ROOT_DIR/frontend" ci
  else
    npm --prefix "$ROOT_DIR/frontend" install
  fi
else
  log "跳过依赖安装"
fi

# ---------- 构建 ----------
log "构建后端（TypeScript）..."
npm --prefix "$ROOT_DIR/backend" run build

log "构建前端（Vite）..."
npm --prefix "$ROOT_DIR/frontend" run build

[ -f "$ROOT_DIR/frontend/dist/index.html" ] || fail "前端构建产物缺失：frontend/dist/index.html"
[ -f "$ROOT_DIR/backend/dist/server.js" ] || fail "后端构建产物缺失：backend/dist/server.js"

# ---------- 运行目录 ----------
mkdir -p \
  "$ROOT_DIR/backend/uploads/avatars" \
  "$ROOT_DIR/backend/uploads/incoming" \
  "$ROOT_DIR/backend/uploads/products" \
  "$ROOT_DIR/backend/uploads/demo/products"

# ---------- 启动 / 重启 ----------
log "启动服务..."
if command -v pm2 >/dev/null 2>&1; then
  if pm2 describe campus-trade >/dev/null 2>&1; then
    NODE_ENV=production pm2 restart campus-trade --update-env
  else
    port_free "$PORT" || fail "端口 $PORT 已被占用，且不是 PM2 的 campus-trade；请先停止占用进程"
    NODE_ENV=production pm2 start "$ROOT_DIR/backend/dist/server.js" \
      --name campus-trade --cwd "$ROOT_DIR/backend"
  fi
  pm2 save
else
  warn "未安装 PM2，使用 nohup 后台运行。生产环境建议安装：npm i -g pm2"

  if [ -f "$ROOT_DIR/backend/deploy.pid" ]; then
    OLD_PID="$(cat "$ROOT_DIR/backend/deploy.pid" 2>/dev/null || true)"
    if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
      kill "$OLD_PID" 2>/dev/null || true
      # 等待旧进程释放端口，最多约 5 秒
      for _ in $(seq 1 10); do
        port_free "$PORT" && break
        sleep 0.5
      done
    fi
  fi

  port_free "$PORT" || fail "端口 $PORT 已被占用；请先停止占用进程（例如开发服务器）再部署"

  (
    cd "$ROOT_DIR/backend"
    NODE_ENV=production nohup node dist/server.js >> deploy.log 2>&1 &
    echo $! > deploy.pid
  )

  sleep 1
  NEW_PID="$(cat "$ROOT_DIR/backend/deploy.pid" 2>/dev/null || true)"
  if [ -z "$NEW_PID" ] || ! kill -0 "$NEW_PID" 2>/dev/null; then
    tail -n 40 "$ROOT_DIR/backend/deploy.log" 2>/dev/null || true
    fail "服务进程启动失败"
  fi
fi

# ---------- 健康检查 ----------
HEALTH_URL="http://127.0.0.1:${PORT}/health"
if command -v curl >/dev/null 2>&1; then
  log "等待健康检查：$HEALTH_URL"
  HEALTHY=0
  for _ in $(seq 1 30); do
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
      HEALTHY=1
      break
    fi
    sleep 2
  done

  if [ "$HEALTHY" -ne 1 ]; then
    warn "健康检查失败，最近日志："
    if command -v pm2 >/dev/null 2>&1 && pm2 describe campus-trade >/dev/null 2>&1; then
      pm2 logs campus-trade --lines 40 --nostream || true
    else
      tail -n 40 "$ROOT_DIR/backend/deploy.log" 2>/dev/null || true
    fi
    fail "服务未通过健康检查"
  fi
else
  warn "未找到 curl，跳过健康检查"
fi

log "部署完成"
echo "  本机健康检查：$HEALTH_URL"
echo "  访问地址：http://<服务器IP>:$PORT"
echo "  前端页面由后端单端口托管；如用 Nginx，反代到 127.0.0.1:$PORT 即可"
