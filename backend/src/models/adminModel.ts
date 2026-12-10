import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import pool from '../config/database';

/* 管理后台数据查询：全部只读或受控写入，均假设调用方已通过 requireAdmin */

const LIMIT_MAX = 100;

export const normalizePage = (page?: unknown, pageSize?: unknown) => {
  const p = Math.max(1, Number(page) || 1);
  const ps = Math.min(LIMIT_MAX, Math.max(1, Number(pageSize) || 20));
  return { page: p, pageSize: ps, offset: (p - 1) * ps };
};

/* ---------- 仪表盘 ---------- */

export interface TrendPoint {
  date: string; // YYYY-MM-DD
  label: string; // MM-DD
  users: number;
  products: number;
  orders: number;
  gmv: number;
  messages: number;
}

export interface AdminStats {
  users: { total: number; today: number; banned: number; admins: number };
  products: { total: number; available: number; reserved: number; sold: number; removed: number; today: number };
  orders: Record<string, number> & { total: number };
  gmv: number;
  reviews: number;
  favorites: number;
  views: number;
  conversations: number;
  messages: number;
  files: number;
  disputes: { open: number; processing: number; total: number; today: number };
  avgRating: number;
  trends: TrendPoint[];
  categories: { category: string; count: number }[];
  fileTypes: { type: string; count: number }[];
}

export const getStats = async (): Promise<AdminStats> => {
  // 全部用子查询取数：不做跨表聚合——同一查询里裸 status 会解析成主表列，
  // 曾因此把商品计数算到订单状态上，得出全 0
  const [rows] = await pool.query<RowDataPacket[]>(`
    SELECT
      (SELECT COUNT(*) FROM users) AS user_total,
      (SELECT COUNT(*) FROM users WHERE DATE(created_at) = CURDATE()) AS user_today,
      (SELECT COUNT(*) FROM users WHERE status = 'banned') AS user_banned,
      (SELECT COUNT(*) FROM users WHERE role IN ('admin','super_admin')) AS user_admins,
      (SELECT COUNT(*) FROM products) AS product_total,
      (SELECT COUNT(*) FROM products WHERE status='available') AS product_available,
      (SELECT COUNT(*) FROM products WHERE status='reserved') AS product_reserved,
      (SELECT COUNT(*) FROM products WHERE status='sold') AS product_sold,
      (SELECT COUNT(*) FROM products WHERE status='removed') AS product_removed,
      (SELECT COUNT(*) FROM products WHERE DATE(created_at) = CURDATE()) AS product_today,
      (SELECT COUNT(*) FROM orders) AS order_total,
      (SELECT COUNT(*) FROM orders WHERE status='pending') AS order_pending,
      (SELECT COUNT(*) FROM orders WHERE status='confirmed') AS order_confirmed,
      (SELECT COUNT(*) FROM orders WHERE status='paid') AS order_paid,
      (SELECT COUNT(*) FROM orders WHERE status='shipped') AS order_shipped,
      (SELECT COUNT(*) FROM orders WHERE status='completed') AS order_completed,
      (SELECT COUNT(*) FROM orders WHERE status='cancelled') AS order_cancelled,
      COALESCE((SELECT SUM(price) FROM orders WHERE status='completed'), 0) AS gmv,
      (SELECT COUNT(*) FROM reviews) AS review_count,
      (SELECT COUNT(*) FROM favorites) AS favorite_count,
      (SELECT COALESCE(SUM(view_count), 0) FROM products) AS view_total,
      (SELECT COUNT(*) FROM conversations) AS conversation_count,
      (SELECT COUNT(*) FROM messages) AS message_count,
      (SELECT COUNT(*) FROM uploaded_files) AS file_count,
      (SELECT COUNT(*) FROM order_disputes WHERE status='open') AS dispute_open,
      (SELECT COUNT(*) FROM order_disputes WHERE status='processing') AS dispute_processing,
      (SELECT COUNT(*) FROM order_disputes) AS dispute_total,
      (SELECT COUNT(*) FROM order_disputes WHERE DATE(created_at) = CURDATE()) AS dispute_today,
      (SELECT COALESCE(AVG(rating), 0) FROM reviews) AS avg_rating
    FROM (SELECT 1) AS one
    LIMIT 1
  `);
  const r = rows[0] || {};

  /* 近 14 天趋势：按天聚合后由 JS 对齐补零（比递归 CTE 对 MySQL 版本更宽容） */
  const TREND_DAYS = 14;
  const dayKeys: string[] = [];
  const now = new Date();
  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    dayKeys.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    );
  }
  const toMap = (list: RowDataPacket[]) =>
    new Map(list.map((row) => [String(row.d), Number(row.c || 0)]));

  const [userDayRows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS c
     FROM users WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ${TREND_DAYS - 1} DAY)
     GROUP BY d`
  );
  const [productDayRows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS c
     FROM products WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ${TREND_DAYS - 1} DAY)
     GROUP BY d`
  );
  const [orderDayRows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS c,
       COALESCE(SUM(CASE WHEN status = 'completed' THEN price ELSE 0 END), 0) AS gmv
     FROM orders WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ${TREND_DAYS - 1} DAY)
     GROUP BY d`
  );
  const [messageDayRows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS c
     FROM messages WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ${TREND_DAYS - 1} DAY)
     GROUP BY d`
  );
  const userDayMap = toMap(userDayRows);
  const productDayMap = toMap(productDayRows);
  const messageDayMap = toMap(messageDayRows);
  const orderDayMap = new Map(
    orderDayRows.map((row) => [
      String(row.d),
      { orders: Number(row.c || 0), gmv: Number(row.gmv || 0) }
    ])
  );

  const trends: TrendPoint[] = dayKeys.map((date) => {
    const o = orderDayMap.get(date) || { orders: 0, gmv: 0 };
    return {
      date,
      label: date.slice(5).replace('-', '/'),
      users: userDayMap.get(date) || 0,
      products: productDayMap.get(date) || 0,
      orders: o.orders,
      gmv: o.gmv,
      messages: messageDayMap.get(date) || 0
    };
  });

  /* 类目分布：只统计在售（与「在售类目 Top 8」口径一致），取前 8 */
  const [categoryRows] = await pool.query<RowDataPacket[]>(
    `SELECT COALESCE(NULLIF(category, ''), '未分类') AS category, COUNT(*) AS count
     FROM products WHERE status = 'available'
     GROUP BY category ORDER BY count DESC LIMIT 8`
  );
  const categories = categoryRows.map((row) => ({
    category: String(row.category),
    count: Number(row.count || 0)
  }));

  /* 上传文件类型分布 */
  const [fileTypeRows] = await pool.query<RowDataPacket[]>(
    `SELECT COALESCE(NULLIF(upload_type, ''), 'other') AS type, COUNT(*) AS count
     FROM uploaded_files
     GROUP BY type ORDER BY count DESC`
  );
  const fileTypes = fileTypeRows.map((row) => ({
    type: String(row.type),
    count: Number(row.count || 0)
  }));

  return {
    users: {
      total: Number(r.user_total || 0),
      today: Number(r.user_today || 0),
      banned: Number(r.user_banned || 0),
      admins: Number(r.user_admins || 0)
    },
    products: {
      total: Number(r.product_total || 0),
      available: Number(r.product_available || 0),
      reserved: Number(r.product_reserved || 0),
      sold: Number(r.product_sold || 0),
      removed: Number(r.product_removed || 0),
      today: Number(r.product_today || 0)
    },
    orders: {
      total: Number(r.order_total || 0),
      pending: Number(r.order_pending || 0),
      confirmed: Number(r.order_confirmed || 0),
      paid: Number(r.order_paid || 0),
      shipped: Number(r.order_shipped || 0),
      completed: Number(r.order_completed || 0),
      cancelled: Number(r.order_cancelled || 0)
    },
    gmv: Number(r.gmv || 0),
    reviews: Number(r.review_count || 0),
    favorites: Number(r.favorite_count || 0),
    views: Number(r.view_total || 0),
    conversations: Number(r.conversation_count || 0),
    messages: Number(r.message_count || 0),
    files: Number(r.file_count || 0),
    disputes: {
      open: Number(r.dispute_open || 0),
      processing: Number(r.dispute_processing || 0),
      total: Number(r.dispute_total || 0),
      today: Number(r.dispute_today || 0)
    },
    avgRating: Math.round(Number(r.avg_rating || 0) * 10) / 10,
    trends,
    categories,
    fileTypes
  };
};

