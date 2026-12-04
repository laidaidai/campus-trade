import pool from '../config/database';
import { RowDataPacket, ResultSetHeader, PoolConnection } from 'mysql2/promise';

export type DisputeReason = 'not_received' | 'not_as_described' | 'refund' | 'other';
export type DisputeStatus = 'open' | 'processing' | 'resolved' | 'rejected' | 'cancelled' | 'closed';
export type DisputeResolution = 'refund' | 'return' | 'compensate' | 'no_action' | 'other';

/** 未结案状态：纠纷线程仍可补充、订单/商品/账号处于门禁锁定 */
export const ACTIVE_DISPUTE_STATUSES: DisputeStatus[] = ['open', 'processing', 'resolved', 'rejected'];

export const DISPUTE_REASON_LABELS: Record<DisputeReason, string> = {
  not_received: '未收到商品 / 未完成面交',
  not_as_described: '商品与描述不符',
  refund: '需要退款 / 退货',
  other: '其他交易问题',
};

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  open: '待受理',
  processing: '处理中',
  resolved: '已裁决（申诉期）',
  rejected: '未支持（申诉期）',
  cancelled: '已撤销',
  closed: '已结案',
};

export const DISPUTE_RESOLUTION_LABELS: Record<DisputeResolution, string> = {
  refund: '退款 / 退货',
  return: '退货退款',
  compensate: '部分补偿',
  no_action: '维持原交易',
  other: '其他处理',
};

export interface DisputeRow extends RowDataPacket {
  id: number;
  order_id: number;
  buyer_id: number;
  seller_id: number;
  initiator_id: number;
  reason: DisputeReason;
  description: string;
  attachments: string[] | null;
  status: DisputeStatus;
  resolution: DisputeResolution | null;
  resolution_note: string | null;
  handled_by: number | null;
  handled_by_name: string | null;
  created_at: Date;
  updated_at: Date;
  closed_at: Date | null;
  appeal_deadline: Date | null;
  product_status_before: string | null;
  liable_user_id: number | null;
  fulfillment_status: 'none' | 'pending' | 'claimed' | 'confirmed' | 'overdue';
  fulfillment_deadline: Date | null;
  fulfillment_claimed_at: Date | null;
  fulfillment_confirmed_at: Date | null;
  buyer_name?: string;
  seller_name?: string;
  initiator_name?: string;
  messages?: DisputeMessage[];
}

export interface DisputeMessage extends RowDataPacket {
  id: number;
  dispute_id: number;
  sender_id: number;
  sender_role: 'buyer' | 'seller' | 'admin';
  content: string;
  attachments: string[] | null;
  created_at: Date;
  sender_name?: string;
  sender_avatar?: string | null;
}

