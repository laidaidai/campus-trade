import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// 路由导入
import userRoutes from './routes/userRoutes';
import authRoutes from './routes/authRoutes';
import categoryRoutes from './routes/categoryRoutes';
import productRoutes from './routes/productRoutes';
import uploadRoutes from './routes/uploadRoutes';
import favoriteRoutes from './routes/favoriteRoutes';
import viewHistoryRoutes from './routes/viewHistoryRoutes';
import addressRoutes from './routes/addressRoutes';
import messageRoutes from './routes/messageRoutes';
import orderRoutes from './routes/orderRoutes';
import aiRoutes from './routes/aiRoutes';
import adminRoutes from './routes/adminRoutes';
import trustRoutes from './routes/trustRoutes';
import systemRoutes from './routes/systemRoutes';
import feedbackRoutes from './routes/feedbackRoutes';
import { scheduleCleanupJob } from './utils/cleanup';
import { globalLimiter } from './middleware/rateLimit';
import { MSG } from './utils/messages';

// 环境变量配置
dotenv.config();

const app = express();

// 部署在 Nginx / 反向代理后面时，需要信任代理才能拿到真实客户端 IP
// 否则限流会全部按代理 IP 计数，导致误伤
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));

// 中间件
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" } // 允许跨域访问静态资源
}));
// CORS配置 - 通过环境变量控制
// 未显式配置 ALLOWED_ORIGINS 时，放行本机与局域网来源：
// 局域网设备通过 http://<主机IP>:5199 访问，来源不在白名单里会被浏览器拦截。
const allowedOrigins = process.env.ALLOWED_ORIGINS 
  ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim())
  : [
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:5199',
      'http://localhost:3000',
      /^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/,
      /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/
    ];

app.use(cors({
  origin: allowedOrigins as any,
  credentials: true
}));
app.use(morgan('combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 请求体解析失败（畸形 JSON / 非法表单编码）属于客户端错误：
// 必须回 400，不能落到末尾的全局 500 处理器，更不能把解析堆栈回给浏览器。
app.use((error: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (error?.type === 'entity.parse.failed' || error instanceof SyntaxError) {
    res.status(400).json({ error: MSG.MALFORMED_JSON });
    return;
  }
  next(error);
});

// 静态文件服务 - 提供上传文件的访问
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// 全局兑底限流（静态资源与健康检查排除在外）
app.use('/api', globalLimiter);

// 路由
app.use('/api/users', userRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/view-history', viewHistoryRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/trust', trustRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/feedback', feedbackRoutes);
// 启动定时清理任务（每日凌晨3点）
scheduleCleanupJob();

// 健康检查
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// 生产环境：由后端直接托管前端构建产物，单端口部署
// 开发环境未构建 frontend/dist 时自动跳过，不影响 Vite 开发服务器
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(express.static(frontendDist, {
    index: false,
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));

  // SPA 路由回退：非 API、上传文件、Socket.IO 的 GET 请求交给前端路由
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/socket.io') ||
      req.path === '/health' ||
      path.extname(req.path)
    ) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// 404 处理
app.all('*', (req, res) => {
  res.status(404).json({ 
    error: MSG.ROUTE_NOT_FOUND,
    path: req.originalUrl,
    method: req.method
  });
});

// 全局错误处理
app.use((error: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('❌ Global Error Handler:');
  console.error('Error:', error);
  console.error('Stack:', error.stack);
  console.error('Request:', {
    method: req.method,
    url: req.originalUrl,
    body: req.body,
    query: req.query
  });

  // stack 属于内部信息，任何环境都不回传；message 仅开发环境保留用于排障。
  res.status(500).json({ 
    error: MSG.INTERNAL_ERROR,
    message: process.env.NODE_ENV === 'production' ? undefined : error.message,
  });
});

export default app;