/* ---------- 用户管理 ---------- */

export const listUsers = async (
  search: string,
  page: number,
  pageSize: number,
  offset: number,
  phoneFilter = 'all'
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (search) {
    where.push('(u.username LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR u.register_ip LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (phoneFilter === 'unbound') {
    where.push("(u.phone IS NULL OR TRIM(u.phone) = '') AND u.role = 'user' AND u.status = 'active'");
  } else if (phoneFilter === 'bound') {
    where.push("u.phone IS NOT NULL AND TRIM(u.phone) != ''");
  } else if (phoneFilter === 'deactivated') {
    where.push("u.status = 'deactivated'");
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query<RowDataPacket[]>(
    `
    SELECT u.id, u.username, u.email, u.phone, u.avatar, u.role, u.status,
           u.phone_deadline, u.deactivated_at, u.deactivated_reason,
           u.ban_until, u.ban_reason, u.mute_until, u.mute_reason,
           u.publish_ban_until, u.publish_ban_reason,
           u.register_ip, u.device_fingerprint, u.must_change_password, u.created_at,
      (SELECT COUNT(*) FROM products p WHERE p.seller_id = u.id AND p.status != 'removed') AS product_count,
      (SELECT COUNT(*) FROM orders o WHERE o.buyer_id = u.id OR o.seller_id = u.id) AS order_count,
      (SELECT COUNT(*) FROM users u2 WHERE u.register_ip IS NOT NULL AND u2.register_ip = u.register_ip AND u2.status != 'deactivated') AS same_ip_count,
      (SELECT COUNT(*) FROM users u3 WHERE u.device_fingerprint IS NOT NULL AND u3.device_fingerprint = u.device_fingerprint AND u3.status != 'deactivated') AS same_device_count
    FROM users u
    ${whereSql}
    ORDER BY u.created_at DESC
    LIMIT ? OFFSET ?
    `,
    [...params, pageSize, offset]
  );

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM users u ${whereSql}`,
    params
  );
  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

export const findUserBrief = async (userId: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, username, email, phone, avatar, role, status, phone_deadline,
            ban_until, ban_reason, mute_until, mute_reason,
            publish_ban_until, publish_ban_reason
       FROM users WHERE id = ? LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
};

/** 后台创建用户：字段白名单由控制器保证，密码已 bcrypt 哈希 */
export const createUser = async (data: {
  username: string;
  email: string;
  passwordHash: string;
  phone: string | null;
  role: 'user' | 'admin' | 'super_admin' | 'moderator';
  status: 'active' | 'banned' | 'deactivated';
}) => {
  const [result] = await pool.query(
    `INSERT INTO users (username, email, normalized_email, password, phone, role, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.username,
      data.email,
      data.email.toLowerCase(),
      data.passwordHash,
      data.phone,
      data.role,
      data.status,
    ]
  );
  return Number((result as { insertId: number }).insertId);
};

/** 后台编辑用户：仅更新白名单字段，密码可选 */
export const updateUserProfile = async (
  userId: number,
  fields: {
    username?: string;
    email?: string;
    phone?: string | null;
    role?: 'user' | 'admin' | 'super_admin' | 'moderator';
    passwordHash?: string;
  }
) => {
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (fields.username !== undefined) { sets.push('username = ?'); params.push(fields.username); }
  if (fields.email !== undefined) {
    sets.push('email = ?', 'normalized_email = ?');
    params.push(fields.email, fields.email.toLowerCase());
  }
  if (fields.phone !== undefined) {
    sets.push('phone = ?');
    params.push(fields.phone);
    // 补上手机号即满足安全要求，清掉未绑定倒计时，避免后台仍显示「未绑手机（剩 N 天）」
    if (fields.phone) { sets.push('phone_deadline = NULL', 'phone_reminded_at = NULL'); }
  }
  if (fields.role !== undefined) { sets.push('role = ?'); params.push(fields.role); }
  if (fields.passwordHash !== undefined) {
    sets.push('password = ?', 'must_change_password = 1');
    params.push(fields.passwordHash);
  }
  if (!sets.length) return;
  params.push(userId);
  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, params);
};