const parseAttachments = (raw: unknown): string[] => {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

const getMessages = async (disputeId: number): Promise<DisputeMessage[]> => {
  const [rows] = await pool.query<DisputeMessage[]>(
    `SELECT m.id, m.dispute_id, m.sender_id, m.sender_role, m.content, m.attachments, m.created_at,
            u.username AS sender_name, u.avatar AS sender_avatar
       FROM order_dispute_messages m
       LEFT JOIN users u ON u.id = m.sender_id
      WHERE m.dispute_id = ?
      ORDER BY m.created_at ASC, m.id ASC`,
    [disputeId]
  );
  return rows.map((row) => ({ ...row, attachments: parseAttachments(row.attachments) }));
};

export const getOrderDispute = async (orderId: number): Promise<DisputeRow | null> => {
  const [rows] = await pool.query<DisputeRow[]>(
    `SELECT d.*, b.username AS buyer_name, s.username AS seller_name, i.username AS initiator_name
       FROM order_disputes d
       LEFT JOIN users b ON b.id = d.buyer_id
       LEFT JOIN users s ON s.id = d.seller_id
       LEFT JOIN users i ON i.id = d.initiator_id
      WHERE d.order_id = ?
      LIMIT 1`,
    [orderId]
  );
  if (!rows[0]) return null;
  return { ...rows[0], attachments: parseAttachments(rows[0].attachments), messages: await getMessages(rows[0].id) };
};

/**
 * 结案/撤销时恢复被冻结的商品。
 * 规则：裁决为退款/退货 → 商品回到在售；其余裁决按订单是否已完成决定 sold 或恢复冻结前状态；
 * 若商品已被管理员下架（removed）则保持下架，不覆盖平台处置。
 */
const restoreFrozenProduct = async (
  conn: PoolConnection,
  orderId: number,
  productStatusBefore: string | null,
  resolution: DisputeResolution | null
): Promise<void> => {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT o.product_id, o.status AS order_status, p.status AS product_status
       FROM orders o
       LEFT JOIN products p ON p.id = o.product_id
      WHERE o.id = ?
      LIMIT 1`,
    [orderId]
  );
  const row = rows[0];
  if (!row || row.product_status !== 'frozen') return;
  let target: string;
  if (resolution === 'refund' || resolution === 'return') {
    target = 'available';
  } else if (row.order_status === 'completed') {
    target = 'sold';
  } else {
    target = productStatusBefore && productStatusBefore !== 'frozen' ? productStatusBefore : 'available';
  }
  await conn.query(`UPDATE products SET status = ? WHERE id = ? AND status = 'frozen'`, [target, row.product_id]);
};

export const createDisputeRecord = async (input: {
  orderId: number;
  buyerId: number;
  sellerId: number;
  initiatorId: number;
  reason: DisputeReason;
  description: string;
  attachments?: string[];
}): Promise<number> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // 记录冻结前商品状态并冻结商品：纠纷未结期间不可再交易
    const [productRows] = await conn.query<RowDataPacket[]>(
      `SELECT o.product_id, p.status
         FROM orders o
         LEFT JOIN products p ON p.id = o.product_id
        WHERE o.id = ?
        LIMIT 1`,
      [input.orderId]
    );
    const productId = productRows[0]?.product_id as number | undefined;
    const productStatus = (productRows[0]?.status as string | undefined) || null;
    const [result] = await conn.query<ResultSetHeader>(
      `INSERT INTO order_disputes
        (order_id, buyer_id, seller_id, initiator_id, reason, description, attachments, status, product_status_before)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      [input.orderId, input.buyerId, input.sellerId, input.initiatorId, input.reason, input.description, JSON.stringify(input.attachments || []), productStatus]
    );
    const disputeId = result.insertId;
    const role = input.initiatorId === input.buyerId ? 'buyer' : 'seller';
    await conn.query(
      `INSERT INTO order_dispute_messages (dispute_id, sender_id, sender_role, content, attachments)
       VALUES (?, ?, ?, ?, ?)`,
      [disputeId, input.initiatorId, role, input.description, JSON.stringify(input.attachments || [])]
    );
    if (productId && productStatus && ['available', 'reserved', 'sold'].includes(productStatus)) {
      await conn.query(`UPDATE products SET status = 'frozen' WHERE id = ?`, [productId]);
    }
    await conn.commit();
    return disputeId;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

export const addDisputeMessage = async (input: {
  disputeId: number;
  senderId: number;
  senderRole: 'buyer' | 'seller' | 'admin';
  content: string;
  attachments?: string[];
}): Promise<void> => {
  await pool.query(
    `INSERT INTO order_dispute_messages (dispute_id, sender_id, sender_role, content, attachments)
     VALUES (?, ?, ?, ?, ?)`,
    [input.disputeId, input.senderId, input.senderRole, input.content, JSON.stringify(input.attachments || [])]
  );
  await pool.query('UPDATE order_disputes SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [input.disputeId]);
};

export const cancelDisputeByUser = async (disputeId: number, userId: number): Promise<boolean> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT order_id, product_status_before FROM order_disputes
        WHERE id = ? AND initiator_id = ? AND status IN ('open','processing')
        FOR UPDATE`,
      [disputeId, userId]
    );
    if (!rows[0]) {
      await conn.rollback();
      return false;
    }
    await conn.query(
      `UPDATE order_disputes
          SET status = 'cancelled', closed_at = NOW(), appeal_deadline = NULL, updated_at = NOW()
        WHERE id = ?`,
      [disputeId]
    );
    await restoreFrozenProduct(conn, rows[0].order_id, rows[0].product_status_before, null);
    await conn.commit();
    return true;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

export const listDisputesAdmin = async (
  status: string,
  search: string,
  page: number,
  pageSize: number,
  offset: number
) => {
  const where: string[] = [];
  const params: any[] = [];
  if (status === 'active') {
    where.push("d.status IN ('open','processing')");
  } else if (status === 'appeal') {
    where.push("d.status IN ('resolved','rejected')");
  } else if (status && status !== 'all') {
    where.push('d.status = ?');
    params.push(status);
  }
  if (search) {
    where.push('(CAST(d.order_id AS CHAR) LIKE ? OR p.title LIKE ? OR b.username LIKE ? OR s.username LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.id, d.order_id, d.reason, d.status, d.created_at, d.updated_at,
            d.closed_at, d.appeal_deadline, d.resolution,
            d.initiator_id, d.buyer_id, d.seller_id,
            o.price, o.status AS order_status,
            p.title AS product_title,
            b.username AS buyer_name, s.username AS seller_name,
            i.username AS initiator_name,
            (SELECT COUNT(*) FROM order_dispute_messages m WHERE m.dispute_id = d.id) AS message_count
       FROM order_disputes d
       LEFT JOIN orders o ON o.id = d.order_id
       LEFT JOIN products p ON p.id = o.product_id
       LEFT JOIN users b ON b.id = d.buyer_id
       LEFT JOIN users s ON s.id = d.seller_id
       LEFT JOIN users i ON i.id = d.initiator_id
       ${whereSql}
       ORDER BY FIELD(d.status, 'open', 'processing', 'resolved', 'rejected', 'closed', 'cancelled'),
                d.updated_at DESC
       LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM order_disputes d
       LEFT JOIN orders o ON o.id = d.order_id
       LEFT JOIN products p ON p.id = o.product_id
       LEFT JOIN users b ON b.id = d.buyer_id
       LEFT JOIN users s ON s.id = d.seller_id
       ${whereSql}`,
    params
  );
  return { items: rows, total: Number(countRows[0]?.total || 0) };
};

