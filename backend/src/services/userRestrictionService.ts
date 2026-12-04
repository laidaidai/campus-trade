import { RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';
import { User, UserModel } from '../models/userModel';
import { sendAccountNotificationEmail } from '../utils/emailService';

export type RestrictionType = 'ban' | 'mute' | 'publish';

export interface RestrictionState {
  ban: { active: boolean; until: Date | null; reason: string | null };
  mute: { active: boolean; until: Date | null; reason: string | null };
  publish: { active: boolean; until: Date | null; reason: string | null };
  /** 已到期、尚未清理的限制类型 */
  expired: RestrictionType[];
}

const toDate = (value: unknown): Date | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
};

const isFuture = (value: unknown, now: number): boolean => {
  const date = toDate(value);
  return !!date && date.getTime() > now;
};

export const formatRestrictionTime = (value: unknown): string => {
  const date = toDate(value);
  if (!date) return '永久';
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
};

/** 根据用户当前字段计算生效中的限制；不查库、不写库 */
export const evaluateRestrictions = (user: User, now = Date.now()): RestrictionState => {
  const banned = user.status === 'banned';
  const banUntil = toDate(user.ban_until);
  const banActive = banned && (!banUntil || banUntil.getTime() > now);
  const muteUntil = toDate(user.mute_until);
  const publishUntil = toDate(user.publish_ban_until);
  const expired: RestrictionType[] = [];
  if (banned && banUntil && banUntil.getTime() <= now) expired.push('ban');
  if (muteUntil && muteUntil.getTime() <= now) expired.push('mute');
  if (publishUntil && publishUntil.getTime() <= now) expired.push('publish');

  return {
    ban: { active: banActive, until: banUntil, reason: user.ban_reason || null },
    mute: {
      active: !!muteUntil && muteUntil.getTime() > now,
      until: muteUntil,
      reason: user.mute_reason || null,
    },
    publish: {
      active: !!publishUntil && publishUntil.getTime() > now,
      until: publishUntil,
      reason: user.publish_ban_reason || null,
    },
    expired,
  };
};

/** 惰性清理已到期字段，避免定时任务漏跑导致限制一直生效 */
export const clearExpiredRestrictions = async (user: User): Promise<void> => {
  const state = evaluateRestrictions(user);
  const now = Date.now();
  const sets: string[] = [];
  // params 预留给后续可能追加条件，目前只按 id 更新
  const params: unknown[] = [];

  if (state.expired.includes('ban') && user.status === 'banned') {
    sets.push("status = 'active'", 'ban_until = NULL', 'ban_reason = NULL');
  }
  if (state.expired.includes('mute')) {
    sets.push('mute_until = NULL', 'mute_reason = NULL');
  }
  if (state.expired.includes('publish')) {
    sets.push('publish_ban_until = NULL', 'publish_ban_reason = NULL');
  }
  if (!sets.length) return;

  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, user.id]);
};

export const getRestrictionStateForUser = async (userId: number): Promise<RestrictionState | null> => {
  const user = await UserModel.findById(userId);
  if (!user) return null;
  const state = evaluateRestrictions(user);
  if (state.expired.length) {
    // 过期即视为未限制；顺手清理，登录与写操作都不再被旧数据挡住
    await clearExpiredRestrictions(user);
    const patch: Partial<User> = {};
    if (state.expired.includes('ban')) {
      patch.status = 'active';
      patch.ban_until = null;
      patch.ban_reason = null;
    }
    if (state.expired.includes('mute')) {
      patch.mute_until = null;
      patch.mute_reason = null;
    }
    if (state.expired.includes('publish')) {
      patch.publish_ban_until = null;
      patch.publish_ban_reason = null;
    }
    return evaluateRestrictions({ ...user, ...patch });
  }
  return state;
};

/** 禁言只拦截站内私信，不影响订单纠纷留言与交易权利 */
export const assertCanSendMessage = async (userId: number): Promise<string | null> => {
  const state = await getRestrictionStateForUser(userId);
  if (!state?.mute.active) return null;
  return `您已被禁言至 ${formatRestrictionTime(state.mute.until)}${state.mute.reason ? `（原因：${state.mute.reason}）` : ''}，期间不能发送站内私信，如有疑问请提交反馈申诉`;
};

export const assertCanPublish = async (userId: number): Promise<string | null> => {
  const state = await getRestrictionStateForUser(userId);
  if (!state?.publish.active) return null;
  return `您已被限制发布至 ${formatRestrictionTime(state.publish.until)}${state.publish.reason ? `（原因：${state.publish.reason}）` : ''}，期间不能新建或编辑商品，如有疑问请提交反馈申诉`;
};

/** 登录前判断：封号到期即放行并清理旧字段 */
export const assertCanLogin = async (userId: number): Promise<string | null> => {
  const state = await getRestrictionStateForUser(userId);
  if (!state?.ban.active) return null;
  return `账号已被封禁至 ${formatRestrictionTime(state.ban.until)}${state.ban.reason ? `（原因：${state.ban.reason}）` : ''}，详情已发送至注册邮箱，如有疑问请提交申诉`;
};

/** 到期自动解封/解除禁言与发布限制，并合并发送一封邮件 */
export const sweepExpiredRestrictions = async (): Promise<{ users: number; items: number }> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, username, email, status, ban_until, ban_reason, mute_until, mute_reason,
            publish_ban_until, publish_ban_reason
       FROM users
      WHERE (status = 'banned' AND ban_until IS NOT NULL AND ban_until <= NOW())
         OR (mute_until IS NOT NULL AND mute_until <= NOW())
         OR (publish_ban_until IS NOT NULL AND publish_ban_until <= NOW())`
  );

  let affectedUsers = 0;
  let affectedItems = 0;

  for (const row of rows) {
    const user = row as unknown as User;
    const state = evaluateRestrictions(user);
    if (!state.expired.length) continue;
    const labels: string[] = [];
    if (state.expired.includes('ban')) labels.push('账号封禁');
    if (state.expired.includes('mute')) labels.push('禁言');
    if (state.expired.includes('publish')) labels.push('发布限制');

    await clearExpiredRestrictions(user);
    affectedUsers += 1;
    affectedItems += labels.length;

    const email = String(row.email || '').trim();
    if (email) {
      void sendAccountNotificationEmail({
        to: email,
        subject: '账号限制已到期自动解除',
        title: '您的账号限制已到期解除',
        severity: 'info',
        reasonTag: '系统自动解除',
        content: [
          `您好，${String(row.username || '同学')}：`,
          `以下限制已于到期时间自动解除：${labels.join('、')}。`,
          '现在可以正常登录和使用对应功能。如仍有疑问，可在登录页「联系管理员」或站内「意见反馈」提交申诉。',
        ].join('\n'),
        actionUrl: '/auth',
        actionLabel: '前往登录',
      }).catch((error) => console.error('[Restrictions] 到期邮件发送失败:', error));
    }
  }

  if (affectedUsers > 0) {
    console.log(`⏰ 已自动解除 ${affectedUsers} 个账号的 ${affectedItems} 项限制`);
  }
  return { users: affectedUsers, items: affectedItems };
};

let restrictionTimer: NodeJS.Timeout | null = null;

export const startUserRestrictionScheduler = (): void => {
  if (restrictionTimer) return;
  const run = () => {
    sweepExpiredRestrictions().catch((error) => console.error('[Restrictions] 巡检失败:', error));
  };
  setTimeout(run, 15 * 1000);
  restrictionTimer = setInterval(run, 5 * 60 * 1000);
  console.log('⏰ 用户限制到期巡检已启动（每 5 分钟）');
};