/** 检查邮箱/用户名是否已被其他用户占用 */
export const findUserConflict = async (email: string, username: string, excludeId?: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM users WHERE (email = ? OR username = ?) ${excludeId ? 'AND id != ?' : ''} LIMIT 1`,
    excludeId ? [email, username, excludeId] : [email, username]
  );
  return rows[0] || null;
};

/** 后台删除用户：关联表全部 CASCADE，仅 feedback_tickets 置 NULL */
export const deleteUser = async (userId: number) => {
  await pool.query('DELETE FROM users WHERE id = ?', [userId]);
};

/** 设置/延长封禁：until 为 null 表示永久 */
export const setUserBan = async (userId: number, until: string | null, reason: string | null) => {
  await pool.query(
    `UPDATE users SET status = 'banned', ban_until = ?, ban_reason = ?, deactivated_at = NULL, deactivated_reason = NULL
      WHERE id = ?`,
    [until, reason, userId]
  );
};

/** 设置禁言：只影响站内私信 */
export const setUserMute = async (userId: number, until: string | null, reason: string | null) => {
  await pool.query('UPDATE users SET mute_until = ?, mute_reason = ? WHERE id = ?', [until, reason, userId]);
};

/** 设置禁止发布：影响新建/编辑商品 */
export const setUserPublishBan = async (userId: number, until: string | null, reason: string | null) => {
  await pool.query(
    'UPDATE users SET publish_ban_until = ?, publish_ban_reason = ? WHERE id = ?',
    [until, reason, userId]
  );
};

export const clearUserRestriction = async (userId: number, type: 'mute' | 'publish') => {
  if (type === 'mute') {
    await pool.query('UPDATE users SET mute_until = NULL, mute_reason = NULL WHERE id = ?', [userId]);
  } else {
    await pool.query('UPDATE users SET publish_ban_until = NULL, publish_ban_reason = NULL WHERE id = ?', [userId]);
  }
};

export const updateUserStatus = async (
  userId: number,
  status: 'active' | 'banned' | 'deactivated',
  reason?: string | null
): Promise<{ restoredProducts: number }> => {
  if (status === 'deactivated') {
    await pool.query(
      'UPDATE users SET status = ?, deactivated_at = NOW(), deactivated_reason = ? WHERE id = ?',
      [status, reason || '管理员手动注销账号', userId]
    );
    // 与手机号巡检自动注销保持一致：名下在售闲置同步下架，避免死号商品残留。
    // 打上 removed_by_deactivation 标记，恢复账号时只复原这一批，不动管理员手动下架的
    await pool.query(
      `UPDATE products
          SET status = 'removed', removed_by_deactivation = 1
        WHERE seller_id = ? AND status = 'available'`,
      [userId]
    );
    return { restoredProducts: 0 };
  }
  if (status === 'active') {
    // 恢复账号时如果仍未绑定手机号，重新给予 7 天宽限期；同时清空封禁到期时间
    await pool.query(
      `UPDATE users
          SET status = 'active',
              ban_until = NULL,
              ban_reason = NULL,
              deactivated_at = NULL,
              deactivated_reason = NULL,
              phone_deadline = CASE
                WHEN role = 'user' AND (phone IS NULL OR TRIM(phone) = '')
                THEN DATE_ADD(NOW(), INTERVAL 7 DAY)
                ELSE NULL
              END,
              phone_reminded_at = NULL
        WHERE id = ?`,
      [userId]
    );
    // 连带恢复：注销时被一起下架的在售商品原样上架，账号信息不需要用户逐件重发
    const [restored] = await pool.query<ResultSetHeader>(
      `UPDATE products
          SET status = 'available', removed_by_deactivation = 0
        WHERE seller_id = ? AND status = 'removed' AND removed_by_deactivation = 1`,
      [userId]
    );
    return { restoredProducts: Number(restored.affectedRows || 0) };
  }
  await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, userId]);
  return { restoredProducts: 0 };
};

export const resetUserAvatarToPreset = async (userId: number): Promise<string> => {
  const preset = `/uploads/avatars/preset-${(userId % 8) + 1}.jpg`;
  await pool.query('UPDATE users SET avatar = ? WHERE id = ?', [preset, userId]);
  return preset;
};

export const getPhoneRiskSummary = async () => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role = 'user' AND status = 'active' AND (phone IS NULL OR TRIM(phone) = '')) AS unbound_active,
       (SELECT COUNT(*) FROM users WHERE role = 'user' AND status = 'active' AND (phone IS NULL OR TRIM(phone) = '') AND phone_deadline IS NOT NULL AND phone_deadline <= DATE_ADD(NOW(), INTERVAL 24 HOUR)) AS expiring_24h,
       (SELECT COUNT(*) FROM users WHERE status = 'deactivated') AS deactivated_total
     FROM (SELECT 1) AS one`
  );
  const r = rows[0] || {};
  return {
    unboundActive: Number(r.unbound_active || 0),
    expiring24h: Number(r.expiring_24h || 0),
    deactivatedTotal: Number(r.deactivated_total || 0),
  };
};

export const updateUserRole = async (userId: number, role: 'user' | 'admin') => {
  await pool.query("UPDATE users SET role = ? WHERE id = ?", [role, userId]);
};

/* ---------- 商品管理 ---------- */

export const listProducts = async (
  search: string,
  status: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (search) {
    where.push('p.title LIKE ?');
    params.push(`%${search}%`);
  }
  // all / 空串 = 全部状态（含已下架），后台需要能看到 removed
  if (status && status !== 'all' && status !== '') {
    where.push('p.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query<RowDataPacket[]>(
    `
    SELECT p.id, p.title, p.price, p.\`condition\`, p.category, p.images, p.status,
           p.admin_hidden, p.admin_hidden_reason,
           p.view_count, p.created_at,
           u.id AS seller_id, u.username AS seller_name
    FROM products p
    LEFT JOIN users u ON p.seller_id = u.id
    ${whereSql}
    ORDER BY p.created_at DESC
    LIMIT ? OFFSET ?
    `,
    [...params, pageSize, offset]
  );

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM products p ${whereSql}`,
    params
  );
  return {
    items: rows.map((r: RowDataPacket) => ({
      ...r,
      images: typeof r.images === 'string' ? JSON.parse(r.images) : r.images
    })),
    total: Number(countRows[0]?.total || 0)
  };
};

export const setProductStatus = async (productId: number, status: 'available' | 'removed') => {
  const [result] = await pool.query(
    // 仅允许在 available ↔ removed 之间切换，不碰 sold / reserved 等交易态；
    // 管理员手动处置优先于「注销连带下架」，顺手清掉来源标记，避免恢复账号时又被自动改一次
    "UPDATE products SET status = ?, removed_by_deactivation = 0 WHERE id = ? AND status IN ('available','removed')",
    [status, productId]
  );
  return (result as any).affectedRows > 0;
};

export const setProductHidden = async (
  productId: number,
  hidden: boolean,
  reason: string | null
): Promise<{ ok: boolean; status?: string; title?: string; seller_id?: number }> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT status, title, seller_id FROM products WHERE id = ? LIMIT 1',
    [productId]
  );
  if (!rows[0]) return { ok: false };
  await pool.query(
    'UPDATE products SET admin_hidden = ?, admin_hidden_reason = ? WHERE id = ?',
    [hidden ? 1 : 0, hidden ? reason : null, productId]
  );
  return {
    ok: true,
    status: String(rows[0].status),
    title: String(rows[0].title),
    seller_id: Number(rows[0].seller_id),
  };
};

/* ---------- 订单管理 ---------- */

export const listOrders = async (status: string, page: number, pageSize: number, offset: number) => {
  const where: string[] = [];
  const params: any[] = [];
  if (status && status !== 'all' && status !== '') {
    where.push('o.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [rows] = await pool.query<RowDataPacket[]>(
    `
    SELECT o.id, o.price, o.delivery_mode, o.status, o.created_at,
           p.id AS product_id, p.title AS product_title,
           b.id AS buyer_id, b.username AS buyer_name,
           s.id AS seller_id, s.username AS seller_name
    FROM orders o
    LEFT JOIN products p ON o.product_id = p.id
    LEFT JOIN users b ON o.buyer_id = b.id
    LEFT JOIN users s ON o.seller_id = s.id
    ${whereSql}
    ORDER BY o.created_at DESC
    LIMIT ? OFFSET ?
    `,
    [...params, pageSize, offset]
  );

  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM orders o ${whereSql}`,
    params
  );
  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

/* ---------- 操作日志 ---------- */

export const logAdminAction = async (
  adminId: number,
  adminName: string,
  action: string,
  targetType: string,
  targetId: number | null,
  detail: string | null,
  prevState?: Record<string, unknown> | null
): Promise<void> => {
  try {
    await pool.query(
      'INSERT INTO admin_logs (admin_id, admin_name, action, target_type, target_id, detail, prev_state) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        adminId,
        adminName,
        action,
        targetType,
        targetId,
        detail,
        prevState ? JSON.stringify(prevState) : null
      ]
    );
  } catch (e) {
    // 日志失败不阻断业务，但打印暴露问题
    console.error('[Admin] 写操作日志失败:', e);
  }
};