export const getDisputeDetailAdmin = async (id: number): Promise<any> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.*, o.status AS order_status, o.price, o.delivery_mode, o.created_at AS order_created_at,
            p.title AS product_title, p.images AS product_images,
            b.username AS buyer_name, s.username AS seller_name, i.username AS initiator_name
       FROM order_disputes d
       LEFT JOIN orders o ON o.id = d.order_id
       LEFT JOIN products p ON p.id = o.product_id
       LEFT JOIN users b ON b.id = d.buyer_id
       LEFT JOIN users s ON s.id = d.seller_id
       LEFT JOIN users i ON i.id = d.initiator_id
      WHERE d.id = ?
      LIMIT 1`,
    [id]
  );
  if (!rows[0]) return null;
  const row = rows[0];
  const images = typeof row.product_images === 'string' ? JSON.parse(row.product_images) : row.product_images;
  // 自动关联交易凭证：双方上传的转账截图/面交照片作为裁决依据
  const [evidenceRows] = await pool.query<RowDataPacket[]>(
    `SELECT e.*, u.username AS uploader_name
       FROM order_evidence e
       LEFT JOIN users u ON u.id = e.uploader_id
      WHERE e.order_id = ?
      ORDER BY e.id ASC`,
    [row.order_id]
  );
  return {
    ...row,
    attachments: parseAttachments(row.attachments),
    product_image: Array.isArray(images) && images.length ? images[0] : null,
    messages: await getMessages(id),
    order_evidence: evidenceRows,
  };
};

export const updateDisputeAdmin = async (
  id: number,
  input: {
    status: Exclude<DisputeStatus, 'open' | 'cancelled'>;
    resolution: DisputeResolution | null;
    resolutionNote: string | null;
    reply: string | null;
    adminId: number;
    adminName: string;
    appealDays: number;
    liableUserId?: number | null;
    fulfillmentDays?: number;
  }
): Promise<void> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      `SELECT order_id, product_status_before FROM order_disputes WHERE id = ? FOR UPDATE`,
      [id]
    );
    // 裁决（resolved/rejected）后进入申诉期，期满由巡检自动置 closed；
    // closed 为管理员核实履行后的提前结案终态
    const adjudicated = input.status === 'resolved' || input.status === 'rejected';
    const closed = input.status === 'closed';
    await conn.query(
      `UPDATE order_disputes
          SET status = ?, resolution = ?, resolution_note = ?, handled_by = ?, handled_by_name = ?,
              closed_at = ?, appeal_deadline = ?, updated_at = NOW()
        WHERE id = ?`,
      [
        input.status,
        input.resolution,
        input.resolutionNote,
        input.adminId,
        input.adminName,
        closed ? new Date() : null,
        adjudicated ? new Date(Date.now() + input.appealDays * 24 * 60 * 60 * 1000) : null,
        id,
      ]
    );
    // 裁决派生履行义务：退款/退货/补偿需败诉方限期线下履行，超期计入信用
    if (input.status !== 'closed') {
      const needsFulfillment =
        input.status === 'resolved' &&
        ['refund', 'return', 'compensate'].includes(String(input.resolution)) &&
        !!input.liableUserId;
      if (needsFulfillment) {
        const days = input.appealDays + (input.fulfillmentDays || 7);
        await conn.query(
          `UPDATE order_disputes
              SET liable_user_id = ?, fulfillment_status = 'pending',
                  fulfillment_deadline = ?, fulfillment_claimed_at = NULL, fulfillment_confirmed_at = NULL
            WHERE id = ?`,
          [input.liableUserId, new Date(Date.now() + days * 24 * 60 * 60 * 1000), id]
        );
      } else {
        await conn.query(
          `UPDATE order_disputes
              SET liable_user_id = NULL, fulfillment_status = 'none',
                  fulfillment_deadline = NULL, fulfillment_claimed_at = NULL, fulfillment_confirmed_at = NULL
            WHERE id = ?`,
          [id]
        );
      }
    }
    if (input.reply) {
      await conn.query(
        `INSERT INTO order_dispute_messages (dispute_id, sender_id, sender_role, content)
         VALUES (?, ?, 'admin', ?)`,
        [id, input.adminId, input.reply]
      );
    }
    if (closed && rows[0]) {
      await restoreFrozenProduct(conn, rows[0].order_id, rows[0].product_status_before, input.resolution);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

/** 用户是否存在未结案纠纷（含申诉期）：注销门禁 */
export const hasActiveDisputeForUser = async (userId: number): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM order_disputes
      WHERE (buyer_id = ? OR seller_id = ?)
        AND status IN ('open','processing','resolved','rejected')
      LIMIT 1`,
    [userId, userId]
  );
  return rows.length > 0;
};

