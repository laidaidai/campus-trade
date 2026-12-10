import { RowDataPacket } from 'mysql2/promise';
import pool from '../config/database';
import { getSecuritySettings } from '../utils/antiAbuse';
import { sendDirectSystemMessage } from './systemNotificationService';
import { disconnectUserSocket } from '../config/socket';
import { hasActiveDisputeForUser } from '../models/disputeModel';

const formatDeadline = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * 检查单个用户是否未填写手机号：
 * - 管理员账号豁免自动注销，避免误锁管理后台；
 * - 未填手机号的普通正常账号：
 *   1. 若尚无截止日期，自动设定为「当前时间 + 宽限天数（默认 7 天）」；
 *   2. 若已超过截止时间，自动将账号状态置为 deactivated、下架在售商品并记录注销通知；
 *   3. 若仍在宽限期内且距上次提醒超过 24 小时（或从未提醒），自动发送系统消息提醒。
 */
export const ensurePhoneComplianceForUser = async (
  userId: number
): Promise<{
  status: 'ok' | 'reminded' | 'pending' | 'deactivated';
  phoneDeadline?: Date | null;
}> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, username, role, status, phone, phone_deadline, phone_reminded_at
       FROM users
      WHERE id = ?
      LIMIT 1`,
    [userId]
  );
  if (rows.length === 0) return { status: 'ok' };
  const user = rows[0];

  // 管理员/已封禁/已注销或已绑定手机号的账号不需要处理
  if (user.role !== 'user') return { status: 'ok' };
  if (user.status === 'deactivated') return { status: 'deactivated' };
  if (user.status !== 'active') return { status: 'ok' };
  if (user.phone && String(user.phone).trim().length > 0) {
    // 已有手机号但残留 deadline 时顺手清理
    if (user.phone_deadline) {
      await pool.query(
        'UPDATE users SET phone_deadline = NULL, phone_reminded_at = NULL WHERE id = ?',
        [userId]
      );
    }
    return { status: 'ok' };
  }

  const now = new Date();
  const cfg = await getSecuritySettings();
  const graceDays = cfg.phoneGraceDays || 7;

  let deadline: Date;
  if (!user.phone_deadline) {
    deadline = new Date(now.getTime() + graceDays * 24 * 60 * 60 * 1000);
    await pool.query('UPDATE users SET phone_deadline = ? WHERE id = ?', [deadline, userId]);
  } else {
    deadline = new Date(user.phone_deadline);
  }

  // 已超过截止时间 -> 自动注销账号
  if (now.getTime() >= deadline.getTime()) {
    // 存在未结案纠纷（含申诉期）的账号暂缓注销，防止销毁交易主体规避纠纷处理；
    // 结案后下一轮巡检会继续执行注销
    if (await hasActiveDisputeForUser(userId)) {
      return { status: 'pending', phoneDeadline: deadline };
    }
    const reason = `超过 ${graceDays} 天未绑定有效手机号，系统已自动注销当前账号`;
    await pool.query(
      `UPDATE users
          SET status = 'deactivated',
              deactivated_at = NOW(),
              deactivated_reason = ?
        WHERE id = ? AND status = 'active' AND (phone IS NULL OR TRIM(phone) = '')`,
      [reason, userId]
    );
    // 下架该账号在售闲置，避免死号商品残留；标记来源，管理员恢复账号时据此原样复原
    await pool.query(
      `UPDATE products
          SET status = 'removed', removed_by_deactivation = 1
        WHERE seller_id = ? AND status = 'available'`,
      [userId]
    );
    await sendDirectSystemMessage({
      userId,
      category: 'phone_reminder',
      severity: 'danger',
      title: '账号因逾期未绑定手机号已自动注销',
      content: [
        `您好，${user.username}：`,
        `您的账号在 ${formatDeadline(deadline)} 截止前仍未补充绑定有效手机号，系统已按平台安全规范自动注销当前账号，目前暂无法登录系统，名下在售商品已同步下架。`,
        '如需恢复账号使用，请联系校园管理员协助解封恢复，并在恢复后及时前往个人中心绑定真实手机号。',
      ].join('\n'),
      relatedType: 'user',
      relatedId: userId,
      senderName: '校园交易安全中心',
      forceEmail: true,
      emailReasonTag: '账号已自动注销无法登录 · 邮件直达通知',
      emailActionUrl: null,
      emailActionLabel: null,
    });
    disconnectUserSocket(userId, reason);
    return { status: 'deactivated', phoneDeadline: deadline };
  }

  // 仍在宽限期内：若从未提醒，或距离上次提醒 >= 24 小时，则发送一条系统消息
  const lastReminded = user.phone_reminded_at ? new Date(user.phone_reminded_at) : null;
  const shouldRemind =
    !lastReminded || now.getTime() - lastReminded.getTime() >= 24 * 60 * 60 * 1000;

  if (shouldRemind) {
    const remainingMs = Math.max(0, deadline.getTime() - now.getTime());
    const remainingHours = Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)));
    const remainingText =
      remainingHours >= 24
        ? `约 ${Math.ceil(remainingHours / 24)} 天（${remainingHours} 小时）`
        : `${remainingHours} 小时`;
    const isFinal24h = remainingHours <= 24;

    await sendDirectSystemMessage({
      userId,
      category: 'phone_reminder',
      severity: isFinal24h ? 'danger' : 'warning',
      title: isFinal24h
        ? '紧急提醒：账号将在 24 小时内因未绑定手机号自动注销'
        : '请尽快前往个人中心绑定手机号',
      content: [
        `您好，${user.username}：检测到您的账号尚未绑定手机号，请留意以下平台规范：`,
        `1. 账号绑定提醒：请于 ${formatDeadline(deadline)} 前（剩余${remainingText}）前往「个人中心 → 个人资料」绑定真实 11 位中国大陆手机号；`,
        `2. 逾期自动注销：逾期未绑定，系统将自动注销当前账号并下架在售闲置；`,
        `3. 一人一号校验：系统将校验实号段真实性，每个手机号仅限绑定一个账号。`,
      ].join('\n'),
      actionUrl: '/profile?menu=profile',
      actionLabel: '立即去绑定手机号',
      relatedType: 'user',
      relatedId: userId,
      senderName: '校园交易安全中心',
      // 注销前最后 24 小时通过邮件紧急预警，避免长期未登录用户无感知被注销
      forceEmail: isFinal24h,
      emailReasonTag: isFinal24h ? '账号注销最后 24 小时紧急预警' : undefined,
      emailActionUrl: '/profile?menu=profile',
      emailActionLabel: '立即登录并绑定手机号',
    });

    await pool.query('UPDATE users SET phone_reminded_at = NOW() WHERE id = ?', [userId]);
    return { status: 'reminded', phoneDeadline: deadline };
  }

  return { status: 'pending', phoneDeadline: deadline };
};

/**
 * 全量扫描未绑定手机号的普通活跃账号：
 * - 首次发现自动写入 7 天倒计时并下发系统提醒；
 * - 已过期自动注销并下架在售商品；
 * - 返回统计结果（供定时任务日志 & 管理后台手动巡检接口复用）。
 */
export const runPhoneComplianceSweep = async (): Promise<{
  scanned: number;
  reminded: number;
  deactivated: number;
  pending: number;
}> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id
       FROM users
      WHERE role = 'user'
        AND status = 'active'
        AND (phone IS NULL OR TRIM(phone) = '')`
  );

  let reminded = 0;
  let deactivated = 0;
  let pending = 0;

  for (const r of rows) {
    try {
      const outcome = await ensurePhoneComplianceForUser(Number(r.id));
      if (outcome.status === 'reminded') reminded += 1;
      else if (outcome.status === 'deactivated') deactivated += 1;
      else if (outcome.status === 'pending') pending += 1;
    } catch (err) {
      console.error(`[PhoneCompliance] 处理用户 #${r.id} 失败:`, err);
    }
  }

  return {
    scanned: rows.length,
    reminded,
    deactivated,
    pending,
  };
};

let complianceTimer: NodeJS.Timeout | null = null;

/** 启动未填手机号定时巡检任务（启动后 5 秒先巡检一次，随后每小时执行一次） */
export const startPhoneComplianceScheduler = (): void => {
  if (complianceTimer) return;

  setTimeout(() => {
    void runPhoneComplianceSweep()
      .then((res) => {
        if (res.scanned > 0) {
          console.log(
            `📱 [PhoneCompliance] 启动巡检完成：待绑定 ${res.scanned} 人，本次提醒 ${res.reminded} 人，自动注销 ${res.deactivated} 人`
          );
        }
      })
      .catch((err) => console.error('[PhoneCompliance] 启动巡检失败:', err));
  }, 5000);

  complianceTimer = setInterval(() => {
    void runPhoneComplianceSweep()
      .then((res) => {
        if (res.reminded > 0 || res.deactivated > 0) {
          console.log(
            `📱 [PhoneCompliance] 定时巡检：提醒 ${res.reminded} 人，自动注销 ${res.deactivated} 人`
          );
        }
      })
      .catch((err) => console.error('[PhoneCompliance] 定时巡检失败:', err));
  }, 60 * 60 * 1000);
};
