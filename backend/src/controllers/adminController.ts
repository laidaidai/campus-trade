import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';
import { AuthenticatedRequest } from '../middleware/auth';
import * as AdminModel from '../models/adminModel';
import * as DisputeModel from '../models/disputeModel';
import * as TrustModel from '../models/trustModel';
import { applyTrustChange, upgradeForFulfillment } from '../services/trustService';
import { UserModel } from '../models/userModel';
import * as SystemNotificationModel from '../models/systemNotificationModel';
import {
  sendDirectSystemMessage,
  publishBroadcastAnnouncement,
  ALLOWED_NOTIFICATION_CATEGORIES,
  NotificationCategory,
  NotificationSeverity,
} from '../services/systemNotificationService';
import { runPhoneComplianceSweep } from '../services/phoneComplianceService';
import { formatRestrictionTime } from '../services/userRestrictionService';
import { getSecuritySettings, saveSecuritySettings } from '../utils/antiAbuse';
import { escapeCsvCell } from '../utils/csv';
import { FEATURE_DEFS, getFeatureFlags, saveFeatureFlags } from '../utils/featureFlags';
import {
  getReplyReminderSettings,
  saveReplyReminderSettings,
  runReplyReminderSweep,
} from '../services/replyReminderService';
import { disconnectUserSocket } from '../config/socket';
import {
  getAiConfig,
  maskApiKey,
  applyAiDbCache,
  AI_PROVIDER_PRESETS,
  ALL_AI_TOOLS,
  ALL_AI_TOOL_NAMES,
  DEFAULT_CHAT_SYSTEM_PROMPT,
  DEFAULT_DESCRIBE_SYSTEM_PROMPT,
  AiDbRow,
} from '../config/ai';
import path from 'path';
import fs from 'fs';

const parseId = (raw: string): number | null => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const me = (req: Request) => (req as AuthenticatedRequest).user?.userId as number;

/** MySQL DATETIME 按数据库会话本地时区解释：必须写本地时间字符串，不能用 toISOString（会差 8 小时） */
const toSqlDateTime = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const adminNameOf = async (adminId: number): Promise<string> => {
  const brief = await AdminModel.findUserBrief(adminId);
  return brief ? String(brief.username) : String(adminId);
};

const operatorIsSuperAdmin = async (adminId: number): Promise<boolean> => {
  const operator = await UserModel.findById(adminId);
  return (operator as any)?.role === 'super_admin';
};

export class AdminController {
  /** GET /api/admin/stats — 仪表盘统计 */
  static async getStats(_req: Request, res: Response): Promise<void> {
    try {
      res.json(await AdminModel.getStats());
    } catch (error) {
      console.error('[Admin] stats 错误:', error);
      res.status(500).json({ error: '获取统计失败' });
    }
  }

  /* ===== 用户 ===== */