/** 商品是否存在未结案纠纷（含申诉期）：编辑/上下架/删除门禁 */
export const hasActiveDisputeForProduct = async (productId: number): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1
       FROM order_disputes d
       JOIN orders o ON o.id = d.order_id
      WHERE o.product_id = ?
        AND d.status IN ('open','processing','resolved','rejected')
      LIMIT 1`,
    [productId]
  );
  return rows.length > 0;
};

/**
 * 商品页纠纷公示（隐私最小化）：只暴露状态与裁决摘要，
 * 不含纠纷说明原文、凭证图片、对方身份。结案摘要保留 30 天。
 */
export const getProductDisputeNotice = async (
  productId: number
): Promise<
  | { state: 'active'; created_at: Date }
  | { state: 'appeal'; resolution: DisputeResolution | null; resolution_label: string | null; appeal_deadline: Date | null }
  | { state: 'concluded'; resolution: DisputeResolution | null; resolution_label: string | null; concluded_at: Date }
  | null
> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT d.status, d.resolution, d.created_at, d.appeal_deadline,
            COALESCE(d.closed_at, d.updated_at) AS concluded_at
       FROM order_disputes d
       JOIN orders o ON o.id = d.order_id
      WHERE o.product_id = ? AND d.status != 'cancelled'
      ORDER BY d.id DESC
      LIMIT 1`,
    [productId]
  );
  const row = rows[0];
  if (!row) return null;
  const label = row.resolution ? DISPUTE_RESOLUTION_LABELS[row.resolution as DisputeResolution] || null : null;
  if (row.status === 'open' || row.status === 'processing') {
    return { state: 'active', created_at: row.created_at };
  }
  if (row.status === 'resolved' || row.status === 'rejected') {
    return { state: 'appeal', resolution: row.resolution, resolution_label: label, appeal_deadline: row.appeal_deadline };
  }
  // closed：摘要保留 30 天
  const concludedAt = new Date(row.concluded_at);
  if (Date.now() - concludedAt.getTime() > 30 * 24 * 60 * 60 * 1000) return null;
  return { state: 'concluded', resolution: row.resolution, resolution_label: label, concluded_at: concludedAt };
};