export interface RevertDescription {
  can_revert: boolean;
  revert_hint: string;
  /** 不可撤销的具体原因，前端直接展示，避免只显示「不可撤销」四个字 */
  revert_reason?: string;
}

export const describeRevert = (row: RowDataPacket): RevertDescription => {
  if (row.reverted_at) {
    return { can_revert: false, revert_hint: '该操作已撤销', revert_reason: '该日志已经执行过撤销，不能重复撤销' };
  }
  const action = String(row.action || '');
  const hasId = Number.isInteger(Number(row.target_id)) && Number(row.target_id) > 0;
  let prev: Record<string, unknown> | null = null;
  if (row.prev_state) {
    try { prev = JSON.parse(String(row.prev_state)); } catch { prev = null; }
  }
  const irreversible = (reason: string, hint = '不可撤销'): RevertDescription => ({
    can_revert: false,
    revert_hint: hint,
    revert_reason: reason,
  });

  switch (action) {
    case 'ban_user':
    case 'mute_user':
    case 'ban_publish':
    case 'unmute_user':
    case 'unban_publish':
      return hasId
        ? { can_revert: true, revert_hint: '恢复处理前的账号限制状态' }
        : irreversible('缺少目标用户，无法定位撤销对象', '缺少目标用户');
    case 'unban_user':
      return hasId
        ? { can_revert: true, revert_hint: '恢复封禁（按操作前快照恢复到期时间）' }
        : irreversible('缺少目标用户，无法定位撤销对象', '缺少目标用户');
    case 'set_role':
      return hasId && (prev?.role === 'user' || prev?.role === 'admin' || /设为 (admin|user)$/.test(String(row.detail || '')))
        ? { can_revert: true, revert_hint: '恢复修改前的角色' }
        : irreversible('历史日志缺少角色快照，无法确定恢复目标', '缺少角色快照');
    case 'remove_product':
      return hasId ? { can_revert: true, revert_hint: '恢复商品上架' } : irreversible('缺少目标商品', '缺少目标商品');
    case 'restore_product':
      return hasId ? { can_revert: true, revert_hint: '重新下架商品' } : irreversible('缺少目标商品', '缺少目标商品');
    case 'create_category':
      return hasId ? { can_revert: true, revert_hint: '删除新建的类目（无关联商品时）' } : irreversible('历史记录缺少类目 ID', '缺少类目 ID');
    case 'update_category':
      return hasId && prev?.name
        ? { can_revert: true, revert_hint: `还原类目为「${prev.name}」` }
        : irreversible('历史记录缺少修改前快照，无法还原类目信息', '缺少修改前快照');
    case 'delete_category':
      return prev?.name
        ? { can_revert: true, revert_hint: `重建类目「${prev.name}」` }
        : irreversible('历史记录缺少类目快照，无法重建', '缺少类目快照');
    case 'update_order_note':
      return hasId && prev
        ? { can_revert: true, revert_hint: '还原修改前的纠纷标记与备注' }
        : irreversible('缺少订单标注快照', '缺少标注快照');
    case 'publish_announcement':
      return hasId
        ? { can_revert: true, revert_hint: '撤回该公告（原已读状态不恢复）' }
        : irreversible('缺少公告 ID', '缺少公告 ID');
    case 'delete_notification':
      return prev && (prev.title || prev.content)
        ? { can_revert: true, revert_hint: '按删除前快照重新发布（原已读状态不恢复）' }
        : irreversible('删除时未保存公告快照，内容已无法恢复，只能重新编辑发布', '缺少公告快照');
    case 'delete_review':
      return irreversible('评价内容已从数据库物理删除，为保持违规处理结果不提供回滚；如属误删，需要重新收集内容后手动处理');
    case 'delete_file':
      return irreversible('磁盘文件已物理删除，无法恢复；如需重新使用请让用户重新上传');
    case 'reset_password':
      return irreversible('密码已重置并已发送至用户邮箱，旧密码不可恢复；如属误操作，请再次重置为新密码');
    case 'warn_review':
    case 'notify_user':
    case 'send_system_message':
      return irreversible('站内信/邮件已送达用户，无法召回；如需更正请发送新的说明通知');
    case 'update_dispute':
      return irreversible('纠纷处理结果已生效并通知双方，回滚会破坏处理流程；如处理有误请通过纠纷流程重新裁决');
    case 'sweep_phone_compliance':
      return irreversible('批量巡检已执行注销/提醒，涉及多个账号，无法整体回滚；请逐个账号人工恢复');
    case 'update_ai_settings':
      return irreversible('AI 配置已热生效，自动回滚可能把全站配置改回错误状态；请人工核对后重新保存');
    case 'update_security_settings':
      return irreversible('安全策略影响全站注册与账号生命周期，需人工复核后调整，不提供一键回滚');
    case 'update_feature_flags':
      return irreversible('平台功能开关影响全站，需人工复核后调整，不提供一键回滚');
    case 'reply_feedback':
    case 'close_feedback':
      return irreversible('反馈回复/关闭已通知用户，无法撤回；如需补充请继续回复该工单');
    default:
      return irreversible('该操作没有对应的逆操作，或暂未纳入可撤销范围');
  }
};