  static async listUsers(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const phoneFilter = typeof req.query.phone === 'string' ? req.query.phone.trim() : 'all';
      const { items, total } = await AdminModel.listUsers(search, page, pageSize, offset, phoneFilter);
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 用户列表错误:', error);
      res.status(500).json({ error: '获取用户列表失败' });
    }
  }

  /** GET /api/admin/users/:id — 用户详情（概览 + 最近商品/订单/评价） */
  static async getUserDetail(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const detail = await AdminModel.getUserDetail(id);
      if (!detail) { res.status(404).json({ error: '用户不存在' }); return; }
      res.json(detail);
    } catch (error) {
      console.error('[Admin] 用户详情错误:', error);
      res.status(500).json({ error: '获取用户详情失败' });
    }
  }

  static async setUserStatus(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { status, reason, durationHours } = req.body || {};
      if (!id || !['active', 'banned', 'deactivated'].includes(status)) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      if (id === me(req)) {
        res.status(400).json({ error: '不能封禁、注销或解封自己' });
        return;
      }
      const target = await AdminModel.findUserBrief(id);
      if (!target) {
        res.status(404).json({ error: '用户不存在' });
        return;
      }
      if (target.role !== 'user') {
        res.status(403).json({ error: '管理员账号不受封禁/注销操作影响' });
        return;
      }
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
      const hours = Number(durationHours);
      const banUntil =
        status === 'banned' && Number.isFinite(hours) && hours > 0
          ? new Date(Date.now() + Math.min(hours, 24 * 365) * 60 * 60 * 1000)
          : null;
      // 注销门禁：存在未结案纠纷（含申诉期）的账号不能注销，防止销毁交易主体规避处理；封禁不受限
      if (status === 'deactivated' && await DisputeModel.hasActiveDisputeForUser(id)) {
        res.status(409).json({ error: '该用户存在未结案纠纷，结案前不能注销账号（可先行封禁）' });
        return;
      }
      const prevState = {
        status: String(target.status),
        ban_until: target.ban_until || null,
        ban_reason: target.ban_reason || null,
      };
      let restoredProducts = 0;
      if (status === 'banned') {
        await AdminModel.setUserBan(id, banUntil ? toSqlDateTime(banUntil) : null, cleanReason || null);
      } else {
        const result = await AdminModel.updateUserStatus(id, status, cleanReason || null);
        restoredProducts = result.restoredProducts;
      }
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const actionMap: Record<string, string> = {
        banned: 'ban_user',
        deactivated: 'deactivate_user',
        active: 'unban_user',
      };
      const labelMap: Record<string, string> = {
        banned: '封禁',
        deactivated: '注销',
        active: '恢复正常',
      };
      await AdminModel.logAdminAction(
        adminId, adminName,
        actionMap[status],
        'user', id,
        `${labelMap[status]}用户 ${target.username}${
          status === 'banned' ? `（${banUntil ? `至 ${formatRestrictionTime(banUntil)}` : '永久'}）` : ''
        }${restoredProducts > 0 ? `，连带恢复 ${restoredProducts} 件在售商品` : ''}${
          cleanReason ? `（原因：${cleanReason}）` : ''
        }`,
        prevState
      );

      let emailDelivery;
      if (status === 'banned' || status === 'deactivated') {
        disconnectUserSocket(
          id,
          cleanReason || (status === 'banned' ? '账号已被管理员封禁' : '账号已被管理员注销')
        );
        const notif = await sendDirectSystemMessage({
          userId: id,
          category: 'account_security',
          severity: 'danger',
          title: status === 'banned' ? '账号已被管理员封禁' : '账号已被管理员注销',
          content: [
            `您好，${target.username}：`,
            `您的校园交易账号已被平台管理员${labelMap[status]}，当前已无法登录系统。${status === 'deactivated' ? '名下在售商品已同步下架。' : ''}`,
            status === 'banned'
              ? `封禁时长：${banUntil ? `至 ${formatRestrictionTime(banUntil)}` : '永久封禁'}。`
              : '',
            cleanReason ? `处理原因：${cleanReason}` : '处理原因：违反校园交易平台社区或交易规范。',
            '如您对此处理存在异议或需要申请解封/恢复，请直接联系校园管理员提供账号信息进行申诉。',
          ].join('\n'),
          relatedType: 'user',
          relatedId: id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
          forceEmail: true,
          awaitEmail: true,
          emailReasonTag:
            status === 'banned'
              ? '账号已封禁无法登录 · 邮件直达通知'
              : '账号已注销无法登录 · 邮件直达通知',
          emailActionUrl: null,
          emailActionLabel: null,
        });
        emailDelivery = notif.emailDelivery;
      } else if (status === 'active') {
        const cfg = await getSecuritySettings();
        const graceDays = cfg.phoneGraceDays || 7;
        const notif = await sendDirectSystemMessage({
          userId: id,
          category: 'account_security',
          severity: 'info',
          title: '账号状态已恢复正常',
          content: [
            `您好，${target.username}：`,
            '您的校园交易账号已由平台管理员恢复正常使用，现在可以重新登录系统。',
            restoredProducts > 0
              ? `注销时一并下架的 ${restoredProducts} 件在售商品已随账号恢复重新上架，无需重新发布。`
              : '',
            !target.phone
              ? `检测到您的账号尚未绑定手机号，请于 ${graceDays} 天内前往「个人中心 → 个人资料」完成真实手机号绑定，逾期未绑定系统会再次自动注销并下架名下商品。`
              : '感谢您对校园交易平台规范的支持与配合。',
          ].filter(Boolean).join('\n'),
          actionUrl: !target.phone ? '/profile?menu=profile' : '/',
          actionLabel: !target.phone ? '去绑定手机号' : '返回首页',
          relatedType: 'user',
          relatedId: id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
          forceEmail: true,
          awaitEmail: true,
          emailReasonTag: '账号已解封恢复 · 可重新登录',
          emailActionUrl: '/auth',
          emailActionLabel: '前往登录校园交易',
        });
        emailDelivery = notif.emailDelivery;
      }

      res.json({
        message: `已${labelMap[status]}${
          restoredProducts > 0 ? `，并连带恢复 ${restoredProducts} 件在售商品` : ''
        }${
          emailDelivery?.sent ? `，已发送邮件通知（${emailDelivery.to}）` : ''
        }`,
        status,
        restoredProducts,
        emailDelivery,
      });
    } catch (error) {
      console.error('[Admin] 更新用户状态错误:', error);
      res.status(500).json({ error: '更新用户状态失败' });
    }
  }

  /** PUT /api/admin/users/:id/restrictions — 禁言 / 禁止发布（超管） */
  static async setUserRestriction(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { type, reason, durationHours } = req.body || {};
      if (!id || !['mute', 'publish'].includes(String(type))) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      if (id === me(req)) {
        res.status(400).json({ error: '不能对自己执行限制操作' });
        return;
      }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }
      if (target.role !== 'user') { res.status(403).json({ error: '管理员账号不受限制操作影响' }); return; }

      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
      if (cleanReason.length < 4) {
        res.status(400).json({ error: '请填写至少 4 个字的处理原因，便于用户申诉与审计' });
        return;
      }
      const hours = Number(durationHours);
      const until = Number.isFinite(hours) && hours > 0
        ? new Date(Date.now() + Math.min(hours, 24 * 365) * 60 * 60 * 1000)
        : null;
      const untilSql = until ? toSqlDateTime(until) : null;

      const prevState = {
        mute_until: target.mute_until || null,
        mute_reason: target.mute_reason || null,
        publish_ban_until: target.publish_ban_until || null,
        publish_ban_reason: target.publish_ban_reason || null,
      };

      if (type === 'mute') {
        await AdminModel.setUserMute(id, untilSql, cleanReason);
      } else {
        await AdminModel.setUserPublishBan(id, untilSql, cleanReason);
      }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const untilText = until ? `至 ${formatRestrictionTime(until)}` : '永久';
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        type === 'mute' ? 'mute_user' : 'ban_publish',
        'user',
        id,
        `${type === 'mute' ? '禁言' : '禁止发布'}用户 ${target.username}（${untilText}，原因：${cleanReason}）`,
        prevState
      );

      const notif = await sendDirectSystemMessage({
        userId: id,
        category: 'account_security',
        severity: 'warning',
        title: type === 'mute' ? '您已被管理员禁言' : '您已被限制发布商品',
        content: [
          `您好，${target.username}：`,
          type === 'mute'
            ? `平台管理员已对您的账号执行禁言，限制时长：${untilText}。禁言期间不能发送站内私信，订单纠纷留言与交易功能不受影响。`
            : `平台管理员已对您的账号执行发布限制，限制时长：${untilText}。限制期间不能新建或编辑商品，已有商品仍可管理和交易。`,
          `处理原因：${cleanReason}`,
          '如您对此处理存在异议，可在「意见反馈」中提交申诉，管理员会尽快复核。',
        ].join('\n'),
        actionUrl: '/feedback',
        actionLabel: '提交申诉',
        relatedType: 'user',
        relatedId: id,
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
        forceEmail: true,
        awaitEmail: false,
        emailReasonTag: type === 'mute' ? '账号禁言通知' : '发布限制通知',
        emailActionUrl: '/feedback',
        emailActionLabel: '提交申诉',
      });

      res.json({
        message: `已${type === 'mute' ? '禁言' : '禁止发布'}用户「${target.username}」，${untilText}`,
        restriction: { type, until: untilText, reason: cleanReason },
        emailDelivery: notif.emailDelivery,
      });
    } catch (error) {
      console.error('[Admin] 设置用户限制错误:', error);
      res.status(500).json({ error: '设置用户限制失败' });
    }
  }

  /** DELETE /api/admin/users/:id/restrictions/:type — 提前解除禁言/发布限制（超管） */
  static async clearUserRestriction(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const type = String(req.params.type || '');
      if (!id || !['mute', 'publish'].includes(type)) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }

      const active = type === 'mute'
        ? !!target.mute_until && new Date(String(target.mute_until)).getTime() > Date.now()
        : !!target.publish_ban_until && new Date(String(target.publish_ban_until)).getTime() > Date.now();
      if (!active) {
        res.status(409).json({ error: type === 'mute' ? '该用户当前未被禁言' : '该用户当前未被限制发布' });
        return;
      }

      const prevState = {
        mute_until: target.mute_until || null,
        mute_reason: target.mute_reason || null,
        publish_ban_until: target.publish_ban_until || null,
        publish_ban_reason: target.publish_ban_reason || null,
      };
      await AdminModel.clearUserRestriction(id, type as 'mute' | 'publish');

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        type === 'mute' ? 'unmute_user' : 'unban_publish',
        'user',
        id,
        `解除用户 ${target.username} 的${type === 'mute' ? '禁言' : '发布限制'}`,
        prevState
      );

      await sendDirectSystemMessage({
        userId: id,
        category: 'account_security',
        severity: 'info',
        title: type === 'mute' ? '您的禁言已解除' : '您的商品发布限制已解除',
        content: [
          `您好，${target.username}：`,
          `平台管理员已解除对您账号的${type === 'mute' ? '禁言' : '发布限制'}，现在可以正常${type === 'mute' ? '发送站内私信' : '发布商品'}。`,
          '请遵守校园交易规范，感谢配合。',
        ].join('\n'),
        actionUrl: type === 'mute' ? '/messages' : '/publish',
        actionLabel: type === 'mute' ? '前往消息中心' : '去发布商品',
        relatedType: 'user',
        relatedId: id,
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
        forceEmail: true,
      });

      res.json({ message: `已解除用户「${target.username}」的${type === 'mute' ? '禁言' : '发布限制'}` });
    } catch (error) {
      console.error('[Admin] 解除用户限制错误:', error);
      res.status(500).json({ error: '解除用户限制失败' });
    }
  }

  /** POST /api/admin/users/:id/reset-password — 重置账号密码为平台统一默认密码 */
  static async resetUserPassword(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }
      if (id === me(req)) {
        res.status(400).json({ error: '当前管理员请前往个人中心修改自己的密码' });
        return;
      }
      if (target.role === 'super_admin' && !(await operatorIsSuperAdmin(me(req)))) {
        res.status(403).json({ error: '只有超级管理员可以操作超级管理员账号' });
        return;
      }

      const settings = await getSecuritySettings();
      const customPwd = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
      const targetPassword = customPwd || settings.defaultResetPassword;
      if (targetPassword.length < 6 || targetPassword.length > 50) {
        res.status(400).json({ error: '重置密码长度须在 6-50 位之间' });
        return;
      }
      const notifyUser = req.body?.notifyUser !== false;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';

      const hashed = await bcrypt.hash(targetPassword, 10);
      await UserModel.updatePassword(id, hashed, true);

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'reset_password',
        'user',
        id,
        `重置用户 ${target.username} 密码为${customPwd ? '指定统一密码' : '平台统一默认密码'}${reason ? `（备注：${reason}）` : ''}`
      );

      let emailDelivery;
      if (notifyUser) {
        const notif = await sendDirectSystemMessage({
          userId: id,
          category: 'account_security',
          severity: 'warning',
          title: '账号密码已被管理员重置',
          content: `您好，${target.username}：您的账号密码已由平台管理员重置为统一初始密码。${reason ? `说明：${reason}。` : ''}新密码已同步发送至您的注册邮箱，请尽快使用新密码登录并前往「个人中心」修改为您专属的登录密码。`,
          actionUrl: '/profile?menu=profile',
          actionLabel: '前往修改密码',
          relatedType: 'user',
          relatedId: id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
          forceEmail: true,
          awaitEmail: true,
          emailSubject: '【校园交易】您的账号密码已被重置，请查收新密码',
          emailReasonTag: '密码已重置 · 新登录凭据已送达邮箱',
          emailContent: [
            `您好，${target.username}：`,
            `您的校园交易账号密码已由平台管理员重置，原密码现已失效。${reason ? `操作说明：${reason}。` : ''}`,
            '请使用下方新的初始登录密码登录系统，并在登录后第一时间前往「个人中心 → 个人资料」修改为您专属的登录密码：',
          ].join('\n'),
          emailHighlightBox: {
            label: '新初始登录密码',
            value: targetPassword,
            hint: '请妥善保管此邮件，登录改密后建议删除本邮件；如非预期操作请及时联系管理员。',
          },
          emailActionUrl: '/auth',
          emailActionLabel: '使用新密码登录',
        });
        emailDelivery = notif.emailDelivery;
      }

      res.json({
        message: emailDelivery?.sent
          ? `已将用户「${target.username}」的密码重置为统一密码，并已将新密码发送至邮箱 ${emailDelivery.to}`
          : `已将用户「${target.username}」的密码重置为统一密码`,
        defaultPassword: targetPassword,
        notified: notifyUser,
        emailDelivery,
      });
    } catch (error) {
      console.error('[Admin] 重置用户密码错误:', error);
      res.status(500).json({ error: '重置密码失败' });
    }
  }

  /** POST /api/admin/users/:id/reset-avatar — 强制重置违规头像并发送系统消息 */
  static async resetUserAvatar(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }
      if (target.role === 'super_admin' && !(await operatorIsSuperAdmin(me(req)))) {
        res.status(403).json({ error: '只有超级管理员可以操作超级管理员账号' });
        return;
      }

      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 200)
          : '头像内容不符合校园社区规范';
      const newAvatar = await AdminModel.resetUserAvatarToPreset(id);
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);

      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'reset_avatar',
        'user',
        id,
        `重置用户 ${target.username} 头像为预设头像（原因：${reason}）`
      );

      await sendDirectSystemMessage({
        userId: id,
        category: 'profile_issue',
        severity: 'warning',
        title: '您的头像已因违规被系统重置',
        content: `您好，${target.username}：经管理员核查，您的原头像存在问题（原因：${reason}），现已为您重置为系统默认预设头像。请前往「个人中心」更换符合校园规范的头像，感谢配合。`,
        actionUrl: '/profile?menu=profile',
        actionLabel: '前往更换头像',
        relatedType: 'user',
        relatedId: id,
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
      });

      res.json({ message: '已重置用户头像并发送系统消息通知', avatar: newAvatar });
    } catch (error) {
      console.error('[Admin] 重置用户头像错误:', error);
      res.status(500).json({ error: '重置头像失败' });
    }
  }

  /** POST /api/admin/users/:id/notify — 向指定用户发送账号问题系统消息（昵称/头像/手机号/风控等） */
  static async notifyUser(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }

      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      const category = (
        ALLOWED_NOTIFICATION_CATEGORIES.includes(req.body?.category)
          ? req.body.category
          : 'profile_issue'
      ) as NotificationCategory;
      const severity = (['info', 'warning', 'danger'].includes(req.body?.severity)
        ? req.body.severity
        : 'warning') as NotificationSeverity;
      const actionUrl = typeof req.body?.actionUrl === 'string' ? req.body.actionUrl.trim() : '/profile?menu=profile';
      const actionLabel = typeof req.body?.actionLabel === 'string' ? req.body.actionLabel.trim() : '前往个人中心处理';

      if (!title || !content) {
        res.status(400).json({ error: '请填写通知标题与正文内容' });
        return;
      }

      const sendEmail = Boolean(req.body?.sendEmail);
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const notif = await sendDirectSystemMessage({
        userId: id,
        category,
        severity,
        title,
        content,
        actionUrl: actionUrl || null,
        actionLabel: actionLabel || null,
        relatedType: 'user',
        relatedId: id,
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
        forceEmail: sendEmail,
        awaitEmail: true,
      });

      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'notify_user',
        'user',
        id,
        `向用户 ${target.username} 发送系统消息「${title.slice(0, 40)}」${notif.emailDelivery?.sent ? '（已同步发邮件）' : ''}`
      );

      res.status(201).json({
        message: notif.emailDelivery?.sent
          ? `系统消息已发送，并已同步投递至邮箱 ${notif.emailDelivery.to}`
          : notif.emailDelivery?.attempted
            ? `系统消息已写入站内，但邮件投递失败：${notif.emailDelivery.error || '请检查 SMTP 配置'}`
            : '系统消息已发送',
        notification: notif,
        emailDelivery: notif.emailDelivery,
      });
    } catch (error) {
      console.error('[Admin] 发送用户系统消息错误:', error);
      res.status(500).json({ error: '发送系统消息失败' });
    }
  }

  static async setUserRole(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { role } = req.body || {};
      if (!id || !['user', 'admin'].includes(role)) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      if (id === me(req)) {
        res.status(400).json({ error: '不能修改自己的角色' });
        return;
      }
      const target = await AdminModel.findUserBrief(id);
      if (!target) {
        res.status(404).json({ error: '用户不存在' });
        return;
      }
      if (target.role === 'super_admin') {
        res.status(403).json({ error: '超级管理员身份不可变更' });
        return;
      }
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.updateUserRole(id, role);
      await AdminModel.logAdminAction(
        adminId, adminName,
        'set_role', 'user', id,
        `将 ${target.username} 的角色设为 ${role}`,
        { role: String(target.role) }
      );

      const notif = await sendDirectSystemMessage({
        userId: id,
        category: 'account_security',
        severity: role === 'admin' ? 'info' : 'warning',
        title: role === 'admin' ? '您的账号已被授予平台管理员权限' : '您的平台管理员权限已被撤销',
        content:
          role === 'admin'
            ? `您好，${target.username}：超级管理员已为您的账号授予校园交易平台管理员权限，请妥善保管账号凭据并规范执行后台审核操作。`
            : `您好，${target.username}：超级管理员已撤销您的平台管理员权限，当前您的账号已恢复为普通用户身份，日常交易功能不受影响。`,
        actionUrl: role === 'admin' ? '/admin' : '/',
        actionLabel: role === 'admin' ? '前往管理后台' : '返回校园交易',
        relatedType: 'user',
        relatedId: id,
        senderId: adminId,
        senderName: `超级管理员 ${adminName}`,
        forceEmail: true,
        awaitEmail: true,
        emailReasonTag: '账号权限变更安全通知',
      });

      const baseMsg = role === 'admin' ? '已授予管理员并通知用户' : '已撤销管理员并通知用户';
      res.json({
        message: notif.emailDelivery?.sent
          ? `${baseMsg}（已发送邮件至 ${notif.emailDelivery.to}）`
          : baseMsg,
        role,
        emailDelivery: notif.emailDelivery,
      });
    } catch (error) {
      console.error('[Admin] 更新用户角色错误:', error);
      res.status(500).json({ error: '更新用户角色失败' });
    }
  }

  /** POST /api/admin/users — 后台新建用户（超管） */
  static async createUser(req: Request, res: Response): Promise<void> {
    try {
      const { username, email, password, phone, role, status } = req.body || {};
      const cleanUsername = typeof username === 'string' ? username.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const cleanPassword = typeof password === 'string' ? password : '';
      const cleanPhone = typeof phone === 'string' && phone.trim() ? phone.trim() : null;
      // 版主（moderator）角色已下线：无任何后台权限且无法回退，仅保留库里历史值用于展示
      const safeRole = ['user', 'admin'].includes(role) ? role : 'user';
      const safeStatus = ['active', 'banned', 'deactivated'].includes(status) ? status : 'active';

      if (cleanUsername.length < 2 || cleanUsername.length > 50) {
        res.status(400).json({ error: '用户名长度需为 2-50 个字符' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 100) {
        res.status(400).json({ error: '邮箱格式不正确' });
        return;
      }
      if (cleanPassword.length < 8) {
        res.status(400).json({ error: '初始密码至少 8 位' });
        return;
      }
      if (cleanPhone && !/^1[3-9]\d{9}$/.test(cleanPhone)) {
        res.status(400).json({ error: '手机号格式不正确' });
        return;
      }
      if (safeRole === 'super_admin') {
        res.status(400).json({ error: '不可通过后台创建超级管理员' });
        return;
      }

      const conflict = await AdminModel.findUserConflict(cleanEmail, cleanUsername);
      if (conflict) {
        res.status(409).json({ error: '用户名或邮箱已被占用' });
        return;
      }

      const passwordHash = await bcrypt.hash(cleanPassword, 10);
      const newId = await AdminModel.createUser({
        username: cleanUsername,
        email: cleanEmail,
        passwordHash,
        phone: cleanPhone,
        role: safeRole as 'user' | 'admin',
        status: safeStatus as 'active' | 'banned' | 'deactivated',
      });

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId, adminName, 'create_user', 'user', newId,
        `后台新建用户 ${cleanUsername}（${cleanEmail}，角色 ${safeRole}）`
      );

      res.status(201).json({
        message: `已创建用户「${cleanUsername}」`,
        user: { id: newId, username: cleanUsername, email: cleanEmail, role: safeRole, status: safeStatus },
      });
    } catch (error) {
      console.error('[Admin] 新建用户错误:', error);
      res.status(500).json({ error: '新建用户失败' });
    }
  }

  /** PUT /api/admin/users/:id — 后台编辑用户资料（超管） */
  static async updateUser(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }

      const { username, email, phone, role, password } = req.body || {};
      const fields: {
        username?: string; email?: string; phone?: string | null;
        role?: 'user' | 'admin' | 'super_admin' | 'moderator'; passwordHash?: string;
      } = {};

      if (username !== undefined) {
        const v = typeof username === 'string' ? username.trim() : '';
        if (v.length < 2 || v.length > 50) { res.status(400).json({ error: '用户名长度需为 2-50 个字符' }); return; }
        fields.username = v;
      }
      if (email !== undefined) {
        const v = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || v.length > 100) { res.status(400).json({ error: '邮箱格式不正确' }); return; }
        fields.email = v;
      }
      if (phone !== undefined) {
        const v = typeof phone === 'string' && phone.trim() ? phone.trim() : null;
        if (v && !/^1[3-9]\d{9}$/.test(v)) { res.status(400).json({ error: '手机号格式不正确' }); return; }
        fields.phone = v;
      }
      if (role !== undefined) {
        // 只认 user / admin；历史遗留的 moderator 账号可借此改回普通用户
        if (!['user', 'admin'].includes(role)) { res.status(400).json({ error: '角色不合法' }); return; }
        if (target.role === 'super_admin') { res.status(403).json({ error: '超级管理员身份不可变更' }); return; }
        if (id === me(req)) { res.status(400).json({ error: '不能修改自己的角色' }); return; }
        fields.role = role;
      }
      if (password !== undefined && password !== '') {
        if (typeof password !== 'string' || password.length < 8) { res.status(400).json({ error: '新密码至少 8 位' }); return; }
        fields.passwordHash = await bcrypt.hash(password, 10);
      }

      const nextEmail = fields.email ?? String(target.email);
      const nextUsername = fields.username ?? String(target.username);
      const conflict = await AdminModel.findUserConflict(nextEmail, nextUsername, id);
      if (conflict) { res.status(409).json({ error: '用户名或邮箱已被其他用户占用' }); return; }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.updateUserProfile(id, fields);
      await AdminModel.logAdminAction(
        adminId, adminName, 'update_user', 'user', id,
        `后台编辑用户 ${target.username}：${Object.keys(fields).join('、') || '无变更'}`,
        { username: String(target.username), email: String(target.email), phone: target.phone, role: String(target.role) }
      );

      if (fields.passwordHash) {
        await sendDirectSystemMessage({
          userId: id,
          category: 'account_security',
          severity: 'warning',
          title: '您的登录密码已由管理员重置',
          content: `您好，${nextUsername}：平台管理员已通过后台重置您的登录密码，请使用新密码登录。若非本人操作，请立即联系管理员。`,
          actionUrl: '/auth',
          actionLabel: '前往登录',
          relatedType: 'user', relatedId: id,
          senderId: adminId, senderName: `管理员 ${adminName}`,
          forceEmail: true, awaitEmail: false,
          emailReasonTag: '后台重置密码安全通知',
        }).catch(() => {});
      }

      res.json({ message: `已保存用户「${nextUsername}」的资料` });
    } catch (error) {
      console.error('[Admin] 编辑用户错误:', error);
      res.status(500).json({ error: '编辑用户失败' });
    }
  }

  /** DELETE /api/admin/users/:id — 后台删除用户（超管，硬删除 + 审计） */
  static async removeUser(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      if (id === me(req)) { res.status(400).json({ error: '不能删除当前登录账号' }); return; }

      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }
      if (target.role === 'super_admin') { res.status(403).json({ error: '超级管理员账号不可删除' }); return; }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId, adminName, 'delete_user', 'user', id,
        `后台删除用户 ${target.username}（${target.email}）`,
        { username: String(target.username), email: String(target.email), role: String(target.role), status: String(target.status) }
      );
      await AdminModel.deleteUser(id);
      disconnectUserSocket(id, '账号已被管理员删除');
      res.json({ message: `已删除用户「${target.username}」及其关联数据` });
    } catch (error) {
      console.error('[Admin] 删除用户错误:', error);
      res.status(500).json({ error: '删除用户失败' });
    }
  }

  /* ===== 商品 ===== */

  static async listProducts(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      const { items, total } = await AdminModel.listProductsAdmin(search, status, category, page, pageSize, offset);
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 商品列表错误:', error);
      res.status(500).json({ error: '获取商品列表失败' });
    }
  }

  static async getProductDetail(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const detail = await AdminModel.getProductDetail(id);
      if (!detail) { res.status(404).json({ error: '商品不存在' }); return; }
      res.json(detail);
    } catch (error) {
      console.error('[Admin] 商品详情错误:', error);
      res.status(500).json({ error: '获取商品详情失败' });
    }
  }

  static async setProductStatus(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { status, reason, notifyUser } = req.body || {};
      if (!id || !['available', 'removed'].includes(status)) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      // 先取标题与卖家用于日志及系统消息通知
      const brief = (await AdminModel.getProductDetail(id)) as {
        title?: string;
        seller_id?: number;
      } | null;
      const ok = await AdminModel.setProductStatus(id, status);
      if (!ok) {
        res.status(404).json({ error: '商品不存在或当前状态不可操作' });
        return;
      }
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        status === 'removed' ? 'remove_product' : 'restore_product',
        'product',
        id,
        `${status === 'removed' ? '下架' : '恢复'}商品「${brief?.title ?? id}」${cleanReason ? `（原因：${cleanReason}）` : ''}`
      );

      if (notifyUser !== false && brief?.seller_id) {
        await sendDirectSystemMessage({
          userId: Number(brief.seller_id),
          category: 'product_issue',
          severity: status === 'removed' ? 'warning' : 'info',
          title:
            status === 'removed'
              ? `商品「${(brief.title || `#${id}`).slice(0, 30)}」已被管理员下架`
              : `商品「${(brief.title || `#${id}`).slice(0, 30)}」已恢复上架`,
          content:
            status === 'removed'
              ? `您发布的闲置商品「${brief.title || `#${id}`}」已被管理员下架处理。${cleanReason ? `处理原因：${cleanReason}。` : '原因：内容不符合校园平台发布规范。'}请修改或核对后联系管理员复核。`
              : `您发布的闲置商品「${brief.title || `#${id}`}」已由管理员恢复正常上架，可继续交易。`,
          actionUrl: status === 'removed' ? '/profile?menu=myProducts' : `/product/${id}`,
          actionLabel: status === 'removed' ? '查看我的发布' : '查看商品',
          relatedType: 'product',
          relatedId: id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
        });
      }

      res.json({ message: status === 'removed' ? '商品已下架并已通知卖家' : '商品已恢复上架', status });
    } catch (error) {
      console.error('[Admin] 更新商品状态错误:', error);
      res.status(500).json({ error: '更新商品状态失败' });
    }
  }

  /**
   * 违规隐藏 / 取消隐藏：只控制对外可见性，不改 status，
   * 因此已售、预留中的商品也能隐藏，且不影响订单与纠纷凭证。
   */
  static async setProductHidden(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { hidden, reason, notifyUser } = req.body || {};
      if (!id || typeof hidden !== 'boolean') {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      const brief = (await AdminModel.getProductDetail(id)) as {
        title?: string;
        seller_id?: number;
        admin_hidden?: number;
      } | null;
      if (!brief) { res.status(404).json({ error: '商品不存在' }); return; }
      if (Boolean(brief.admin_hidden) === hidden) {
        res.status(409).json({ error: hidden ? '该商品已处于隐藏状态' : '该商品未隐藏' });
        return;
      }
      const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
      if (hidden && !cleanReason) {
        res.status(400).json({ error: '隐藏商品需填写原因，便于卖家申诉' });
        return;
      }
      const result = await AdminModel.setProductHidden(id, hidden, cleanReason || null);
      if (!result.ok) { res.status(404).json({ error: '商品不存在' }); return; }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        hidden ? 'hide_product' : 'show_product',
        'product',
        id,
        `${hidden ? '隐藏' : '取消隐藏'}商品「${brief.title ?? id}」${cleanReason ? `（原因：${cleanReason}）` : ''}`
      );

      if (notifyUser !== false && brief.seller_id) {
        await sendDirectSystemMessage({
          userId: Number(brief.seller_id),
          category: 'product_issue',
          severity: hidden ? 'warning' : 'info',
          title: hidden
            ? `商品「${(brief.title || `#${id}`).slice(0, 30)}」已被管理员隐藏`
            : `商品「${(brief.title || `#${id}`).slice(0, 30)}」已重新公开展示`,
          content: hidden
            ? `您发布的闲置商品「${brief.title || `#${id}`}」已被管理员隐藏处理，其他用户暂时无法看到该商品${cleanReason ? `。处理原因：${cleanReason}` : ''}。商品交易记录与订单不受影响，如有异议可联系管理员申诉。`
            : `您发布的闲置商品「${brief.title || `#${id}`}」已由管理员取消隐藏，其他用户可正常浏览。`,
          actionUrl: '/profile?menu=myProducts',
          actionLabel: '查看我的发布',
          relatedType: 'product',
          relatedId: id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
        });
      }

      const notifyText = notifyUser === false ? '' : '并已通知卖家';
      res.json({
        message: hidden ? `商品已隐藏${notifyText}` : `商品已恢复公开展示${notifyText}`,
        admin_hidden: hidden ? 1 : 0
      });
    } catch (error) {
      console.error('[Admin] 隐藏商品错误:', error);
      res.status(500).json({ error: '更新商品可见性失败' });
    }
  }

  /* ===== 订单（主状态只读，允许管理员写纠纷标记与备注） ===== */

  static async listOrders(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const dispute = typeof req.query.dispute === 'string' ? req.query.dispute : 'all';
      const { items, total } = await AdminModel.listOrdersAdmin(status, search, dispute, page, pageSize, offset);
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 订单列表错误:', error);
      res.status(500).json({ error: '获取订单列表失败' });
    }
  }

  static async getOrderDetail(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const detail = await AdminModel.getOrderDetail(id);
      if (!detail) { res.status(404).json({ error: '订单不存在' }); return; }
      res.json(detail);
    } catch (error) {
      console.error('[Admin] 订单详情错误:', error);
      res.status(500).json({ error: '获取订单详情失败' });
    }
  }

  /** GET /api/admin/orders/:id/note — 读取管理员纠纷标记与备注 */
  static async getOrderNote(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      if (!(await AdminModel.orderExists(id))) { res.status(404).json({ error: '订单不存在' }); return; }
      res.json(await AdminModel.getOrderNote(id));
    } catch (error) {
      console.error('[Admin] 读取订单标注错误:', error);
      res.status(500).json({ error: '读取订单标注失败' });
    }
  }

  /** PUT /api/admin/orders/:id/note — 保存管理员纠纷标记与备注，并可联动发送系统消息通知买卖双方 */
  static async saveOrderNote(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { dispute_flag, note, notifyTarget, notifyMessage } = req.body || {};
      const validFlags: AdminModel.DisputeFlag[] = ['none', 'disputed', 'resolved'];
      if (!id || !validFlags.includes(dispute_flag)) {
        res.status(400).json({ error: '纠纷标记不合法' });
        return;
      }
      const noteText = note === undefined || note === null ? '' : String(note).trim();
      if (noteText.length > 500) {
        res.status(400).json({ error: '备注不能超过 500 字' });
        return;
      }
      const orderDetail = (await AdminModel.getOrderDetail(id)) as any;
      if (!orderDetail) {
        res.status(404).json({ error: '订单不存在' });
        return;
      }
      const prev = await AdminModel.getOrderNote(id);
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      // 有结构化纠纷记录时，纠纷状态只由 order_disputes 派生，备注不能反向覆盖，
      // 否则会出现「台账已解决、订单备注仍显示纠纷中」的双入口打架。
      const structuredStatus = String(orderDetail.dispute_status || '');
      const effectiveFlag: AdminModel.DisputeFlag = orderDetail.dispute_id
        ? (['open', 'processing'].includes(structuredStatus)
          ? 'disputed'
          : ['resolved', 'rejected'].includes(structuredStatus) ? 'resolved' : 'none')
        : dispute_flag as AdminModel.DisputeFlag;
      const saved = await AdminModel.upsertOrderNote(id, effectiveFlag, noteText, adminId, adminName);
      const flagName: Record<AdminModel.DisputeFlag, string> = {
        none: '无纠纷',
        disputed: '纠纷中',
        resolved: '已处理'
      };
      const summary = noteText
        ? `订单 #${id} 标记为「${flagName[effectiveFlag]}」：${noteText.slice(0, 60)}`
        : `订单 #${id} 标记为「${flagName[effectiveFlag]}」`;
      await AdminModel.logAdminAction(
        adminId, adminName, 'update_order_note', 'order', id, summary,
        { dispute_flag: prev.dispute_flag, note: prev.note }
      );

      // 联动系统消息通知买家 / 卖家 / 双方
      const targetMode = ['none', 'buyer', 'seller', 'both'].includes(notifyTarget)
        ? notifyTarget
        : 'none';
      const recipients: number[] = [];
      if (targetMode === 'buyer' || targetMode === 'both') {
        if (orderDetail.buyer_id) recipients.push(Number(orderDetail.buyer_id));
      }
      if (targetMode === 'seller' || targetMode === 'both') {
        if (orderDetail.seller_id) recipients.push(Number(orderDetail.seller_id));
      }

      if (recipients.length > 0) {
        const customMsg = typeof notifyMessage === 'string' ? notifyMessage.trim() : '';
        const title =
          dispute_flag === 'disputed'
            ? `订单 #${id} 存在交易纠纷，管理员已介入`
            : dispute_flag === 'resolved'
              ? `订单 #${id} 交易纠纷已处理完成`
              : `订单 #${id} 平台处理进度通知`;
        const body =
          customMsg ||
          `您参与的订单 #${id}（商品：${orderDetail.product_title || `#${orderDetail.product_id}`}）状态已更新为「${flagName[dispute_flag as AdminModel.DisputeFlag]}」。${noteText ? `处理说明：${noteText}` : '请及时查看订单并与对方或管理员沟通处理。'}`;
        const uniqueRecipients = Array.from(new Set(recipients));
        await Promise.all(
          uniqueRecipients.map((uid) =>
            sendDirectSystemMessage({
              userId: uid,
              category: 'order_dispute',
              severity: dispute_flag === 'disputed' ? 'danger' : 'info',
              title,
              content: body,
              actionUrl: '/profile?menu=orders',
              actionLabel: '查看我的订单',
              relatedType: 'order',
              relatedId: id,
              senderId: adminId,
              senderName: `管理员 ${adminName}`,
            })
          )
        );
      }

      res.json({
        message: recipients.length > 0 ? '订单标注已保存并已发送系统通知' : '订单标注已保存',
        data: saved,
        notifiedCount: recipients.length,
      });
    } catch (error) {
      console.error('[Admin] 保存订单标注错误:', error);
      res.status(500).json({ error: '保存订单标注失败' });
    }
  }

  /* ===== 订单纠纷 ===== */

  static async listDisputes(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const { items, total } = await DisputeModel.listDisputesAdmin(status, search, page, pageSize, offset);
      res.json({
        items: items.map((row: any) => ({
          ...row,
          reason_label: DisputeModel.DISPUTE_REASON_LABELS[row.reason as DisputeModel.DisputeReason] || row.reason,
          status_label: DisputeModel.DISPUTE_STATUS_LABELS[row.status as DisputeModel.DisputeStatus] || row.status
        })),
        total,
        page,
        pageSize
      });
    } catch (error) {
      console.error('[Admin] 纠纷列表错误:', error);
      res.status(500).json({ error: '获取纠纷列表失败' });
    }
  }

  static async getDisputeDetail(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const detail = await DisputeModel.getDisputeDetailAdmin(id);
      if (!detail) { res.status(404).json({ error: '纠纷不存在' }); return; }
      res.json({
        ...detail,
        reason_label: DisputeModel.DISPUTE_REASON_LABELS[detail.reason as DisputeModel.DisputeReason] || detail.reason,
        status_label: DisputeModel.DISPUTE_STATUS_LABELS[detail.status as DisputeModel.DisputeStatus] || detail.status,
        resolution_label: detail.resolution
          ? DisputeModel.DISPUTE_RESOLUTION_LABELS[detail.resolution as DisputeModel.DisputeResolution] || detail.resolution
          : null,
        fulfillment_status_label: DisputeModel.FULFILLMENT_STATUS_LABELS[detail.fulfillment_status] || detail.fulfillment_status,
        liable_name: detail.liable_user_id
          ? (Number(detail.liable_user_id) === Number(detail.buyer_id) ? detail.buyer_name : detail.seller_name)
          : null
      });
    } catch (error) {
      console.error('[Admin] 纠纷详情错误:', error);
      res.status(500).json({ error: '获取纠纷详情失败' });
    }
  }

  /** 处理纠纷：更新状态 / 处理结果，可同时回复并通知买卖双方 */
  static async updateDispute(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { status, resolution, resolution_note, reply, liable_user_id } = req.body || {};
      const allowedStatus = ['processing', 'resolved', 'rejected', 'closed'];
      if (!id || !allowedStatus.includes(status)) {
        res.status(400).json({ error: '处理状态不合法' });
        return;
      }
      const allowedResolutions = ['refund', 'return', 'compensate', 'no_action', 'other'];
      const resolutionValue = resolution === undefined || resolution === null || resolution === ''
        ? null
        : String(resolution);
      if (resolutionValue && !allowedResolutions.includes(resolutionValue)) {
        res.status(400).json({ error: '处理结果不合法' });
        return;
      }
      if (status === 'resolved' && !resolutionValue) {
        res.status(400).json({ error: '标记已解决时请选择处理结果' });
        return;
      }
      const noteText = resolution_note === undefined || resolution_note === null
        ? ''
        : String(resolution_note).trim();
      const replyText = reply === undefined || reply === null ? '' : String(reply).trim();
      if (noteText.length > 1000 || replyText.length > 1000) {
        res.status(400).json({ error: '处理说明与回复均不能超过 1000 字' });
        return;
      }

      const detail = await DisputeModel.getDisputeDetailAdmin(id);
      if (!detail) { res.status(404).json({ error: '纠纷不存在' }); return; }
      if (detail.status === 'cancelled') {
        res.status(409).json({ error: '纠纷已由用户撤销，不能再处理' });
        return;
      }
      if (detail.status === 'closed') {
        res.status(409).json({ error: '纠纷已结案，不能再修改处理结论' });
        return;
      }
      // 提前结案仅限已裁决（申诉期内）且管理员核实双方已履行的情形
      if (status === 'closed' && !['resolved', 'rejected'].includes(detail.status)) {
        res.status(409).json({ error: '请先作出裁决，核实履行后再结案' });
        return;
      }
      const finalResolution = status === 'processing'
        ? null
        : status === 'closed'
          ? (resolutionValue || detail.resolution || null)
          : resolutionValue;
      if (status === 'closed' && !finalResolution) {
        res.status(400).json({ error: '结案前请先记录处理结果' });
        return;
      }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const cfg = await getSecuritySettings();
      // 履行义务方：退款/退货/补偿裁决需指定败诉方（默认卖家），限期线下履行
      let liableUserId: number | null = null;
      if (status === 'resolved' && ['refund', 'return', 'compensate'].includes(String(finalResolution))) {
        const parsed = Number(liable_user_id);
        liableUserId = [Number(detail.buyer_id), Number(detail.seller_id)].includes(parsed)
          ? parsed
          : Number(detail.seller_id);
      }
      await DisputeModel.updateDisputeAdmin(id, {
        status: status as Exclude<DisputeModel.DisputeStatus, 'open' | 'cancelled'>,
        resolution: finalResolution as DisputeModel.DisputeResolution | null,
        resolutionNote: noteText || null,
        reply: replyText || null,
        adminId,
        adminName,
        appealDays: cfg.disputeAppealDays,
        liableUserId,
        fulfillmentDays: cfg.disputeFulfillmentDays
      });

      const statusLabel = DisputeModel.DISPUTE_STATUS_LABELS[status as DisputeModel.DisputeStatus] || status;
      const resolutionLabel = finalResolution
        ? DisputeModel.DISPUTE_RESOLUTION_LABELS[finalResolution as DisputeModel.DisputeResolution] || finalResolution
        : '';
      const summary = noteText
        ? `纠纷 #${id}（订单 #${detail.order_id}）标记为「${statusLabel}」：${noteText.slice(0, 60)}`
        : `纠纷 #${id}（订单 #${detail.order_id}）标记为「${statusLabel}」`;
      await AdminModel.logAdminAction(
        adminId, adminName, 'update_dispute', 'order_dispute', id, summary,
        { status: detail.status, resolution: detail.resolution, resolution_note: detail.resolution_note }
      );

      const adjudicated = status === 'resolved' || status === 'rejected';
      const lifecycleNote = adjudicated
        ? `裁决后 ${cfg.disputeAppealDays} 天为申诉期，如有异议请在订单纠纷中补充证据；期满无异议将自动结案。`
        : status === 'closed'
          ? '纠纷已结案，商品与订单的相关限制已解除。'
          : '';
      const recipients = Array.from(new Set([Number(detail.buyer_id), Number(detail.seller_id)].filter(Boolean)));
      await Promise.all(
        recipients.map((uid) =>
          sendDirectSystemMessage({
            userId: uid,
            category: 'order_dispute',
            severity: status === 'resolved' ? 'info' : status === 'rejected' ? 'warning' : 'info',
            title: `订单 #${detail.order_id} 纠纷${statusLabel}`,
            content: `${replyText || noteText || `管理员已将纠纷状态更新为「${statusLabel}」。${resolutionLabel ? `处理结果：${resolutionLabel}。` : ''}请在订单详情查看处理进度。`}${lifecycleNote ? ` ${lifecycleNote}` : ''}`,
            actionUrl: '/profile?menu=orders',
            actionLabel: '查看订单纠纷',
            relatedType: 'order_dispute',
            relatedId: detail.order_id,
            senderId: adminId,
            senderName: `管理员 ${adminName}`
          }).catch((error) => console.error('[Admin] 纠纷通知发送失败:', error))
        )
      );

      res.json({ message: '纠纷处理已保存，并已通知买卖双方', data: await DisputeModel.getDisputeDetailAdmin(id) });
    } catch (error) {
      console.error('[Admin] 处理纠纷错误:', error);
      res.status(500).json({ error: '处理纠纷失败' });
    }
  }

  /* ===== 类目 ===== */

  static async listCategories(_req: Request, res: Response): Promise<void> {
    try {
      res.json({ items: await AdminModel.listCategoriesAdmin() });
    } catch (error) {
      console.error('[Admin] 类目列表错误:', error);
      res.status(500).json({ error: '获取类目列表失败' });
    }
  }

  static async createCategory(req: Request, res: Response): Promise<void> {
    try {
      const { name, icon, sort_order } = req.body || {};
      const trimmed = typeof name === 'string' ? name.trim() : '';
      if (!trimmed || trimmed.length > 20) { res.status(400).json({ error: '类目名称不合法（1-20 字）' }); return; }
      const iconStr = typeof icon === 'string' ? icon.trim() : '';
      const sort = Number.isInteger(Number(sort_order)) ? Number(sort_order) : 0;
      const result = await AdminModel.createCategory(trimmed, iconStr, sort);
      if (!result.ok) { res.status(409).json({ error: '类目名称已存在' }); return; }
      await AdminModel.logAdminAction(me(req), await adminNameOf(me(req)), 'create_category', 'category', result.id, `新建类目「${trimmed}」`);
      res.status(201).json({ message: '类目已创建', id: result.id });
    } catch (error) {
      console.error('[Admin] 创建类目错误:', error);
      res.status(500).json({ error: '创建类目失败' });
    }
  }

  static async updateCategory(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const prev = await AdminModel.findCategoryById(id);
      if (!prev) { res.status(404).json({ error: '类目不存在' }); return; }
      const { name, icon, sort_order, is_active } = req.body || {};
      const fields: { name?: string; icon?: string; sort_order?: number; is_active?: number } = {};
      if (is_active !== undefined) {
        if (![0, 1, true, false].includes(is_active)) { res.status(400).json({ error: '启用状态不合法' }); return; }
        fields.is_active = is_active ? 1 : 0;
      }
      if (name !== undefined) {
        const trimmed = String(name).trim();
        if (!trimmed || trimmed.length > 20) { res.status(400).json({ error: '类目名称不合法（1-20 字）' }); return; }
        fields.name = trimmed;
      }
      if (icon !== undefined) fields.icon = String(icon).trim();
      if (sort_order !== undefined && Number.isInteger(Number(sort_order))) fields.sort_order = Number(sort_order);
      const result = await AdminModel.updateCategory(id, fields);
      if (!result.ok) { res.status(409).json({ error: '类目名称已存在' }); return; }
      const activeText = fields.is_active === undefined ? '' : fields.is_active ? '，启用该类目' : '，停用该类目';
      await AdminModel.logAdminAction(
        me(req), await adminNameOf(me(req)), 'update_category', 'category', id,
        `更新类目 #${id}${fields.name ? ` →「${fields.name}」` : ''}${activeText}`,
        { name: String(prev.name), icon: String(prev.icon || ''), sort_order: Number(prev.sort_order || 0), is_active: Number(prev.is_active ?? 1) }
      );
      res.json({ message: '类目已更新' });
    } catch (error) {
      console.error('[Admin] 更新类目错误:', error);
      res.status(500).json({ error: '更新类目失败' });
    }
  }

  static async deleteCategory(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const prev = await AdminModel.findCategoryById(id);
      const result = await AdminModel.deleteCategory(id);
      if (!result.ok) {
        if (result.reason === 'notfound') { res.status(404).json({ error: '类目不存在' }); return; }
        if (result.reason === 'inuse') {
          res.status(409).json({ error: `类目下仍有 ${result.count} 个商品，无法删除` });
          return;
        }
      }
      await AdminModel.logAdminAction(
        me(req), await adminNameOf(me(req)), 'delete_category', 'category', id,
        `删除类目「${prev?.name ?? `#${id}`}」`,
        prev ? { name: String(prev.name), icon: String(prev.icon || ''), sort_order: Number(prev.sort_order || 0) } : null
      );
      res.json({ message: '类目已删除' });
    } catch (error) {
      console.error('[Admin] 删除类目错误:', error);
      res.status(500).json({ error: '删除类目失败' });
    }
  }

  /* ===== 评价 ===== */

  static async listReviews(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const rating = typeof req.query.rating === 'string' ? req.query.rating : 'all';
      const { items, total } = await AdminModel.listReviewsAdmin(search, rating, page, pageSize, offset);
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 评价列表错误:', error);
      res.status(500).json({ error: '获取评价列表失败' });
    }
  }

  static async reviewSummary(_req: Request, res: Response): Promise<void> {
    try {
      res.json(await AdminModel.reviewSummary());
    } catch (error) {
      console.error('[Admin] 评价统计错误:', error);
      res.status(500).json({ error: '获取评价统计失败' });
    }
  }

  static async deleteReview(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const review = await AdminModel.findReviewBrief(id);
      if (!review) { res.status(404).json({ error: '评价不存在' }); return; }

      const reasonRaw = req.body?.reason ?? req.query?.reason ?? '';
      const reason = typeof reasonRaw === 'string' && reasonRaw.trim()
        ? reasonRaw.trim().slice(0, 200)
        : '评价内容不符合校园友善交流规范';
      const notifyUser = req.body?.notifyUser !== false && req.query?.notifyUser !== 'false';

      const ok = await AdminModel.deleteReview(id);
      if (!ok) { res.status(404).json({ error: '评价不存在' }); return; }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'delete_review',
        'review',
        id,
        `删除评价 #${id}（评价人：${review.reviewer_name || review.reviewer_id}，原因：${reason}）`
      );

      if (notifyUser && review.reviewer_id) {
        const excerpt = String(review.content || '').slice(0, 40);
        await sendDirectSystemMessage({
          userId: Number(review.reviewer_id),
          category: 'review_issue',
          severity: 'warning',
          title: '您发表的一条交易评价已被删除',
          content: `您对商品「${review.product_title || `订单 #${review.order_id}`}」发表的评价${excerpt ? `（“${excerpt}${String(review.content || '').length > 40 ? '…' : ''}”）` : ''}因违规已被管理员删除。原因：${reason}。请文明友善交流，共同维护校园交易环境。`,
          relatedType: 'review',
          relatedId: id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
        });
      }

      res.json({ message: '评价已删除并已通知评价人' });
    } catch (error) {
      console.error('[Admin] 删除评价错误:', error);
      res.status(500).json({ error: '删除评价失败' });
    }
  }

  /** POST /api/admin/reviews/:id/warn — 对评论发出系统消息警告（不删评） */
  static async warnReview(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const review = await AdminModel.findReviewBrief(id);
      if (!review || !review.reviewer_id) { res.status(404).json({ error: '评价不存在' }); return; }

      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim().slice(0, 200)
          : '评价表述存在不当之处，请注意遵守校园社区规范';
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);

      await sendDirectSystemMessage({
        userId: Number(review.reviewer_id),
        category: 'review_issue',
        severity: 'warning',
        title: '您的交易评价收到平台规范提醒',
        content: `您对商品「${review.product_title || `订单 #${review.order_id}`}」发表的评价存在问题，管理员提醒：${reason}。如再次违规，评价可能被移除并影响账号信用。`,
        relatedType: 'review',
        relatedId: id,
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
      });

      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'warn_review',
        'review',
        id,
        `向评价 #${id} 的发布者 ${review.reviewer_name || review.reviewer_id} 发送提醒：${reason}`
      );

      res.json({ message: '已向评价发布者发送系统提醒' });
    } catch (error) {
      console.error('[Admin] 评价提醒错误:', error);
      res.status(500).json({ error: '发送评价提醒失败' });
    }
  }

  /* ===== 消息监管（只读） ===== */

  static async listConversations(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const { items, total } = await AdminModel.listConversationsAdmin(search, page, pageSize, offset);
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 会话列表错误:', error);
      res.status(500).json({ error: '获取会话列表失败' });
    }
  }

  static async getConversationMessages(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const data = await AdminModel.getConversationMessages(id);
      if (!data) { res.status(404).json({ error: '会话不存在' }); return; }
      res.json(data);
    } catch (error) {
      console.error('[Admin] 会话消息错误:', error);
      res.status(500).json({ error: '获取会话消息失败' });
    }
  }

  /* ===== 文件 ===== */

  static async listFiles(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const uploadType = typeof req.query.upload_type === 'string' ? req.query.upload_type : 'all';
      const data = await AdminModel.listFilesAdmin(uploadType, page, pageSize, offset);
      res.json({ ...data, page, pageSize });
    } catch (error) {
      console.error('[Admin] 文件列表错误:', error);
      res.status(500).json({ error: '获取文件列表失败' });
    }
  }

  static async deleteFile(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const file = await AdminModel.findFileById(id);
      if (!file) { res.status(404).json({ error: '文件不存在' }); return; }
      // 仍被业务数据引用时拒绝：物理删除不可撤销，裂图会直接出现在前台与凭证里
      const refs = await AdminModel.findFileReferences(String(file.filename));
      if (refs.length) {
        res.status(409).json({
          error: `该文件仍被引用（${refs.map((r) => `${r.label} ${r.count} 处`).join('、')}），请先解除引用后再删除`
        });
        return;
      }
      // 磁盘路径守卫：仅允许 uploads/<type>/<filename>
      const uploadsDir = path.resolve(__dirname, '../../uploads');
      const filePath = path.resolve(uploadsDir, String(file.upload_type), path.basename(String(file.filename)));
      if (filePath.startsWith(uploadsDir + path.sep) && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      await AdminModel.deleteFileRecord(id);
      await AdminModel.logAdminAction(me(req), await adminNameOf(me(req)), 'delete_file', 'file', id, `删除上传文件 ${file.upload_type}/${file.filename}`);
      res.json({ message: '文件已删除' });
    } catch (error) {
      console.error('[Admin] 删除文件错误:', error);
      res.status(500).json({ error: '删除文件失败' });
    }
  }

  /* ===== 日志 ===== */

  static async listLogs(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const admin = typeof req.query.admin === 'string' ? req.query.admin.trim() : '';
      const action = typeof req.query.action === 'string' ? req.query.action : 'all';
      const { items, total } = await AdminModel.listLogs(admin, action, page, pageSize, offset);
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 日志列表错误:', error);
      res.status(500).json({ error: '获取操作日志失败' });
    }
  }

  /** GET /api/admin/logs/:id — 日志详情：完整说明、操作前快照、对象当前状态、撤销原因 */
  static async getLogDetail(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const log = await AdminModel.findLogById(id);
      if (!log) { res.status(404).json({ error: '日志不存在' }); return; }

      let prevState: unknown = null;
      if (log.prev_state) {
        try { prevState = JSON.parse(String(log.prev_state)); } catch { prevState = null; }
      }

      let targetSummary: Record<string, unknown> | null = null;
      const targetId = Number(log.target_id || 0);
      if (targetId > 0) {
        switch (String(log.target_type)) {
          case 'user':
            targetSummary = (await AdminModel.findUserBrief(targetId)) as unknown as Record<string, unknown> | null;
            break;
          case 'product':
            targetSummary = (await AdminModel.getProductDetail(targetId)) as unknown as Record<string, unknown> | null;
            break;
          case 'category':
            targetSummary = (await AdminModel.findCategoryById(targetId)) as unknown as Record<string, unknown> | null;
            break;
          case 'notification':
            targetSummary = (await SystemNotificationModel.findSystemNotificationById(targetId)) as unknown as Record<string, unknown> | null;
            break;
          case 'order':
            targetSummary = (await AdminModel.getOrderDetail(targetId)) as unknown as Record<string, unknown> | null;
            break;
          case 'order_dispute':
            targetSummary = (await DisputeModel.getDisputeDetailAdmin(targetId)) as Record<string, unknown> | null;
            break;
          default:
            targetSummary = null;
        }
      }

      const relatedLogs = targetId > 0
        ? await AdminModel.listLogsByTarget(String(log.target_type), targetId, id)
        : [];

      res.json({
        log: {
          ...log,
          ...AdminModel.describeRevert(log),
          revert_required_role: 'super_admin',
        },
        prevState,
        targetSummary,
        relatedLogs,
      });
    } catch (error) {
      console.error('[Admin] 日志详情错误:', error);
      res.status(500).json({ error: '获取日志详情失败' });
    }
  }

  /** POST /api/admin/logs/:id/revert — 按 action 执行对应的逆向操作 */
  static async revertLog(req: Request, res: Response): Promise<void> {
    try {
      const logId = parseId(req.params.id);
      if (!logId) { res.status(400).json({ error: '参数不合法' }); return; }
      const log = await AdminModel.findLogById(logId);
      if (!log) { res.status(404).json({ error: '日志不存在' }); return; }
      if (log.reverted_at) { res.status(409).json({ error: '该操作已撤销，请勿重复操作' }); return; }

      const meta = AdminModel.describeRevert(log);
      if (!meta.can_revert) {
        res.status(409).json({ error: meta.revert_hint || '该操作不支持撤销' });
        return;
      }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      // 撤销统一收口：仅超级管理员可执行，前端隐藏按钮只是体验，后端是最终闸门
      if (!(await operatorIsSuperAdmin(adminId))) {
        res.status(403).json({ error: '仅超级管理员可以撤销操作日志' });
        return;
      }
      const targetId = log.target_id ? Number(log.target_id) : null;
      let prev: Record<string, any> | null = null;
      if (log.prev_state) {
        try { prev = JSON.parse(String(log.prev_state)); } catch { prev = null; }
      }

      const action = String(log.action);
      let revertMsg = '';
      let auditAction = '';
      let auditTargetType = String(log.target_type);
      let auditTargetId: number | null = targetId;
      let auditPrev: Record<string, unknown> | null = null;

      if (action === 'ban_user' || action === 'unban_user') {
        if (!targetId) { res.status(400).json({ error: '缺少目标用户' }); return; }
        if (targetId === adminId) { res.status(400).json({ error: '不能对自己的账号执行状态变更' }); return; }
        const target = await AdminModel.findUserBrief(targetId);
        if (!target) { res.status(404).json({ error: '目标用户不存在' }); return; }
        if (target.role !== 'user') { res.status(403).json({ error: '管理员账号不受封禁操作影响' }); return; }
        const expected = action === 'ban_user' ? 'banned' : 'active';
        const nextStatus: 'active' | 'banned' = action === 'ban_user' ? 'active' : 'banned';
        if (target.status !== expected) {
          res.status(409).json({ error: `用户当前状态已变更（${target.status}），无需撤销` });
          return;
        }
        if (nextStatus === 'active') {
          await AdminModel.updateUserStatus(targetId, 'active');
        } else {
          // 撤销解封：尽量恢复原封禁到期时间与原因，老日志无快照时按永久封禁处理
          const until = prev?.ban_until ? String(prev.ban_until) : null;
          const reason = String(prev?.ban_reason || '撤销解封操作，恢复封禁');
          await AdminModel.setUserBan(targetId, until, reason);
          disconnectUserSocket(targetId, '管理员撤销解封并重新封禁账号');
        }
        await sendDirectSystemMessage({
          userId: targetId,
          category: 'account_security',
          severity: nextStatus === 'banned' ? 'danger' : 'info',
          title: nextStatus === 'banned' ? '您的账号已被管理员封禁' : '您的账号已解封并恢复正常',
          content:
            nextStatus === 'banned'
              ? `您好，${target.username}：管理员已撤销此前的解封操作并重新封禁您的账号，目前您暂无法登录系统。如有异议请联系校园管理员申诉核实。`
              : `您好，${target.username}：管理员已撤销此前的封禁操作，您的账号现已恢复正常，可以重新登录校园交易。`,
          relatedType: 'user',
          relatedId: targetId,
          senderName: `管理员 ${adminName}`,
          forceEmail: true,
          emailReasonTag:
            nextStatus === 'banned'
              ? '账号封禁通知 · 无法登录邮件直达'
              : '账号解封通知 · 已可重新登录',
          emailActionUrl: nextStatus === 'banned' ? null : '/auth',
          emailActionLabel: nextStatus === 'banned' ? null : '前往登录校园交易',
        });
        auditAction = nextStatus === 'banned' ? 'ban_user' : 'unban_user';
        revertMsg = `撤销日志 #${logId}：${nextStatus === 'active' ? '解封' : '重新封禁'}用户 ${target.username}`;
      } else if (action === 'set_role') {
        if (!targetId) { res.status(400).json({ error: '缺少目标用户' }); return; }
        if (targetId === adminId) { res.status(400).json({ error: '不能修改自己的角色' }); return; }
        const target = await AdminModel.findUserBrief(targetId);
        if (!target) { res.status(404).json({ error: '目标用户不存在' }); return; }
        if (target.role === 'super_admin') { res.status(403).json({ error: '超级管理员身份不可变更' }); return; }
        let restoreRole: 'user' | 'admin' | null =
          prev?.role === 'user' || prev?.role === 'admin' ? prev.role : null;
        if (!restoreRole) {
          const m = /设为 (admin|user)$/.exec(String(log.detail || ''));
          if (m) restoreRole = m[1] === 'admin' ? 'user' : 'admin';
        }
        if (!restoreRole) { res.status(409).json({ error: '缺少修改前的角色信息' }); return; }
        if (target.role === restoreRole) {
          res.status(409).json({ error: `用户当前已是 ${restoreRole}，无需撤销` });
          return;
        }
        auditPrev = { role: String(target.role) };
        await AdminModel.updateUserRole(targetId, restoreRole);
        auditAction = 'set_role';
        revertMsg = `撤销日志 #${logId}：将 ${target.username} 角色恢复为 ${restoreRole}`;
      } else if (action === 'remove_product' || action === 'restore_product') {
        if (!targetId) { res.status(400).json({ error: '缺少目标商品' }); return; }
        const detail = await AdminModel.getProductDetail(targetId) as { title?: string; status?: string } | null;
        if (!detail) { res.status(404).json({ error: '目标商品不存在' }); return; }
        const expected = action === 'remove_product' ? 'removed' : 'available';
        const nextStatus: 'available' | 'removed' = action === 'remove_product' ? 'available' : 'removed';
        if (detail.status !== expected) {
          res.status(409).json({ error: `商品当前状态为 ${detail.status}，无法执行逆向切换` });
          return;
        }
        const ok = await AdminModel.setProductStatus(targetId, nextStatus);
        if (!ok) { res.status(409).json({ error: '商品状态不可操作' }); return; }
        auditAction = nextStatus === 'removed' ? 'remove_product' : 'restore_product';
        revertMsg = `撤销日志 #${logId}：${nextStatus === 'available' ? '恢复上架' : '重新下架'}商品「${detail.title ?? targetId}」`;
      } else if (action === 'hide_product' || action === 'show_product') {
        if (!targetId) { res.status(400).json({ error: '缺少目标商品' }); return; }
        const detail = await AdminModel.getProductDetail(targetId) as { title?: string; admin_hidden?: number } | null;
        if (!detail) { res.status(404).json({ error: '目标商品不存在' }); return; }
        const expectedHidden = action === 'hide_product';
        if (Boolean(detail.admin_hidden) !== expectedHidden) {
          res.status(409).json({ error: '商品可见状态已变更，无需撤销' });
          return;
        }
        const restored = await AdminModel.setProductHidden(targetId, !expectedHidden, null);
        if (!restored.ok) { res.status(409).json({ error: '商品不存在' }); return; }
        auditAction = expectedHidden ? 'show_product' : 'hide_product';
        revertMsg = `撤销日志 #${logId}：${expectedHidden ? '取消隐藏' : '重新隐藏'}商品「${detail.title ?? targetId}」`;
      } else if (action === 'create_category') {
        if (!targetId) { res.status(409).json({ error: '历史记录缺少类目 ID' }); return; }
        const current = await AdminModel.findCategoryById(targetId);
        const del = await AdminModel.deleteCategory(targetId);
        if (!del.ok) {
          if (del.reason === 'notfound') { res.status(404).json({ error: '该类目已不存在' }); return; }
          res.status(409).json({ error: `类目下已有 ${del.count} 个商品，无法撤销删除` });
          return;
        }
        auditAction = 'delete_category';
        auditPrev = current ? { name: String(current.name), icon: String(current.icon || ''), sort_order: Number(current.sort_order || 0) } : null;
        revertMsg = `撤销日志 #${logId}：删除新建类目「${current?.name ?? `#${targetId}`}」`;
      } else if (action === 'update_category') {
        if (!targetId || !prev?.name) { res.status(409).json({ error: '缺少修改前的类目快照' }); return; }
        const current = await AdminModel.findCategoryById(targetId);
        if (!current) { res.status(404).json({ error: '目标类目已不存在' }); return; }
        const upd = await AdminModel.updateCategory(targetId, {
          name: String(prev.name),
          icon: String(prev.icon || ''),
          sort_order: Number(prev.sort_order || 0),
          ...(prev.is_active === undefined ? {} : { is_active: Number(prev.is_active) })
        });
        if (!upd.ok) { res.status(409).json({ error: `名称「${prev.name}」已被其他类目占用` }); return; }
        auditAction = 'update_category';
        auditPrev = {
          name: String(current.name), icon: String(current.icon || ''), sort_order: Number(current.sort_order || 0),
          is_active: Number((current as { is_active?: number }).is_active ?? 1)
        };
        revertMsg = `撤销日志 #${logId}：还原类目 #${targetId} 为「${prev.name}」`;
      } else if (action === 'delete_category') {
        if (!prev?.name) { res.status(409).json({ error: '缺少类目快照，无法重建' }); return; }
        const created = await AdminModel.createCategory(String(prev.name), String(prev.icon || ''), Number(prev.sort_order || 0));
        if (!created.ok) { res.status(409).json({ error: `类目「${prev.name}」已存在，无法重复重建` }); return; }
        auditAction = 'create_category';
        auditTargetId = created.id;
        revertMsg = `撤销日志 #${logId}：重建类目「${prev.name}」`;
      } else if (action === 'update_order_note') {
        if (!targetId || !prev) { res.status(409).json({ error: '缺少修改前的订单标注快照' }); return; }
        if (!(await AdminModel.orderExists(targetId))) { res.status(404).json({ error: '订单不存在' }); return; }
        const current = await AdminModel.getOrderNote(targetId);
        const restoreFlag: AdminModel.DisputeFlag =
          prev.dispute_flag === 'disputed' || prev.dispute_flag === 'resolved' ? prev.dispute_flag : 'none';
        const restoreNote = typeof prev.note === 'string' ? prev.note : '';
        await AdminModel.upsertOrderNote(targetId, restoreFlag, restoreNote, adminId, adminName);
        auditAction = 'update_order_note';
        auditPrev = { dispute_flag: current.dispute_flag, note: current.note };
        revertMsg = `撤销日志 #${logId}：还原订单 #${targetId} 的纠纷标记与备注`;
      } else if (action === 'mute_user' || action === 'unmute_user') {
        if (!targetId) { res.status(400).json({ error: '缺少目标用户' }); return; }
        const target = await AdminModel.findUserBrief(targetId);
        if (!target) { res.status(404).json({ error: '目标用户不存在' }); return; }
        const muteActive = !!target.mute_until && new Date(String(target.mute_until)).getTime() > Date.now();
        if (action === 'mute_user') {
          if (!muteActive) { res.status(409).json({ error: '该用户当前未被禁言，无需撤销' }); return; }
          await AdminModel.clearUserRestriction(targetId, 'mute');
          auditAction = 'unmute_user';
          auditPrev = { mute_until: target.mute_until, mute_reason: target.mute_reason };
          revertMsg = `撤销日志 #${logId}：解除用户 ${target.username} 的禁言`;
        } else {
          if (muteActive) { res.status(409).json({ error: '该用户当前仍在禁言中，无需撤销' }); return; }
          if (!prev?.mute_until) { res.status(409).json({ error: '缺少原禁言到期时间，无法恢复' }); return; }
          await AdminModel.setUserMute(targetId, String(prev.mute_until), prev.mute_reason ? String(prev.mute_reason) : null);
          auditAction = 'mute_user';
          auditPrev = { mute_until: target.mute_until, mute_reason: target.mute_reason };
          revertMsg = `撤销日志 #${logId}：恢复对用户 ${target.username} 的禁言`;
        }
      } else if (action === 'ban_publish' || action === 'unban_publish') {
        if (!targetId) { res.status(400).json({ error: '缺少目标用户' }); return; }
        const target = await AdminModel.findUserBrief(targetId);
        if (!target) { res.status(404).json({ error: '目标用户不存在' }); return; }
        const publishActive = !!target.publish_ban_until && new Date(String(target.publish_ban_until)).getTime() > Date.now();
        if (action === 'ban_publish') {
          if (!publishActive) { res.status(409).json({ error: '该用户当前未被禁止发布，无需撤销' }); return; }
          await AdminModel.clearUserRestriction(targetId, 'publish');
          auditAction = 'unban_publish';
          auditPrev = { publish_ban_until: target.publish_ban_until, publish_ban_reason: target.publish_ban_reason };
          revertMsg = `撤销日志 #${logId}：解除用户 ${target.username} 的发布限制`;
        } else {
          if (publishActive) { res.status(409).json({ error: '该用户当前仍处于发布限制中，无需撤销' }); return; }
          if (!prev?.publish_ban_until) { res.status(409).json({ error: '缺少原发布限制到期时间，无法恢复' }); return; }
          await AdminModel.setUserPublishBan(
            targetId,
            String(prev.publish_ban_until),
            prev.publish_ban_reason ? String(prev.publish_ban_reason) : null
          );
          auditAction = 'ban_publish';
          auditPrev = { publish_ban_until: target.publish_ban_until, publish_ban_reason: target.publish_ban_reason };
          revertMsg = `撤销日志 #${logId}：恢复对用户 ${target.username} 的发布限制`;
        }
      } else if (action === 'publish_announcement') {
        if (!targetId) { res.status(409).json({ error: '缺少公告 ID，无法撤回' }); return; }
        const notification = await SystemNotificationModel.findSystemNotificationById(targetId);
        if (!notification) { res.status(404).json({ error: '该公告已被删除，无需撤回' }); return; }
        const snapshot = {
          scope: notification.scope,
          user_id: notification.user_id,
          category: notification.category,
          severity: notification.severity,
          title: notification.title,
          content: notification.content,
          action_url: notification.action_url,
          action_label: notification.action_label,
          is_pinned: notification.is_pinned,
        };
        const deleted = await SystemNotificationModel.deleteSystemNotification(targetId);
        if (!deleted) { res.status(409).json({ error: '公告撤回失败' }); return; }
        auditAction = 'delete_notification';
        auditPrev = snapshot;
        revertMsg = `撤销日志 #${logId}：撤回公告「${notification.title}」`;
      } else if (action === 'delete_notification') {
        if (!prev?.title || !prev?.content) {
          res.status(409).json({ error: '删除时未保存公告快照，内容已无法恢复，请重新编辑发布' });
          return;
        }
        const created = await SystemNotificationModel.createSystemNotification({
          scope: prev.scope === 'broadcast' ? 'broadcast' : 'direct',
          userId: prev.scope === 'direct' ? Number(prev.user_id) : undefined,
          category: String(prev.category || 'announcement') as NotificationCategory,
          severity: (['info', 'warning', 'danger'].includes(String(prev.severity))
            ? prev.severity
            : 'info') as NotificationSeverity,
          title: String(prev.title),
          content: String(prev.content),
          actionUrl: prev.action_url ? String(prev.action_url) : null,
          actionLabel: prev.action_label ? String(prev.action_label) : null,
          isPinned: Boolean(prev.is_pinned),
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
        });
        auditAction = 'publish_announcement';
        auditTargetId = created.id;
        auditPrev = { scope: created.scope, title: created.title };
        revertMsg = `撤销日志 #${logId}：重新发布公告「${created.title}」（原已读状态不恢复）`;
      } else {
        res.status(409).json({ error: '该操作不支持撤销' });
        return;
      }

      await AdminModel.markLogReverted(logId, adminName);
      await AdminModel.logAdminAction(adminId, adminName, auditAction, auditTargetType, auditTargetId, revertMsg, auditPrev);
      res.json({ message: revertMsg });
    } catch (error) {
      console.error('[Admin] 撤销操作失败:', error);
      res.status(500).json({ error: '撤销操作失败' });
    }
  }

  /* ===== 全量导出 CSV（右轨快捷导出用） ===== */

  static async exportCsv(req: Request, res: Response): Promise<void> {
    try {
      const type = String(req.params.type || '');
      const allowed = ['users', 'products', 'orders', 'reviews'];
      if (!allowed.includes(type)) { res.status(400).json({ error: '不支持的导出类型' }); return; }

      let rows: RowLike[] = [];
      let headers: string[] = [];
      if (type === 'users') {
        const { items } = await AdminModel.listUsers('', 1, 10000, 0);
        headers = ['ID', '用户名', '邮箱', '角色', '状态', '在售商品数', '订单数', '注册时间'];
        rows = items.map((u: any) => [u.id, u.username, u.email, u.role, u.status, u.product_count, u.order_count, u.created_at]);
      } else if (type === 'products') {
        const { items } = await AdminModel.listProductsAdmin('', 'all', 'all', 1, 10000, 0);
        headers = ['ID', '标题', '价格', '成色', '类目', '状态', '浏览量', '卖家', '发布时间'];
        rows = items.map((p: any) => [p.id, p.title, p.price, p.condition, p.category, p.status, p.view_count, p.seller_name, p.created_at]);
      } else if (type === 'orders') {
        const { items } = await AdminModel.listOrdersAdmin('all', '', 'all', 1, 10000, 0);
        headers = ['ID', '商品', '价格', '买家', '卖家', '交付方式', '状态', '纠纷标记', '管理员备注', '下单时间'];
        rows = items.map((o: any) => [o.id, o.product_title, o.price, o.buyer_name, o.seller_name, o.delivery_mode, o.status, o.dispute_flag, o.admin_note || '', o.created_at]);
      } else {
        const { items } = await AdminModel.listReviewsAdmin('', 'all', 1, 10000, 0);
        headers = ['ID', '商品', '评分', '内容', '评价人', '被评人', '时间'];
        rows = items.map((r: any) => [r.id, r.product_title, r.rating, r.content, r.reviewer_name, r.reviewee_name, r.created_at]);
      }

      const csv = '\uFEFF' + [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((r) => r.map(escapeCsvCell).join(',')),
      ].join('\r\n');
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${type}-${stamp}.csv"`);
      res.send(csv);
    } catch (error) {
      console.error('[Admin] 导出错误:', error);
      res.status(500).json({ error: '导出失败' });
    }
  }

  /* ===== AI 引擎设置（热生效） ===== */

  static async getAiSettings(_req: Request, res: Response): Promise<void> {
    try {
      const cfg = getAiConfig();
      res.json({
        enabled: cfg.masterEnabled,
        effectiveEnabled: cfg.enabled,
        chatEnabled: cfg.chatEnabled,
        describeEnabled: cfg.describeEnabled,
        provider: cfg.provider,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        hasApiKey: cfg.apiKey.length > 0,
        apiKeyMasked: maskApiKey(cfg.apiKey),
        apiKeySource: cfg.apiKeySource,
        temperature: cfg.temperature,
        maxTokens: cfg.maxTokens,
        maxToolRounds: cfg.maxToolRounds,
        timeoutMs: cfg.timeoutMs,
        maxHistoryMessages: cfg.maxHistoryMessages,
        enabledTools: cfg.enabledTools,
        systemPrompt: cfg.isCustomSystemPrompt ? cfg.systemPrompt : '',
        describePrompt: cfg.isCustomDescribePrompt ? cfg.describePrompt : '',
        updatedByName: cfg.updatedByName,
        updatedAt: cfg.updatedAt,
        defaults: {
          systemPrompt: DEFAULT_CHAT_SYSTEM_PROMPT,
          describePrompt: DEFAULT_DESCRIBE_SYSTEM_PROMPT,
        },
        presets: AI_PROVIDER_PRESETS,
        tools: ALL_AI_TOOLS,
      });
    } catch (error) {
      console.error('[Admin] 读取 AI 设置失败:', error);
      res.status(500).json({ error: '获取 AI 设置失败' });
    }
  }

  static async saveAiSettings(req: Request, res: Response): Promise<void> {
    try {
      const b = req.body || {};
      const baseUrl = typeof b.baseUrl === 'string' ? b.baseUrl.trim().replace(/\/+$/, '') : '';
      const model = typeof b.model === 'string' ? b.model.trim() : '';

      if (!/^https?:\/\/.+/.test(baseUrl) || baseUrl.length > 250) {
        res.status(400).json({ error: '接口地址须以 http:// 或 https:// 开头' });
        return;
      }
      if (!model || model.length > 100) {
        res.status(400).json({ error: '模型名称不能为空且不超过 100 字' });
        return;
      }

      const temperature = Number(b.temperature);
      const maxTokens = Math.round(Number(b.maxTokens));
      const maxToolRounds = Math.round(Number(b.maxToolRounds));
      const timeoutMs = Math.round(Number(b.timeoutMs));
      const maxHistoryMessages = Math.round(Number(b.maxHistoryMessages));

      if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
        res.status(400).json({ error: 'Temperature 需在 0.0 ~ 2.0 之间' });
        return;
      }
      if (!Number.isFinite(maxTokens) || maxTokens < 128 || maxTokens > 8192) {
        res.status(400).json({ error: '最大输出 Token 需在 128 ~ 8192 之间' });
        return;
      }
      if (!Number.isFinite(maxToolRounds) || maxToolRounds < 1 || maxToolRounds > 8) {
        res.status(400).json({ error: '工具调用轮数需在 1 ~ 8 之间' });
        return;
      }
      if (!Number.isFinite(timeoutMs) || timeoutMs < 5000 || timeoutMs > 120000) {
        res.status(400).json({ error: '请求超时需在 5000 ~ 120000 毫秒之间' });
        return;
      }
      if (!Number.isFinite(maxHistoryMessages) || maxHistoryMessages < 2 || maxHistoryMessages > 40) {
        res.status(400).json({ error: '会话上下文条数需在 2 ~ 40 之间' });
        return;
      }

      const rawTools = Array.isArray(b.enabledTools) ? b.enabledTools : ALL_AI_TOOL_NAMES;
      const enabledTools = rawTools.filter((t: unknown): t is string =>
        typeof t === 'string' && (ALL_AI_TOOL_NAMES as string[]).includes(t)
      );

      const provider = typeof b.provider === 'string' && b.provider.trim()
        ? b.provider.trim().slice(0, 32)
        : 'custom';

      const clearApiKey = Boolean(b.clearApiKey);
      const rawKey = typeof b.apiKey === 'string' ? b.apiKey.trim() : '';
      let apiKey: string | null | undefined = undefined;
      if (clearApiKey) {
        apiKey = null;
      } else if (rawKey.length > 0) {
        if (rawKey.length > 500) {
          res.status(400).json({ error: 'API Key 长度超出限制' });
          return;
        }
        apiKey = rawKey;
      }

      const sysPrompt = typeof b.systemPrompt === 'string' ? b.systemPrompt.trim() : '';
      const descPrompt = typeof b.describePrompt === 'string' ? b.describePrompt.trim() : '';
      if (sysPrompt.length > 6000 || descPrompt.length > 3000) {
        res.status(400).json({ error: '提示词内容过长' });
        return;
      }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const row = await AdminModel.upsertAiSettings(
        {
          enabled: Boolean(b.enabled),
          chatEnabled: b.chatEnabled !== false,
          describeEnabled: b.describeEnabled !== false,
          provider,
          baseUrl,
          model,
          apiKey,
          temperature: Number(temperature.toFixed(2)),
          maxTokens,
          maxToolRounds,
          timeoutMs,
          maxHistoryMessages,
          enabledTools,
          systemPrompt: sysPrompt || null,
          describePrompt: descPrompt || null,
        },
        adminId,
        adminName
      );
      applyAiDbCache(row ? (row as unknown as AiDbRow) : null);

      const nextCfg = getAiConfig();
      const detail = `更新 AI 配置（模型 ${nextCfg.model}，状态：${nextCfg.enabled ? '已启用' : '已关闭'}）`;
      await AdminModel.logAdminAction(adminId, adminName, 'update_ai_settings', 'ai', 1, detail);

      res.json({
        message: 'AI 设置已保存并即时生效',
        enabled: nextCfg.masterEnabled,
        effectiveEnabled: nextCfg.enabled,
        chatEnabled: nextCfg.chatEnabled,
        describeEnabled: nextCfg.describeEnabled,
        provider: nextCfg.provider,
        baseUrl: nextCfg.baseUrl,
        model: nextCfg.model,
        hasApiKey: nextCfg.apiKey.length > 0,
        apiKeyMasked: maskApiKey(nextCfg.apiKey),
        apiKeySource: nextCfg.apiKeySource,
        temperature: nextCfg.temperature,
        maxTokens: nextCfg.maxTokens,
        maxToolRounds: nextCfg.maxToolRounds,
        timeoutMs: nextCfg.timeoutMs,
        maxHistoryMessages: nextCfg.maxHistoryMessages,
        enabledTools: nextCfg.enabledTools,
        systemPrompt: nextCfg.isCustomSystemPrompt ? nextCfg.systemPrompt : '',
        describePrompt: nextCfg.isCustomDescribePrompt ? nextCfg.describePrompt : '',
        updatedByName: nextCfg.updatedByName,
        updatedAt: nextCfg.updatedAt,
      });
    } catch (error) {
      console.error('[Admin] 保存 AI 设置失败:', error);
      res.status(500).json({ error: '保存 AI 设置失败' });
    }
  }

  static async testAiConnection(req: Request, res: Response): Promise<void> {
    const cfg = getAiConfig();
    const b = req.body || {};
    const baseUrl = (typeof b.baseUrl === 'string' && b.baseUrl.trim() ? b.baseUrl.trim() : cfg.baseUrl).replace(/\/+$/, '');
    const model = typeof b.model === 'string' && b.model.trim() ? b.model.trim() : cfg.model;
    const apiKey = typeof b.apiKey === 'string' && b.apiKey.trim() ? b.apiKey.trim() : cfg.apiKey;

    if (!/^https?:\/\/.+/.test(baseUrl)) {
      res.status(400).json({ ok: false, error: '接口地址格式不合法' });
      return;
    }
    if (!apiKey) {
      res.status(400).json({ ok: false, error: '尚未配置 API Key，请先填写密钥' });
      return;
    }

    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(cfg.timeoutMs, 20_000));
    try {
      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: '回复 OK' }],
          max_tokens: 16,
          temperature: 0,
        }),
        signal: controller.signal,
      });
      const latencyMs = Date.now() - started;

      if (!upstream.ok) {
        const raw = await upstream.text().catch(() => '');
        let reason = raw.slice(0, 180) || `HTTP ${upstream.status}`;
        try {
          const parsed = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
          const msg = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message || parsed.message;
          if (msg) reason = msg.slice(0, 200);
        } catch {
          /* ignore */
        }
        res.json({ ok: false, status: upstream.status, latencyMs, model, error: reason });
        return;
      }

      const data = (await upstream.json()) as {
        model?: string;
        choices?: { message?: { content?: string } }[];
      };
      const reply = (data.choices?.[0]?.message?.content || 'OK').trim().slice(0, 60);
      res.json({
        ok: true,
        status: upstream.status,
        latencyMs,
        model: data.model || model,
        reply,
      });
    } catch (error) {
      const latencyMs = Date.now() - started;
      const msg = error instanceof Error ? error.message : String(error);
      res.json({
        ok: false,
        latencyMs,
        model,
        error: msg.includes('abort') ? '请求超时（超过 20 秒无响应）' : `连接失败：${msg.slice(0, 160)}`,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  /* ===== 系统消息与全站公告 ===== */

  static async listNotifications(req: Request, res: Response): Promise<void> {
    try {
      const { page, pageSize, offset } = AdminModel.normalizePage(req.query.page, req.query.pageSize);
      const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
      const category = typeof req.query.category === 'string' ? req.query.category : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const { items, total } = await SystemNotificationModel.listAdminNotifications(
        scope,
        category,
        search,
        page,
        pageSize,
        offset
      );
      res.json({ items, total, page, pageSize });
    } catch (error) {
      console.error('[Admin] 系统消息列表错误:', error);
      res.status(500).json({ error: '获取系统消息列表失败' });
    }
  }

  static async createNotification(req: Request, res: Response): Promise<void> {
    try {
      const scope = req.body?.scope === 'broadcast' ? 'broadcast' : 'direct';
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      const category = (
        ALLOWED_NOTIFICATION_CATEGORIES.includes(req.body?.category)
          ? req.body.category
          : scope === 'broadcast'
            ? 'announcement'
            : 'general'
      ) as NotificationCategory;
      const severity = (['info', 'warning', 'danger'].includes(req.body?.severity)
        ? req.body.severity
        : 'info') as NotificationSeverity;
      const actionUrl = typeof req.body?.actionUrl === 'string' ? req.body.actionUrl.trim() : '';
      const actionLabel = typeof req.body?.actionLabel === 'string' ? req.body.actionLabel.trim() : '';
      const isPinned = Boolean(req.body?.isPinned);

      if (!title || title.length > 120) {
        res.status(400).json({ error: '标题不能为空且不能超过 120 字' });
        return;
      }
      if (!content || content.length > 3000) {
        res.status(400).json({ error: '消息内容不能为空且不能超过 3000 字' });
        return;
      }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);

      if (scope === 'broadcast') {
        const created = await publishBroadcastAnnouncement({
          category,
          severity,
          title,
          content,
          actionUrl: actionUrl || null,
          actionLabel: actionLabel || null,
          relatedType: 'system',
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
          isPinned,
        });
        await AdminModel.logAdminAction(
          adminId,
          adminName,
          'publish_announcement',
          'notification',
          created.id,
          `发布全站公告「${title.slice(0, 50)}」`
        );
        res.status(201).json({ message: '全站公告已发布', notification: created });
        return;
      }

      // 定向消息支持传 userId 或 userIds 数组
      const rawIds: unknown[] = Array.isArray(req.body?.userIds)
        ? req.body.userIds
        : req.body?.userId !== undefined
          ? [req.body.userId]
          : [];
      const userIds = Array.from(
        new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))
      );
      if (userIds.length === 0) {
        res.status(400).json({ error: '定向系统消息必须指定至少一位接收用户' });
        return;
      }

      const sendEmail = Boolean(req.body?.sendEmail);
      const createdList = [];
      const invalidUserIds: number[] = [];
      let emailAttempted = 0;
      let emailSent = 0;
      let emailFailed = 0;

      for (const uid of userIds) {
        const exists = await AdminModel.findUserBrief(uid);
        if (!exists) {
          invalidUserIds.push(uid);
          continue;
        }
        const created = await sendDirectSystemMessage({
          userId: uid,
          category,
          severity,
          title,
          content,
          actionUrl: actionUrl || null,
          actionLabel: actionLabel || null,
          relatedType: 'user',
          relatedId: uid,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
          forceEmail: sendEmail,
          awaitEmail: true,
        });
        if (created.emailDelivery?.attempted) {
          emailAttempted += 1;
          if (created.emailDelivery.sent) emailSent += 1;
          else emailFailed += 1;
        }
        createdList.push(created);
      }

      if (createdList.length === 0) {
        res.status(404).json({
          error: invalidUserIds.length
            ? `未找到有效的接收用户（无效 ID：${invalidUserIds.join('、')}）`
            : '未找到有效的接收用户',
          invalidUserIds,
        });
        return;
      }

      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'send_system_message',
        'notification',
        createdList[0].id,
        `向 ${createdList.length} 位用户发送系统消息「${title.slice(0, 50)}」${emailSent > 0 ? `（邮件送达 ${emailSent} 人）` : ''}`
      );
      const mailNote =
        emailAttempted > 0
          ? emailFailed > 0
            ? `，其中邮件送达 ${emailSent} 人、失败 ${emailFailed} 人`
            : `，并已同步邮件送达 ${emailSent} 人`
          : '';
      const invalidNote = invalidUserIds.length
        ? `，另有 ${invalidUserIds.length} 个 ID 不存在（${invalidUserIds.join('、')}）`
        : '';
      res.status(201).json({
        message: `已向 ${createdList.length} 位用户发送系统消息${mailNote}${invalidNote}`,
        count: createdList.length,
        invalidUserIds,
        emailSummary: { attempted: emailAttempted, sent: emailSent, failed: emailFailed },
        notifications: createdList,
      });
    } catch (error) {
      console.error('[Admin] 发送系统消息错误:', error);
      res.status(500).json({ error: '发送系统消息失败' });
    }
  }

  static async deleteNotification(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const ok = await SystemNotificationModel.deleteSystemNotification(id);
      if (!ok) { res.status(404).json({ error: '通知不存在' }); return; }
      await AdminModel.logAdminAction(
        me(req),
        await adminNameOf(me(req)),
        'delete_notification',
        'notification',
        id,
        `撤回/删除系统通知 #${id}`
      );
      res.json({ message: '通知已撤回删除' });
    } catch (error) {
      console.error('[Admin] 删除系统消息错误:', error);
      res.status(500).json({ error: '删除通知失败' });
    }
  }

  static async getPhoneRiskSummary(_req: Request, res: Response): Promise<void> {
    try {
      const summary = await AdminModel.getPhoneRiskSummary();
      res.json(summary);
    } catch (error) {
      console.error('[Admin] 获取未绑手机风险概览错误:', error);
      res.status(500).json({ error: '获取统计失败' });
    }
  }

  static async sweepPhoneCompliance(req: Request, res: Response): Promise<void> {
    try {
      const result = await runPhoneComplianceSweep();
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'sweep_phone_compliance',
        'system',
        null,
        `手动巡检未绑手机账号：待绑定 ${result.scanned} 人，发送提醒 ${result.reminded} 人，逾期注销 ${result.deactivated} 人`
      );
      res.json({
        message: `巡检完成：共扫描 ${result.scanned} 个未绑手机账号，本次下发提醒 ${result.reminded} 人，自动注销 ${result.deactivated} 人`,
        ...result,
      });
    } catch (error) {
      console.error('[Admin] 手机号合规巡检错误:', error);
      res.status(500).json({ error: '巡检失败' });
    }
  }

  /* ===== 平台安全与统一密码配置 ===== */

  /* ===== 用户信用分级 ===== */

  /** 用户信用面板：等级 + 全量事件流水 */
  static async getUserTrust(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      if (!id) { res.status(400).json({ error: '参数不合法' }); return; }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }
      const [level, events, overdue] = await Promise.all([
        TrustModel.getUserTrustLevel(id),
        TrustModel.listUserTrustEvents(id, 100),
        TrustModel.countOverdueLosses(id),
      ]);
      res.json({
        trust_level: level,
        trust_level_label: TrustModel.TRUST_LEVEL_LABELS[level],
        overdue_losses: overdue,
        events: events.map((e) => ({
          ...e,
          event_label: TrustModel.TRUST_EVENT_LABELS[e.event_type],
          from_label: TrustModel.TRUST_LEVEL_LABELS[e.from_level],
          to_label: TrustModel.TRUST_LEVEL_LABELS[e.to_level],
        })),
      });
    } catch (error) {
      console.error('[Admin] 用户信用面板错误:', error);
      res.status(500).json({ error: '获取用户信用信息失败' });
    }
  }

  /** 手动调整信用等级：必须填理由，全量留痕 */
  static async setUserTrust(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { to_level, reason } = req.body || {};
      const levels: TrustModel.TrustLevel[] = ['normal', 'warned', 'restricted', 'dishonest'];
      if (!id || !levels.includes(to_level)) { res.status(400).json({ error: '参数不合法' }); return; }
      const reasonText = typeof reason === 'string' ? reason.trim() : '';
      if (reasonText.length < 5 || reasonText.length > 500) {
        res.status(400).json({ error: '手动调整信用等级必须填写 5-500 字理由' });
        return;
      }
      const target = await AdminModel.findUserBrief(id);
      if (!target) { res.status(404).json({ error: '用户不存在' }); return; }
      if (target.role !== 'user') { res.status(403).json({ error: '管理员账号不适用信用分级' }); return; }
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const result = await applyTrustChange(id, to_level, {
        eventType: 'manual',
        reason: reasonText,
        operatorId: adminId,
      });
      if (!result.changed) { res.status(409).json({ error: '用户已处于该信用等级' }); return; }
      await AdminModel.logAdminAction(
        adminId, adminName, 'adjust_user_trust', 'user', id,
        `调整用户 ${target.username} 信用等级：${TrustModel.TRUST_LEVEL_LABELS[result.from]} → ${TrustModel.TRUST_LEVEL_LABELS[result.to]}（${reasonText.slice(0, 80)}）`,
        { from_level: result.from, to_level: result.to }
      );
      res.json({ message: '信用等级已调整并通知用户', trust_level: result.to });
    } catch (error) {
      console.error('[Admin] 调整信用等级错误:', error);
      res.status(500).json({ error: '调整信用等级失败' });
    }
  }

  /** 信用申诉队列 */
  static async listTrustAppeals(req: Request, res: Response): Promise<void> {
    try {
      const status = String(req.query.status || 'pending');
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
      const data = await TrustModel.listAppealsAdmin(status, pageSize, (page - 1) * pageSize);
      res.json({ ...data, page, pageSize });
    } catch (error) {
      console.error('[Admin] 申诉队列错误:', error);
      res.status(500).json({ error: '获取申诉队列失败' });
    }
  }

  /** 申诉复核：通过需指定恢复后的等级（不得高于当前），驳回维持限制 */
  static async reviewTrustAppeal(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { decision, to_level, note } = req.body || {};
      if (!id || !['approved', 'rejected'].includes(decision)) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      const noteText = typeof note === 'string' ? note.trim() : '';
      if (noteText.length < 5 || noteText.length > 1000) {
        res.status(400).json({ error: '复核结论必须填写 5-1000 字说明（用户可见）' });
        return;
      }
      const appeal = await TrustModel.getAppealById(id);
      if (!appeal) { res.status(404).json({ error: '申诉不存在' }); return; }
      if (appeal.appeal_status !== 'pending') { res.status(409).json({ error: '该申诉已复核' }); return; }

      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const current = await TrustModel.getUserTrustLevel(appeal.user_id);
      let restored: TrustModel.TrustLevel | null = null;
      if (decision === 'approved') {
        const levels: TrustModel.TrustLevel[] = ['normal', 'warned', 'restricted', 'dishonest'];
        const target = levels.includes(to_level) ? (to_level as TrustModel.TrustLevel) : 'normal';
        if (TrustModel.TRUST_LEVEL_ORDER[target] >= TrustModel.TRUST_LEVEL_ORDER[current]) {
          res.status(400).json({ error: '恢复等级必须低于当前等级' });
          return;
        }
        const result = await applyTrustChange(appeal.user_id, target, {
          eventType: 'upgrade',
          reason: `申诉复核通过：${noteText.slice(0, 120)}`,
          operatorId: adminId,
          disputeId: appeal.dispute_id,
          notify: false,
        });
        restored = result.to;
      }
      await TrustModel.reviewAppealRecord(id, decision, noteText, adminId);
      await AdminModel.logAdminAction(
        adminId, adminName, 'review_trust_appeal', 'user', appeal.user_id,
        `复核用户 ${(appeal as any).username || appeal.user_id} 信用申诉：${decision === 'approved' ? `通过（恢复至 ${restored}）` : '驳回'}（${noteText.slice(0, 80)}）`,
        { appeal_id: id, decision, to_level: restored }
      );
      await sendDirectSystemMessage({
        userId: appeal.user_id,
        category: 'account_security',
        severity: decision === 'approved' ? 'info' : 'warning',
        title: decision === 'approved' ? '信用申诉已通过' : '信用申诉未通过',
        content: decision === 'approved'
          ? `您的信用申诉经复核通过，信用等级已恢复为「${TrustModel.TRUST_LEVEL_LABELS[restored!]}」。复核说明：${noteText}`
          : `您的信用申诉经复核未通过，当前限制维持。复核说明：${noteText}。履行裁决义务经确认后仍可回升信用等级。`,
        actionUrl: '/profile?menu=trust',
        actionLabel: '查看信用记录',
        relatedType: 'user',
        relatedId: appeal.user_id,
        senderId: adminId,
        senderName: `管理员 ${adminName}`,
      }).catch(() => {});
      res.json({ message: decision === 'approved' ? '申诉已通过并恢复等级' : '申诉已驳回', trust_level: restored ?? current });
    } catch (error) {
      console.error('[Admin] 申诉复核错误:', error);
      res.status(500).json({ error: '申诉复核失败' });
    }
  }

  /** 管理员核实裁决履行：confirm 确认（触发信用回升）/ reject 驳回履行声明 */
  static async handleDisputeFulfillment(req: Request, res: Response): Promise<void> {
    try {
      const id = parseId(req.params.id);
      const { action } = req.body || {};
      if (!id || !['confirm', 'reject'].includes(action)) {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      const detail = await DisputeModel.getDisputeDetailAdmin(id);
      if (!detail) { res.status(404).json({ error: '纠纷不存在' }); return; }
      if (!detail.liable_user_id || detail.fulfillment_status === 'none') {
        res.status(409).json({ error: '该纠纷没有需要履行的裁决义务' });
        return;
      }
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      if (action === 'confirm') {
        const ok = await DisputeModel.confirmFulfillment(id);
        if (!ok) { res.status(409).json({ error: '当前履行状态不可确认' }); return; }
        await upgradeForFulfillment(Number(detail.liable_user_id), id);
        await AdminModel.logAdminAction(
          adminId, adminName, 'confirm_dispute_fulfillment', 'order_dispute', id,
          `核实纠纷 #${id} 裁决义务已履行（订单 #${detail.order_id}）`
        );
        const recipients = Array.from(new Set([Number(detail.buyer_id), Number(detail.seller_id)]));
        await Promise.all(recipients.map((uid) =>
          sendDirectSystemMessage({
            userId: uid,
            category: 'order_dispute',
            severity: 'info',
            title: `订单 #${detail.order_id} 裁决履行已确认`,
            content: '管理员已核实裁决义务履行完成，履行记录已计入信用档案。',
            actionUrl: '/profile?menu=orders',
            actionLabel: '查看订单',
            relatedType: 'order_dispute',
            relatedId: detail.order_id,
            senderId: adminId,
            senderName: `管理员 ${adminName}`,
          }).catch(() => {})
        ));
        res.json({ message: '履行已确认，信用已按规则回升' });
      } else {
        const ok = await DisputeModel.rejectFulfillmentClaim(id);
        if (!ok) { res.status(409).json({ error: '当前没有待核实的履行声明' }); return; }
        await AdminModel.logAdminAction(
          adminId, adminName, 'reject_dispute_fulfillment', 'order_dispute', id,
          `驳回纠纷 #${id} 的履行声明（订单 #${detail.order_id}）`
        );
        await sendDirectSystemMessage({
          userId: Number(detail.liable_user_id),
          category: 'order_dispute',
          severity: 'warning',
          title: `订单 #${detail.order_id} 履行声明未获确认`,
          content: '管理员核实后认为裁决义务尚未履行完成，请继续按裁决线下履行并保留凭证。',
          actionUrl: '/profile?menu=orders',
          actionLabel: '查看订单',
          relatedType: 'order_dispute',
          relatedId: detail.order_id,
          senderId: adminId,
          senderName: `管理员 ${adminName}`,
        }).catch(() => {});
        res.json({ message: '已驳回履行声明' });
      }
    } catch (error) {
      console.error('[Admin] 履行核实错误:', error);
      res.status(500).json({ error: '履行核实失败' });
    }
  }

  static async getSecuritySettings(_req: Request, res: Response): Promise<void> {
    try {
      const settings = await getSecuritySettings();
      res.json(settings);
    } catch (error) {
      console.error('[Admin] 读取安全配置错误:', error);
      res.status(500).json({ error: '读取安全配置失败' });
    }
  }

  static async saveSecuritySettings(req: Request, res: Response): Promise<void> {
    try {
      const { defaultResetPassword, maxAccountsPerIp24h, maxAccountsPerDevice7d, phoneGraceDays, disputeAppealDays,
        disputeFulfillmentDays, trustRestrictedLosses, trustDishonestLosses, trustRecoveryDays, handoverConfirmHours } =
        req.body || {};
      if (defaultResetPassword !== undefined) {
        const pwd = String(defaultResetPassword).trim();
        if (pwd.length < 6 || pwd.length > 50) {
          res.status(400).json({ error: '统一默认密码长度须为 6-50 位' });
          return;
        }
      }
      const adminId = me(req);
      const adminName = await adminNameOf(adminId);
      const saved = await saveSecuritySettings(
        {
          defaultResetPassword,
          maxAccountsPerIp24h,
          maxAccountsPerDevice7d,
          phoneGraceDays,
          disputeAppealDays,
          disputeFulfillmentDays,
          trustRestrictedLosses,
          trustDishonestLosses,
          trustRecoveryDays,
          handoverConfirmHours,
        },
        adminId
      );
      await AdminModel.logAdminAction(
        adminId,
        adminName,
        'update_security_settings',
        'system',
        null,
        `更新平台安全配置（单IP限额:${saved.maxAccountsPerIp24h}/24h，单设备限额:${saved.maxAccountsPerDevice7d}/7d，手机号宽限:${saved.phoneGraceDays}天，纠纷申诉期:${saved.disputeAppealDays}天）`
      );
      res.json({ message: '安全配置已保存并立即生效', settings: saved });
    } catch (error) {
      console.error('[Admin] 保存安全配置错误:', error);
      res.status(500).json({ error: '保存安全配置失败' });
    }
  }

  /* ===== 平台功能开关 ===== */

  static async getFeatureSettings(_req: Request, res: Response): Promise<void> {
    try {
      const flags = await getFeatureFlags();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT setting_key, updated_at FROM system_settings WHERE setting_key LIKE 'feature.%' ORDER BY setting_key`
      );
      const updatedAt = rows.reduce((latest: string | null, row) => {
        const value = row.updated_at ? String(row.updated_at) : null;
        return value && (!latest || value > latest) ? value : latest;
      }, null);
      res.json({ flags, definitions: FEATURE_DEFS, updatedAt });
    } catch (error) {
      console.error('[Admin] 读取功能开关错误:', error);
      res.status(500).json({ error: '读取功能开关失败' });
    }
  }

  static async saveFeatureSettings(req: Request, res: Response): Promise<void> {
    try {
      const input = req.body?.flags && typeof req.body.flags === 'object' ? req.body.flags : req.body;
      if (!input || typeof input !== 'object') {
        res.status(400).json({ error: '参数不合法' });
        return;
      }
      const previous = await getFeatureFlags();
      const next = await saveFeatureFlags(input as Record<string, unknown>, me(req));
      const changed: string[] = [];
      for (const item of FEATURE_DEFS) {
        if (previous[item.key] !== next[item.key]) {
          changed.push(`${item.label}→${next[item.key] ? '开启' : '关闭'}`);
        }
      }
      if (!changed.length) {
        res.json({ message: '功能开关未发生变化', flags: next });
        return;
      }
      await AdminModel.logAdminAction(
        me(req),
        await adminNameOf(me(req)),
        'update_feature_flags',
        'system',
        null,
        `调整平台功能开关：${changed.join('、')}`,
        { flags: previous }
      );
      res.json({ message: `功能开关已保存：${changed.join('、')}`, flags: next });
    } catch (error) {
      console.error('[Admin] 保存功能开关错误:', error);
      res.status(500).json({ error: '保存功能开关失败' });
    }
  }

  /* ===== 未回复提醒设置 ===== */

  static async getReminderSettings(_req: Request, res: Response): Promise<void> {
    try {
      res.json(await getReplyReminderSettings());
    } catch (error) {
      console.error('[Admin] 读取提醒设置错误:', error);
      res.status(500).json({ error: '读取提醒设置失败' });
    }
  }

  static async saveReminderSettings(req: Request, res: Response): Promise<void> {
    try {
      const saved = await saveReplyReminderSettings(req.body || {}, me(req));
      await AdminModel.logAdminAction(
        me(req),
        await adminNameOf(me(req)),
        'update_reminder_settings',
        'system',
        null,
        `更新未回复提醒设置（阈值:${saved.minutes}分钟，反馈提醒:${saved.feedbackEnabled ? '开' : '关'}，私信提醒:${saved.chatEnabled ? '开' : '关'}）`
      );
      res.json({ message: '提醒设置已保存', settings: saved });
    } catch (error: any) {
      if (error?.statusCode === 400) {
        res.status(400).json({ error: error.message });
        return;
      }
      console.error('[Admin] 保存提醒设置错误:', error);
      res.status(500).json({ error: '保存提醒设置失败' });
    }
  }

  static async runReminderSweep(_req: Request, res: Response): Promise<void> {
    try {
      const result = await runReplyReminderSweep({ manual: true });
      res.json({ message: '巡检已完成', result });
    } catch (error) {
      console.error('[Admin] 手动巡检失败:', error);
      res.status(500).json({ error: '巡检失败' });
    }
  }
}

type RowLike = unknown[];
