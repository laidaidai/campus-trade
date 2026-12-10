import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { RowDataPacket } from 'mysql2';
import * as MessageModel from '../models/messageModel';
import * as SystemNotificationModel from '../models/systemNotificationModel';
import { UserModel } from '../models/userModel';
import pool from './database';
import { MSG, isChatImagePath } from '../utils/messages';

// 验证JWT密钥环境变量
if (!process.env.JWT_SECRET) {
  throw new Error('缺少必需的环境变量: JWT_SECRET\n请在 .env 文件中配置 JWT_SECRET');
}

const JWT_SECRET = process.env.JWT_SECRET;

// 存储用户ID和socket的映射，及 io 实例引用（供系统消息实时推送使用）
const userSockets = new Map<number, Socket>();
let ioInstance: SocketIOServer | null = null;

/** 合并计算用户的私聊未读 + 系统消息未读总数 */
export const getCombinedUnreadCount = async (userId: number): Promise<{
  count: number;
  chatUnread: number;
  systemUnread: number;
}> => {
  const [chatUnread, systemUnread] = await Promise.all([
    MessageModel.getUnreadCount(userId),
    SystemNotificationModel.getUserSystemUnreadCount(userId),
  ]);
  const chat = Number(chatUnread) || 0;
  const system = Number(systemUnread) || 0;
  return { count: chat + system, chatUnread: chat, systemUnread: system };
};

/** 推送未读数更新给指定在线用户 */
export const emitUnreadCountToUser = async (userId: number): Promise<void> => {
  const sock = userSockets.get(userId);
  if (!sock) return;
  try {
    const counts = await getCombinedUnreadCount(userId);
    sock.emit('unread_count_updated', counts);
  } catch {
    // 推送失败不影响主流程
  }
};

/** 推送定向系统消息给在线用户 */
export const emitSystemNotificationToUser = async (
  userId: number,
  notification: any
): Promise<void> => {
  const sock = userSockets.get(userId);
  if (!sock) return;
  sock.emit('system_notification', { notification });
  await emitUnreadCountToUser(userId);
};

/** 向全部在线用户广播全站公告 */
export const broadcastSystemNotification = async (notification: any): Promise<void> => {
  if (!ioInstance) return;
  ioInstance.emit('system_notification', { notification });
  for (const uid of userSockets.keys()) {
    void emitUnreadCountToUser(uid);
  }
};

/** 强制断开被封禁或自动注销用户的在线连接 */
export const disconnectUserSocket = (userId: number, reason: string): void => {
  const sock = userSockets.get(userId);
  if (!sock) return;
  sock.emit('account_terminated', { reason });
  sock.disconnect(true);
  userSockets.delete(userId);
};