export const listLogs = async (
  admin: string,
  action: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (admin) {
    where.push('admin_name LIKE ?');
    params.push(`%${admin}%`);
  }
  if (action && action !== 'all') {
    where.push('action = ?');
    params.push(action);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM admin_logs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM admin_logs ${whereSql}`,
    params
  );
  const items = rows.map((r) => ({ ...r, ...describeRevert(r), revert_required_role: 'super_admin' }));
  return { items, total: Number(countRows[0]?.total || 0) };
};

export const findLogById = async (id: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM admin_logs WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
};

export const markLogReverted = async (id: number, adminName: string) => {
  await pool.query(
    'UPDATE admin_logs SET reverted_at = NOW(), reverted_by_name = ? WHERE id = ?',
    [adminName, id]
  );
};

/** 同对象最近操作，帮助管理员判断撤销上下文 */
export const listLogsByTarget = async (
  targetType: string,
  targetId: number,
  excludeId: number,
  limit = 5
) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, admin_name, action, detail, created_at, reverted_at
       FROM admin_logs
      WHERE target_type = ? AND target_id = ? AND id != ?
      ORDER BY created_at DESC, id DESC
      LIMIT ?`,
    [targetType, targetId, excludeId, limit]
  );
  return rows;
};

/* ---------- 用户详情 ---------- */

export const getUserDetail = async (userId: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.username, u.email, u.avatar, u.phone, u.role, u.status,
            u.phone_deadline, u.phone_reminded_at, u.deactivated_at, u.deactivated_reason,
            u.ban_until, u.ban_reason, u.mute_until, u.mute_reason,
            u.publish_ban_until, u.publish_ban_reason,
            u.register_ip, u.device_fingerprint, u.must_change_password, u.created_at, u.updated_at,
            (SELECT COUNT(*) FROM users u2 WHERE u.register_ip IS NOT NULL AND u2.register_ip = u.register_ip AND u2.status != 'deactivated') AS same_ip_count,
            (SELECT COUNT(*) FROM users u3 WHERE u.device_fingerprint IS NOT NULL AND u3.device_fingerprint = u.device_fingerprint AND u3.status != 'deactivated') AS same_device_count
     FROM users u WHERE u.id = ? LIMIT 1`,
    [userId]
  );
  if (!rows[0]) return null;
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT
       (SELECT COUNT(*) FROM products WHERE seller_id = ? AND status != 'removed') AS product_count,
       (SELECT COUNT(*) FROM orders WHERE seller_id = ?) AS sell_count,
       (SELECT COUNT(*) FROM orders WHERE buyer_id = ?) AS buy_count,
       (SELECT COUNT(*) FROM reviews WHERE reviewee_id = ?) AS review_count,
       (SELECT COALESCE(AVG(rating), 0) FROM reviews WHERE reviewee_id = ?) AS avg_rating,
       (SELECT COUNT(*) FROM favorites WHERE user_id = ?) AS favorite_count
     FROM (SELECT 1) AS one`,
    [userId, userId, userId, userId, userId, userId]
  );
  const [recentProducts] = await pool.query<RowDataPacket[]>(
    `SELECT id, title, price, status, created_at FROM products
     WHERE seller_id = ? ORDER BY created_at DESC LIMIT 5`,
    [userId]
  );
  const [recentOrders] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.price, o.status, o.created_at, p.title AS product_title
     FROM orders o LEFT JOIN products p ON o.product_id = p.id
     WHERE o.buyer_id = ? OR o.seller_id = ? ORDER BY o.created_at DESC LIMIT 5`,
    [userId, userId]
  );
  const [recentReviews] = await pool.query<RowDataPacket[]>(
    `SELECT r.id, r.rating, r.content, r.created_at, ru.username AS reviewer_name, p.title AS product_title
     FROM reviews r
     LEFT JOIN users ru ON r.reviewer_id = ru.id
     LEFT JOIN orders o ON r.order_id = o.id
     LEFT JOIN products p ON o.product_id = p.id
     WHERE r.reviewee_id = ? ORDER BY r.created_at DESC LIMIT 5`,
    [userId]
  );
  return {
    user: rows[0],
    stats: {
      productCount: Number(countRows[0]?.product_count || 0),
      sellCount: Number(countRows[0]?.sell_count || 0),
      buyCount: Number(countRows[0]?.buy_count || 0),
      reviewCount: Number(countRows[0]?.review_count || 0),
      avgRating: Math.round(Number(countRows[0]?.avg_rating || 0) * 10) / 10,
      favoriteCount: Number(countRows[0]?.favorite_count || 0)
    },
    recentProducts,
    recentOrders,
    recentReviews
  };
};

/* ---------- 商品增强 ---------- */

export const listProductsAdmin = async (
  search: string,
  status: string,
  category: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (search) {
    where.push('p.title LIKE ?');
    params.push(`%${search}%`);
  }
  // hidden 是可见性筛选，与交易态并列成独立选项，便于清理违规隐藏
  if (status === 'hidden') {
    where.push('p.admin_hidden = 1');
  } else if (status && status !== 'all' && status !== '') {
    where.push('p.status = ?');
    params.push(status);
  }
  if (category && category !== 'all' && category !== '') {
    where.push('p.category = ?');
    params.push(category);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id, p.title, p.price, p.\`condition\`, p.category, p.images, p.status,
            p.admin_hidden, p.admin_hidden_reason,
            p.view_count, p.created_at,
            u.id AS seller_id, u.username AS seller_name
     FROM products p
     LEFT JOIN users u ON p.seller_id = u.id
     ${whereSql}
     ORDER BY p.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM products p ${whereSql}`,
    params
  );
  return {
    items: rows.map((r: RowDataPacket) => ({
      ...r,
      images: typeof r.images === 'string' ? JSON.parse(r.images) : r.images
    })),
    total: Number(countRows[0]?.total || 0)
  };
};