/**
 * 申诉期届满自动结案（含历史遗留的已裁决记录），返回已结案纠纷供通知。
 * 每小时由 disputeLifecycleService 调用，保证纠纷不会因一方不配合而死锁。
 */
export const closeExpiredAppeals = async (): Promise<
  Array<{ id: number; order_id: number; buyer_id: number; seller_id: number; status: DisputeStatus; resolution: DisputeResolution | null }>
> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, order_id, buyer_id, seller_id, status, resolution, product_status_before
       FROM order_disputes
      WHERE status IN ('resolved','rejected')
        AND ((appeal_deadline IS NOT NULL AND appeal_deadline <= NOW())
          OR (appeal_deadline IS NULL AND closed_at IS NOT NULL))
      LIMIT 50`
  );
  const closedList: Array<{ id: number; order_id: number; buyer_id: number; seller_id: number; status: DisputeStatus; resolution: DisputeResolution | null }> = [];
  for (const row of rows) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result] = await conn.query<ResultSetHeader>(
        `UPDATE order_disputes
            SET status = 'closed', closed_at = COALESCE(closed_at, NOW()), updated_at = NOW()
          WHERE id = ? AND status IN ('resolved','rejected')`,
        [row.id]
      );
      if (result.affectedRows > 0) {
        await restoreFrozenProduct(conn, row.order_id, row.product_status_before, row.resolution);
        closedList.push({
          id: row.id,
          order_id: row.order_id,
          buyer_id: row.buyer_id,
          seller_id: row.seller_id,
          status: row.status,
          resolution: row.resolution,
        });
      }
      await conn.commit();
    } catch (error) {
      await conn.rollback();
      console.error(`[dispute] 自动结案失败 id=${row.id}:`, error);
    } finally {
      conn.release();
    }
  }
  return closedList;
};

/* ===== 裁决履行跟踪 ===== */

export const FULFILLMENT_STATUS_LABELS: Record<string, string> = {
  none: '无需履行',
  pending: '待履行',
  claimed: '已标记履行，待确认',
  confirmed: '履行已确认',
  overdue: '超期未履行',
};

/** 败诉方标记已履行（pending/overdue 均可标记，超期后履行仍可申请回升） */
export const claimFulfillment = async (disputeId: number, userId: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE order_disputes
        SET fulfillment_status = 'claimed', fulfillment_claimed_at = NOW()
      WHERE id = ? AND liable_user_id = ? AND fulfillment_status IN ('pending','overdue')`,
    [disputeId, userId]
  );
  return result.affectedRows > 0;
};

/** 对方或管理员确认履行；返回是否首次确认（用于信用回升只触发一次） */
export const confirmFulfillment = async (disputeId: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE order_disputes
        SET fulfillment_status = 'confirmed', fulfillment_confirmed_at = NOW()
      WHERE id = ? AND fulfillment_status IN ('pending','claimed','overdue')`,
    [disputeId]
  );
  return result.affectedRows > 0;
};

/** 管理员驳回履行声明：回到待履行/超期 */
export const rejectFulfillmentClaim = async (disputeId: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE order_disputes
        SET fulfillment_status = IF(fulfillment_deadline IS NOT NULL AND fulfillment_deadline <= NOW(), 'overdue', 'pending'),
            fulfillment_claimed_at = NULL
      WHERE id = ? AND fulfillment_status = 'claimed'`,
    [disputeId]
  );
  return result.affectedRows > 0;
};