export const initializeSocket = (httpServer: HTTPServer) => {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: process.env.NODE_ENV === 'production' 
        ? true // 生产环境允许所有来源（通过nginx代理）
        : [
            'http://localhost:5173',
            'http://localhost:5174',
            process.env.FRONTEND_URL || ''
          ].filter(Boolean),
      methods: ['GET', 'POST'],
      credentials: true
    },
    // 添加路径配置，确保与nginx代理路径一致
    path: '/socket.io/',
    // 增加连接超时时间
    pingTimeout: 60000,
    pingInterval: 25000
  });

  ioInstance = io;
  console.log('Socket.IO server initialized');

  // 认证中间件
  io.use(async (socket: Socket, next: (err?: Error) => void) => {
    const token = socket.handshake.auth.token;

    if (!token) return next(new Error('Authentication failed'));

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { userId: number };
      const user = await UserModel.findById(Number(decoded.userId));
      if (!user || user.status === 'banned' || user.status === 'deactivated') {
        return next(new Error('User unavailable'));
      }
      (socket as any).userId = Number(decoded.userId);

      next();
    } catch (error: any) {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const userId = (socket as any).userId;

    // 保存用户socket映射
    userSockets.set(userId, socket);

    // 用户加入自己的房间
    socket.join(`user:${userId}`);

    // 监听发送消息事件
    socket.on('send_message', async (data: any) => {
      try {
        if (!data || typeof data !== 'object') {
          socket.emit('message_error', { error: '消息参数不合法' });
          return;
        }

        const conversationId = Number(data.conversationId);
        const receiverId = Number(data.receiverId);
        const type = String(data.type || 'text');
        const content = typeof data.content === 'string' ? data.content.trim() : '';

        if (!Number.isInteger(conversationId) || conversationId <= 0) {
          socket.emit('message_error', { error: '无效的会话ID' });
          return;
        }
        if (!['text', 'image', 'order'].includes(type)) {
          socket.emit('message_error', { error: '不支持的消息类型' });
          return;
        }
        if (!content || content.length > 5000) {
          socket.emit('message_error', { error: '消息内容不能为空且不能超过5000个字符' });
          return;
        }

        // 验证发送者是否是会话参与者
        const conversation = await MessageModel.getConversationById(conversationId);
        if (!conversation) {
          socket.emit('message_error', { error: '会话不存在' });
          return;
        }
        const buyerId = Number(conversation.buyer_id);
        const sellerId = Number(conversation.seller_id);
        if (buyerId === sellerId) {
          socket.emit('message_error', { error: '该会话无效' });
          return;
        }
        if (Number(userId) !== buyerId && Number(userId) !== sellerId) {
          socket.emit('message_error', { error: '无权在此会话中发送消息' });
          return;
        }

        // 接收人只能是对端，不能由客户端任意指定
        const expectedReceiverId = Number(userId) === buyerId ? sellerId : buyerId;
        if (!Number.isInteger(receiverId) || receiverId !== expectedReceiverId) {
          socket.emit('message_error', { error: '消息接收人不正确' });
          return;
        }

        // 订单消息必须是合法 JSON，且商品与当前会话一致
        if (type === 'order') {
          let orderData: any;
          try {
            orderData = JSON.parse(content);
          } catch {
            socket.emit('message_error', { error: '订单数据格式不正确' });
            return;
          }
          if (
            !orderData ||
            Number(orderData.product_id) !== Number(conversation.product_id) ||
            !Number.isFinite(Number(orderData.final_price)) ||
            Number(orderData.final_price) <= 0
          ) {
            socket.emit('message_error', { error: '订单数据与当前商品不匹配' });
            return;
          }
        }

        // 图片消息只接受站内上传目录的相对路径
        if (type === 'image' && !isChatImagePath(content)) {
          socket.emit('message_error', { error: '图片消息地址不合法' });
          return;
        }

        // 保存消息到数据库
        const message = await MessageModel.sendMessage(
          conversationId,
          Number(userId),
          receiverId,
          content,
          type as 'text' | 'image' | 'order'
        );

        // 发送给接收者
        const receiverSocket = userSockets.get(receiverId);
        if (receiverSocket) {
          receiverSocket.emit('new_message', {
            conversationId,
            message
          });
        }

        // 确认发送成功
        socket.emit('message_sent', {
          conversationId,
          message
        });

        // 发送未读数更新（合并私聊 + 系统消息）
        if (receiverSocket) {
          const counts = await getCombinedUnreadCount(receiverId);
          receiverSocket.emit('unread_count_updated', counts);
        }

        
      } catch (error) {
        console.error('Error sending message:', error);
        socket.emit('message_error', { error: MSG.MESSAGE_SEND_FAILED });
      }
    });

    // 监听标记已读事件
    socket.on('mark_as_read', async (data: any) => {
      try {
        const { conversationId } = data;

        // 验证用户是否是会话参与者
        const conversation = await MessageModel.getConversationById(conversationId);
        if (!conversation || (conversation.buyer_id !== userId && conversation.seller_id !== userId)) {
          return;
        }

        await MessageModel.markMessagesAsRead(conversationId, userId);
        
        // 更新未读数（合并私聊 + 系统消息）
        const counts = await getCombinedUnreadCount(userId);
        socket.emit('unread_count_updated', counts);

        // 获取会话信息，通知发送者消息已被读取
        interface ConvRow extends RowDataPacket {
          buyer_id: number;
          seller_id: number;
        }
        const [conversations] = await pool.query<ConvRow[]>(
          'SELECT buyer_id, seller_id FROM conversations WHERE id = ?',
          [conversationId]
        );

        if (conversations.length > 0) {
          const conv = conversations[0];
          const senderId = conv.buyer_id === userId ? conv.seller_id : conv.buyer_id;
          const senderSocket = userSockets.get(senderId);
          
        if (senderSocket) { senderSocket.emit('messages_read', { conversationId }); }
        }

        console.log(`User ${userId} marked conversation ${conversationId} as read`);
      } catch (error) {
        console.error('Error marking as read:', error);
      }
    });

    // 监听正在输入事件
    socket.on('typing', (data: any) => {
      const { conversationId, receiverId } = data;
      const receiverSocket = userSockets.get(receiverId);
      
      if (receiverSocket) {
        receiverSocket.emit('user_typing', {
          conversationId,
          userId
        });
      }
    });

    // 监听停止输入事件
    socket.on('stop_typing', (data: any) => {
      const { conversationId, receiverId } = data;
      const receiverSocket = userSockets.get(receiverId);
      
      if (receiverSocket) {
        receiverSocket.emit('user_stop_typing', {
          conversationId,
          userId
        });
      }
    });

    // 断开连接
    socket.on('disconnect', () => {
      userSockets.delete(userId);
      socket.leave(`user:${userId}`);
    });
  });

  console.log('Socket.IO initialized');
  return io;
};