export const getProductDetail = async (productId: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.*, u.username AS seller_name, u.avatar AS seller_avatar, u.status AS seller_status,
            (SELECT COUNT(*) FROM favorites f WHERE f.product_id = p.id) AS favorite_count
     FROM products p LEFT JOIN users u ON p.seller_id = u.id
     WHERE p.id = ? LIMIT 1`,
    [productId]
  );
  if (!rows[0]) return null;
  const row = rows[0];
  return {
    ...row,
    images: typeof row.images === 'string' ? JSON.parse(row.images) : row.images
  };
};

/* ---------- 订单增强 ---------- */

export type DisputeFlag = 'none' | 'disputed' | 'resolved';

export const listOrdersAdmin = async (
  status: string,
  search: string,
  dispute: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (status && status !== 'all' && status !== '') {
    where.push('o.status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(p.title LIKE ? OR b.username LIKE ? OR s.username LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (dispute && dispute !== 'all' && dispute !== '') {
    if (dispute === 'none') {
      where.push("((d.id IS NULL AND (n.dispute_flag IS NULL OR n.dispute_flag = 'none')) OR d.status = 'cancelled')");
    } else if (dispute === 'disputed') {
      where.push("(d.status IN ('open','processing') OR (d.id IS NULL AND n.dispute_flag = 'disputed'))");
    } else if (dispute === 'resolved') {
      where.push("(d.status IN ('resolved','rejected') OR (d.id IS NULL AND n.dispute_flag = 'resolved'))");
    }
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.price, o.delivery_mode, o.status, o.created_at,
            p.id AS product_id, p.title AS product_title,
            b.id AS buyer_id, b.username AS buyer_name,
            s.id AS seller_id, s.username AS seller_name,
            CASE
              WHEN d.id IS NOT NULL THEN
                CASE
                  WHEN d.status IN ('open','processing') THEN 'disputed'
                  WHEN d.status IN ('resolved','rejected') THEN 'resolved'
                  ELSE 'none'
                END
              ELSE COALESCE(n.dispute_flag, 'none')
            END AS dispute_flag,
            d.id AS dispute_id, d.status AS dispute_status, d.reason AS dispute_reason,
            n.note AS admin_note,
            n.updated_by_name AS note_updated_by_name,
            n.updated_at AS note_updated_at
     FROM orders o
     LEFT JOIN products p ON o.product_id = p.id
     LEFT JOIN users b ON o.buyer_id = b.id
     LEFT JOIN users s ON o.seller_id = s.id
     LEFT JOIN admin_order_notes n ON n.order_id = o.id
     LEFT JOIN order_disputes d ON d.order_id = o.id
     ${whereSql}
     ORDER BY o.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM orders o
     LEFT JOIN products p ON o.product_id = p.id
     LEFT JOIN users b ON o.buyer_id = b.id
     LEFT JOIN users s ON o.seller_id = s.id
     LEFT JOIN admin_order_notes n ON n.order_id = o.id
     LEFT JOIN order_disputes d ON d.order_id = o.id
     ${whereSql}`,
    params
  );
  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

export const getOrderDetail = async (orderId: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT o.*, p.title AS product_title, p.images AS product_images,
            b.username AS buyer_name, b.avatar AS buyer_avatar,
            s.username AS seller_name, s.avatar AS seller_avatar,
            CASE
              WHEN d.id IS NOT NULL THEN
                CASE
                  WHEN d.status IN ('open','processing') THEN 'disputed'
                  WHEN d.status IN ('resolved','rejected') THEN 'resolved'
                  ELSE 'none'
                END
              ELSE COALESCE(n.dispute_flag, 'none')
            END AS dispute_flag,
            d.id AS dispute_id, d.status AS dispute_status, d.reason AS dispute_reason,
            n.note AS admin_note,
            n.updated_by_name AS note_updated_by_name,
            n.updated_at AS note_updated_at
     FROM orders o
     LEFT JOIN products p ON o.product_id = p.id
     LEFT JOIN users b ON o.buyer_id = b.id
     LEFT JOIN users s ON o.seller_id = s.id
     LEFT JOIN admin_order_notes n ON n.order_id = o.id
     LEFT JOIN order_disputes d ON d.order_id = o.id
     WHERE o.id = ? LIMIT 1`,
    [orderId]
  );
  if (!rows[0]) return null;
  const r = rows[0];
  const images = typeof r.product_images === 'string' ? JSON.parse(r.product_images) : r.product_images;
  const timeline: { key: string; label: string; at: string | null }[] = [
    { key: 'created', label: '创建订单', at: r.created_at },
    { key: 'confirmed', label: '卖家确认', at: r.confirmed_at },
    { key: 'paid', label: '买家付款', at: r.paid_at },
    { key: 'shipped', label: '发货/交付', at: r.shipped_at },
    { key: 'buyer_received', label: '买家确认收货', at: r.buyer_received_at },
    { key: 'seller_delivered', label: '卖家确认交付', at: r.seller_delivered_at },
    { key: 'completed', label: '交易完成', at: r.completed_at },
    { key: 'cancelled', label: '取消订单', at: r.cancelled_at }
  ];
  const [evidenceRows] = await pool.query<RowDataPacket[]>(
    `SELECT e.*, u.username AS uploader_name
       FROM order_evidence e
       LEFT JOIN users u ON u.id = e.uploader_id
      WHERE e.order_id = ?
      ORDER BY e.id ASC`,
    [orderId]
  );
  return { ...r, product_images: images, timeline, evidence: evidenceRows };
};

export const orderExists = async (orderId: number): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT id FROM orders WHERE id = ? LIMIT 1', [orderId]);
  return Boolean(rows[0]);
};

export const getOrderNote = async (orderId: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT order_id, dispute_flag, note, updated_by, updated_by_name, updated_at FROM admin_order_notes WHERE order_id = ? LIMIT 1',
    [orderId]
  );
  if (!rows[0]) {
    return { order_id: orderId, dispute_flag: 'none' as DisputeFlag, note: '', updated_by_name: null, updated_at: null };
  }
  return {
    order_id: Number(rows[0].order_id),
    dispute_flag: String(rows[0].dispute_flag || 'none') as DisputeFlag,
    note: rows[0].note ? String(rows[0].note) : '',
    updated_by_name: rows[0].updated_by_name ? String(rows[0].updated_by_name) : null,
    updated_at: rows[0].updated_at || null
  };
};

export const upsertOrderNote = async (
  orderId: number,
  disputeFlag: DisputeFlag,
  note: string,
  adminId: number,
  adminName: string
) => {
  // 回到默认态（无纠纷 + 空备注）时直接移除标注行：
  // 行内只剩默认值，删除无信息损失，且不会残留「上次更新：xxx」归属
  // （updated_at 为 NOT NULL 列，无法置 NULL，故用删行表达“无标注”）
  if (disputeFlag === 'none' && !note) {
    await pool.query('DELETE FROM admin_order_notes WHERE order_id = ?', [orderId]);
    return getOrderNote(orderId);
  }
  await pool.query(
    `INSERT INTO admin_order_notes (order_id, dispute_flag, note, updated_by, updated_by_name)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       dispute_flag = VALUES(dispute_flag),
       note = VALUES(note),
       updated_by = VALUES(updated_by),
       updated_by_name = VALUES(updated_by_name),
       updated_at = CURRENT_TIMESTAMP`,
    [orderId, disputeFlag, note || null, adminId, adminName]
  );
  return getOrderNote(orderId);
};

/* ---------- 类目管理 ---------- */

export interface CategoryRow extends RowDataPacket {
  id: number;
  name: string;
  icon: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  product_count: number;
  available_count: number;
}

export const listCategoriesAdmin = async () => {
  const [rows] = await pool.query<CategoryRow[]>(
    `SELECT c.id, c.name, c.icon, c.sort_order, c.is_active, c.created_at,
            (SELECT COUNT(*) FROM products p WHERE p.category = c.name AND p.status != 'removed') AS product_count,
            (SELECT COUNT(*) FROM products p WHERE p.category = c.name AND p.status = 'available') AS available_count
     FROM categories c ORDER BY c.sort_order ASC, c.id ASC`
  );
  return rows;
};

export const findCategoryById = async (id: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, name, icon, sort_order, is_active FROM categories WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
};

export const createCategory = async (name: string, icon: string, sortOrder: number) => {
  const [dup] = await pool.query<RowDataPacket[]>('SELECT id FROM categories WHERE name = ? LIMIT 1', [name]);
  if (dup[0]) return { ok: false as const, reason: 'dup' };
  const [res] = await pool.query('INSERT INTO categories (name, icon, sort_order) VALUES (?, ?, ?)', [name, icon, sortOrder]);
  return { ok: true as const, id: Number((res as any).insertId) };
};

export const updateCategory = async (
  id: number,
  fields: { name?: string; icon?: string; sort_order?: number; is_active?: number }
) => {
  if (fields.name) {
    const [dup] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM categories WHERE name = ? AND id != ? LIMIT 1',
      [fields.name, id]
    );
    if (dup[0]) return { ok: false as const, reason: 'dup' };
  }
  const sets: string[] = [];
  const params: any[] = [];
  if (fields.name !== undefined) { sets.push('name = ?'); params.push(fields.name); }
  if (fields.icon !== undefined) { sets.push('icon = ?'); params.push(fields.icon); }
  if (fields.sort_order !== undefined) { sets.push('sort_order = ?'); params.push(fields.sort_order); }
  if (fields.is_active !== undefined) { sets.push('is_active = ?'); params.push(fields.is_active); }
  if (!sets.length) return { ok: true as const };
  params.push(id);
  await pool.query(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`, params);
  return { ok: true as const };
};

export const deleteCategory = async (id: number) => {
  const [target] = await pool.query<RowDataPacket[]>('SELECT name FROM categories WHERE id = ? LIMIT 1', [id]);
  if (!target[0]) return { ok: false as const, reason: 'notfound' };
  const [used] = await pool.query<RowDataPacket[]>(
    'SELECT COUNT(*) AS c FROM products WHERE category = ?',
    [String(target[0].name)]
  );
  if (Number(used[0]?.c || 0) > 0) return { ok: false as const, reason: 'inuse', count: Number(used[0].c) };
  await pool.query('DELETE FROM categories WHERE id = ?', [id]);
  return { ok: true as const };
};

/* ---------- 评价管理 ---------- */

export const listReviewsAdmin = async (
  search: string,
  rating: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (search) {
    where.push('(r.content LIKE ? OR ru.username LIKE ? OR re.username LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (rating && rating !== 'all' && rating !== '') {
    where.push('r.rating = ?');
    params.push(Number(rating));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.id, r.order_id, r.rating, r.content, r.created_at,
            ru.id AS reviewer_id, ru.username AS reviewer_name,
            re.id AS reviewee_id, re.username AS reviewee_name,
            p.id AS product_id, p.title AS product_title
     FROM reviews r
     LEFT JOIN users ru ON r.reviewer_id = ru.id
     LEFT JOIN users re ON r.reviewee_id = re.id
     LEFT JOIN orders o ON r.order_id = o.id
     LEFT JOIN products p ON o.product_id = p.id
     ${whereSql}
     ORDER BY r.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM reviews r
     LEFT JOIN users ru ON r.reviewer_id = ru.id
     LEFT JOIN users re ON r.reviewee_id = re.id
     ${whereSql}`,
    params
  );
  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

export const findReviewBrief = async (reviewId: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.id, r.order_id, r.rating, r.content, r.reviewer_id, r.reviewee_id,
            ru.username AS reviewer_name, re.username AS reviewee_name,
            p.id AS product_id, p.title AS product_title
       FROM reviews r
       LEFT JOIN users ru ON r.reviewer_id = ru.id
       LEFT JOIN users re ON r.reviewee_id = re.id
       LEFT JOIN orders o ON r.order_id = o.id
       LEFT JOIN products p ON o.product_id = p.id
      WHERE r.id = ? LIMIT 1`,
    [reviewId]
  );
  return rows[0] || null;
};

export const reviewSummary = async () => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT rating, COUNT(*) AS c FROM reviews GROUP BY rating`
  );
  const dist: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  let sum = 0;
  for (const row of rows) {
    const k = Number(row.rating);
    const c = Number(row.c || 0);
    if (dist[k] !== undefined) dist[k] = c;
    total += c;
    sum += k * c;
  }
  return { dist, total, avg: total ? Math.round((sum / total) * 10) / 10 : 0 };
};

export const deleteReview = async (id: number) => {
  const [result] = await pool.query('DELETE FROM reviews WHERE id = ?', [id]);
  return (result as any).affectedRows > 0;
};

/* ---------- 消息监管（只读） ---------- */

export const listConversationsAdmin = async (
  search: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (search) {
    where.push('(p.title LIKE ? OR b.username LIKE ? OR s.username LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT cv.id, cv.product_id, p.title AS product_title, p.images AS product_images,
            b.id AS buyer_id, b.username AS buyer_name,
            s.id AS seller_id, s.username AS seller_name,
            cv.last_message, cv.last_message_time, cv.created_at,
            cv.buyer_unread_count, cv.seller_unread_count,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = cv.id) AS message_count
     FROM conversations cv
     LEFT JOIN products p ON cv.product_id = p.id
     LEFT JOIN users b ON cv.buyer_id = b.id
     LEFT JOIN users s ON cv.seller_id = s.id
     ${whereSql}
     ORDER BY cv.last_message_time DESC, cv.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM conversations cv
     LEFT JOIN products p ON cv.product_id = p.id
     LEFT JOIN users b ON cv.buyer_id = b.id
     LEFT JOIN users s ON cv.seller_id = s.id
     ${whereSql}`,
    params
  );
  const items = rows.map((r: RowDataPacket) => ({
    ...r,
    product_images: typeof r.product_images === 'string' ? JSON.parse(r.product_images) : r.product_images
  }));
  return { items, total: Number(countRows[0]?.total || 0) };
};

export const getConversationMessages = async (conversationId: number) => {
  const [conv] = await pool.query<RowDataPacket[]>(
    `SELECT cv.id, cv.product_id, p.title AS product_title,
            b.id AS buyer_id, b.username AS buyer_name,
            s.id AS seller_id, s.username AS seller_name
     FROM conversations cv
     LEFT JOIN products p ON cv.product_id = p.id
     LEFT JOIN users b ON cv.buyer_id = b.id
     LEFT JOIN users s ON cv.seller_id = s.id
     WHERE cv.id = ? LIMIT 1`,
    [conversationId]
  );
  if (!conv[0]) return null;
  const [msgs] = await pool.query<RowDataPacket[]>(
    `SELECT m.id, m.sender_id, su.username AS sender_name, m.content, m.type, m.is_read, m.created_at
     FROM messages m LEFT JOIN users su ON m.sender_id = su.id
     WHERE m.conversation_id = ? ORDER BY m.created_at ASC, m.id ASC`,
    [conversationId]
  );
  return { conversation: conv[0], messages: msgs };
};

/* ---------- 文件管理 ---------- */

export const listFilesAdmin = async (
  uploadType: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (uploadType && uploadType !== 'all' && uploadType !== '') {
    where.push('f.upload_type = ?');
    params.push(uploadType);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT f.id, f.filename, f.upload_type, f.user_id, f.created_at, u.username AS uploader_name
     FROM uploaded_files f LEFT JOIN users u ON f.user_id = u.id
     ${whereSql}
     ORDER BY f.created_at DESC, f.id DESC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM uploaded_files f ${whereSql}`,
    params
  );
  const [typeRows] = await pool.query<RowDataPacket[]>(
    `SELECT upload_type, COUNT(*) AS c FROM uploaded_files GROUP BY upload_type`
  );
  return {
    items: rows,
    total: Number(countRows[0]?.total || 0),
    typeStats: typeRows.map((r) => ({ type: String(r.upload_type), count: Number(r.c || 0) }))
  };
};

export const findFileById = async (id: number) => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT id, filename, upload_type FROM uploaded_files WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] || null;
};

export const deleteFileRecord = async (id: number) => {
  await pool.query('DELETE FROM uploaded_files WHERE id = ?', [id]);
};

/**
 * 删除上传文件前的引用检查：图片一旦被商品、头像、交易凭证、纠纷材料引用，
 * 物理删除会让前台/凭证直接裂图，且不可撤销。
 */
export const findFileReferences = async (filename: string): Promise<Array<{ label: string; count: number }>> => {
  const like = `%${filename}%`;
  const checks: Array<{ label: string; sql: string }> = [
    { label: '商品图片', sql: 'SELECT COUNT(*) AS c FROM products WHERE images LIKE ?' },
    { label: '用户头像', sql: 'SELECT COUNT(*) AS c FROM users WHERE avatar LIKE ?' },
    { label: '交易凭证', sql: 'SELECT COUNT(*) AS c FROM order_evidence WHERE image_url LIKE ?' },
    { label: '纠纷材料', sql: 'SELECT COUNT(*) AS c FROM order_disputes WHERE attachments LIKE ?' },
    { label: '纠纷对话附件', sql: 'SELECT COUNT(*) AS c FROM order_dispute_messages WHERE attachments LIKE ?' },
    { label: '信用申诉附件', sql: 'SELECT COUNT(*) AS c FROM user_trust_events WHERE attachments LIKE ?' }
  ];
  const result: Array<{ label: string; count: number }> = [];
  for (const check of checks) {
    const [rows] = await pool.query<RowDataPacket[]>(check.sql, [like]);
    const count = Number(rows[0]?.c || 0);
    if (count > 0) result.push({ label: check.label, count });
  }
  return result;
};

/* ---------- AI 运行时设置 ---------- */

export interface AiSettingsInput {
  enabled: boolean;
  chatEnabled: boolean;
  describeEnabled: boolean;
  provider: string;
  baseUrl: string;
  model: string;
  /** undefined 表示沿用数据库已有密钥；null 表示清空 DB 密钥回退 .env；非空字符串表示写入新密钥 */
  apiKey?: string | null;
  temperature: number;
  maxTokens: number;
  maxToolRounds: number;
  timeoutMs: number;
  maxHistoryMessages: number;
  enabledTools: string[];
  systemPrompt: string | null;
  describePrompt: string | null;
}

export const getAiSettingsRow = async () => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM admin_ai_settings WHERE id = 1 LIMIT 1'
  );
  return rows[0] || null;
};

export const upsertAiSettings = async (
  input: AiSettingsInput,
  adminId: number,
  adminName: string
) => {
  const existing = await getAiSettingsRow();
  const nextApiKey =
    input.apiKey === undefined
      ? (existing?.api_key ? String(existing.api_key) : null)
      : input.apiKey;

  await pool.query(
    `INSERT INTO admin_ai_settings (
       id, enabled, chat_enabled, describe_enabled, provider, base_url, model, api_key,
       temperature, max_tokens, max_tool_rounds, timeout_ms, max_history,
       enabled_tools, system_prompt, describe_prompt, updated_by, updated_by_name
     ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       enabled = VALUES(enabled),
       chat_enabled = VALUES(chat_enabled),
       describe_enabled = VALUES(describe_enabled),
       provider = VALUES(provider),
       base_url = VALUES(base_url),
       model = VALUES(model),
       api_key = VALUES(api_key),
       temperature = VALUES(temperature),
       max_tokens = VALUES(max_tokens),
       max_tool_rounds = VALUES(max_tool_rounds),
       timeout_ms = VALUES(timeout_ms),
       max_history = VALUES(max_history),
       enabled_tools = VALUES(enabled_tools),
       system_prompt = VALUES(system_prompt),
       describe_prompt = VALUES(describe_prompt),
       updated_by = VALUES(updated_by),
       updated_by_name = VALUES(updated_by_name),
       updated_at = CURRENT_TIMESTAMP`,
    [
      input.enabled ? 1 : 0,
      input.chatEnabled ? 1 : 0,
      input.describeEnabled ? 1 : 0,
      input.provider,
      input.baseUrl,
      input.model,
      nextApiKey,
      input.temperature,
      input.maxTokens,
      input.maxToolRounds,
      input.timeoutMs,
      input.maxHistoryMessages,
      input.enabledTools.join(','),
      input.systemPrompt,
      input.describePrompt,
      adminId,
      adminName
    ]
  );
  return getAiSettingsRow();
};
