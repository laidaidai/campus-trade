import pool from '../config/database';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import * as DisputeModel from './disputeModel';

export type OrderStatus = 'pending' | 'confirmed' | 'paid' | 'shipped' | 'completed' | 'cancelled';
export type DeliveryMode = 'meetup' | 'shipping';

export interface Order extends RowDataPacket {
  id: number;
  product_id: number;
  seller_id: number;
  buyer_id: number;
  price: number;
  delivery_mode: DeliveryMode;
  meetup_place?: string | null;
  meetup_time?: string | null;
  status: OrderStatus;
  address_id?: number;
  remark?: string;
  created_at: Date;
  paid_at?: Date;
  confirmed_at?: Date;
  shipped_at?: Date;
  completed_at?: Date;
  cancelled_at?: Date;
  risk_ack_at?: Date | null;
  buyer_received_at?: Date | null;
  seller_delivered_at?: Date | null;
  handover_alert_at?: Date | null;
  evidence?: OrderEvidenceRow[];
  deleted_at?: Date;
  // 关联数据
  product_title?: string;
  product_image?: string;
  buyer_name?: string;
  buyer_avatar?: string;
  seller_name?: string;
  seller_avatar?: string;
  address_detail?: string;
  address_name?: string;
  address_phone?: string;
  address_full?: string;
  reviews?: Array<{
    id: number;
    reviewer_id: number;
    reviewee_id: number;
    rating: number;
    content?: string | null;
    created_at: Date;
    reviewer_name?: string;
    reviewer_avatar?: string;
    content_visible?: boolean;
    content_hidden?: boolean;
    completed_at?: Date | null;
    mutual_review?: number | boolean;
  }>;
  dispute?: DisputeModel.DisputeRow | null;
  dispute_id?: number | null;
  dispute_status?: DisputeModel.DisputeStatus | null;
  refund_status?: 'none' | 'partial' | 'full';
  refund_amount?: number;
  refunded_at?: Date | null;
  review_state?: {
    started: boolean;
    window_open: boolean;
    can_submit: boolean;
    mutual: boolean;
    revealed: boolean;
    deadline_at: string | null;
    reveal_at: string | null;
  };
}

export interface AddressSnapshot {
  name: string;
  phone: string;
  full: string;
}

export interface CreateOrderInput {
  productId: number;
  sellerId: number;
  buyerId: number;
  price: number;
  deliveryMode: DeliveryMode;
  status: 'pending' | 'confirmed';
  addressId?: number | null;
  remark?: string;
  addressSnapshot?: AddressSnapshot;
  meetupPlace?: string | null;
  meetupTime?: string | null;
}

/**
 * 创建订单
 */
export const createOrder = async (data: CreateOrderInput): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO orders
       (product_id, seller_id, buyer_id, price, delivery_mode, meetup_place, meetup_time,
        address_id, address_name, address_phone, address_full, remark, status, confirmed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.productId,
      data.sellerId,
      data.buyerId,
      data.price,
      data.deliveryMode,
      data.meetupPlace ?? null,
      data.meetupTime ?? null,
      data.addressId ?? null,
      data.addressSnapshot?.name ?? null,
      data.addressSnapshot?.phone ?? null,
      data.addressSnapshot?.full ?? null,
      data.remark ?? null,
      data.status,
      data.status === 'confirmed' ? new Date() : null
    ]
  );

  return result.insertId;
};

/**
 * 查找某商品下买家最新的一笔待卖家确认订单。
 * 传入 orderId 时只认该订单，避免确认到同一买家更早的请求。
 */
export const getPendingOrder = async (input: {
  productId: number;
  buyerId: number;
  orderId?: number | null;
}): Promise<{ id: number; price: number } | null> => {
  const params: any[] = [input.productId, input.buyerId];
  let extra = '';
  if (input.orderId) {
    extra = ' AND id = ?';
    params.push(input.orderId);
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, price FROM orders
      WHERE product_id = ? AND buyer_id = ? AND status = 'pending'${extra}
      ORDER BY created_at DESC, id DESC
      LIMIT 1`,
    params
  );
  if (!rows[0]) return null;
  return { id: Number(rows[0].id), price: Number(rows[0].price) };
};

const orderDraftFields = (data: CreateOrderInput) => {
  const fields = [
    'price = ?',
    'delivery_mode = ?',
    'meetup_place = ?',
    'meetup_time = ?',
    'address_id = ?',
    'address_name = ?',
    'address_phone = ?',
    'address_full = ?',
    'remark = ?'
  ];
  const params = [
    data.price,
    data.deliveryMode,
    data.meetupPlace ?? null,
    data.meetupTime ?? null,
    data.addressId ?? null,
    data.addressSnapshot?.name ?? null,
    data.addressSnapshot?.phone ?? null,
    data.addressSnapshot?.full ?? null,
    data.remark ?? null
  ];
  return { fields, params };
};

/** 同一买家重复发起交易时，更新待确认订单的快照，不重复插行 */
export const updatePendingOrder = async (orderId: number, data: CreateOrderInput): Promise<boolean> => {
  const { fields, params } = orderDraftFields(data);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE orders SET ${fields.join(', ')}
      WHERE id = ? AND status = 'pending'`,
    [...params, orderId]
  );
  return result.affectedRows > 0;
};

/** 卖家确认：把待确认订单原子地转为已确认，并把最新报价/交付信息写回 */
export const confirmPendingOrder = async (orderId: number, data: CreateOrderInput): Promise<boolean> => {
  const { fields, params } = orderDraftFields(data);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE orders SET ${fields.join(', ')}, status = 'confirmed', confirmed_at = NOW()
      WHERE id = ? AND status = 'pending'`,
    [...params, orderId]
  );
  return result.affectedRows > 0;
};

/** 一个商品被确认后，其余买家的待确认请求自动关闭 */
export const cancelOtherPendingOrders = async (productId: number, exceptOrderId: number): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE orders SET status = 'cancelled', cancelled_at = NOW()
      WHERE product_id = ? AND status = 'pending' AND id <> ?`,
    [productId, exceptOrderId]
  );
  return result.affectedRows;
};

/**
 * 根据ID获取订单
 */
export const getOrderById = async (orderId: number): Promise<Order | null> => {
  const [rows] = await pool.query<Order[]>(
    `SELECT o.*,
            p.title as product_title,
            p.images as product_image,
            u_buyer.username as buyer_name,
            u_buyer.avatar as buyer_avatar,
            u_seller.username as seller_name,
            u_seller.avatar as seller_avatar,
            COALESCE(NULLIF(o.address_name, ''), addr.name) as address_name,
            COALESCE(NULLIF(o.address_phone, ''), addr.phone) as address_phone,
            COALESCE(
              NULLIF(o.address_full, ''),
              CONCAT_WS(' ', addr.province, addr.city, addr.district, addr.detail)
            ) as address_full,
            CASE
              WHEN COALESCE(o.address_full, '') = ''
               AND COALESCE(o.address_name, '') = ''
               AND COALESCE(addr.name, '') = ''
              THEN NULL
              ELSE CONCAT(
                COALESCE(
                  NULLIF(o.address_full, ''),
                  CONCAT_WS(' ', addr.province, addr.city, addr.district, addr.detail)
                ),
                ' (', COALESCE(NULLIF(o.address_name, ''), addr.name, ''), ' ',
                COALESCE(NULLIF(o.address_phone, ''), addr.phone, ''), ')'
              )
            END as address_detail
     FROM orders o
     LEFT JOIN products p ON o.product_id = p.id
     LEFT JOIN users u_buyer ON o.buyer_id = u_buyer.id
     LEFT JOIN users u_seller ON o.seller_id = u_seller.id
     LEFT JOIN user_addresses addr ON o.address_id = addr.id
     WHERE o.id = ?`,
    [orderId]
  );

  if (rows.length > 0) {
    const order = rows[0];
    // 解析商品图片
    if (order.product_image) {
      const images = typeof order.product_image === 'string' 
        ? JSON.parse(order.product_image) 
        : order.product_image;
      order.product_image = images && images.length > 0 ? images[0] : null;
    }
    order.dispute = await DisputeModel.getOrderDispute(orderId);
    order.evidence = await listOrderEvidence(orderId);
    return order;
  }

  return null;
};

/**
 * 获取用户的订单列表（买家或卖家）
 */
export const getUserOrders = async (
  userId: number,
  role: 'buyer' | 'seller' = 'buyer'
): Promise<Order[]> => {
  const userField = role === 'buyer' ? 'buyer_id' : 'seller_id';
  
  const [rows] = await pool.query<Order[]>(
    `SELECT o.*,
            p.title as product_title,
            p.images as product_image,
            u_buyer.username as buyer_name,
            u_buyer.avatar as buyer_avatar,
            u_seller.username as seller_name,
            u_seller.avatar as seller_avatar,
            d.id as dispute_id, d.status as dispute_status
     FROM orders o
     LEFT JOIN products p ON o.product_id = p.id
     LEFT JOIN users u_buyer ON o.buyer_id = u_buyer.id
     LEFT JOIN users u_seller ON o.seller_id = u_seller.id
     LEFT JOIN order_disputes d ON d.order_id = o.id
     WHERE o.${userField} = ?
     ORDER BY o.created_at DESC`,
    [userId]
  );

  // 解析每个订单的商品图片
  return rows.map(order => {
    if (order.product_image) {
      const images = typeof order.product_image === 'string' 
        ? JSON.parse(order.product_image) 
        : order.product_image;
      order.product_image = images && images.length > 0 ? images[0] : null;
    }
    return order;
  });
};

/**
 * 更新订单状态
 */
export const updateOrderStatus = async (
  orderId: number,
  status: OrderStatus
): Promise<boolean> => {
  const statusTimeMap: { [key: string]: string } = {
    'confirmed': 'confirmed_at',
    'shipped': 'shipped_at',
    'completed': 'completed_at'
  };

  const statusTimeField = statusTimeMap[status];

  const [result] = statusTimeField
    ? await pool.query<ResultSetHeader>(
        `UPDATE orders SET status = ?, ${statusTimeField} = NOW() WHERE id = ?`,
        [status, orderId]
      )
    : await pool.query<ResultSetHeader>(
        'UPDATE orders SET status = ? WHERE id = ?',
        [status, orderId]
      );

  return result.affectedRows > 0;
};

/**
 * 取消订单
 */
export const cancelOrder = async (orderId: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE orders SET status = ?, cancelled_at = NOW() WHERE id = ?',
    ['cancelled', orderId]
  );
  return result.affectedRows > 0;
};

/**
 * 买家确认线下交易风险告知（只记录首次确认时间，不可撤销）。
 */
export const ackOrderRisk = async (orderId: number, buyerId: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE orders SET risk_ack_at = NOW()
      WHERE id = ? AND buyer_id = ? AND risk_ack_at IS NULL AND status != 'cancelled'`,
    [orderId, buyerId]
  );
  if (result.affectedRows > 0) return true;
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT 1 FROM orders WHERE id = ? AND buyer_id = ? AND risk_ack_at IS NOT NULL',
    [orderId, buyerId]
  );
  return rows.length > 0;
};

/**
 * 软删除超过N天的已完成订单，并返回受影响订单(用于清理图片)
 * 存在未结案纠纷（含申诉期）的订单不清理，保留证据链。
 */
export const findCompletedOrdersBefore = async (days: number): Promise<Order[]> => {
  const [rows] = await pool.query<Order[]>(
    `SELECT o.*, p.images as product_image
     FROM orders o
     LEFT JOIN products p ON o.product_id = p.id
     WHERE o.status = 'completed' AND o.completed_at IS NOT NULL AND o.completed_at < DATE_SUB(NOW(), INTERVAL ? DAY)
       AND NOT EXISTS (
         SELECT 1 FROM order_disputes d
          WHERE d.order_id = o.id AND d.status IN ('open','processing','resolved','rejected')
       )`,
    [days]
  );
  return rows;
};

export const hardDeleteOrders = async (orderIds: number[]): Promise<void> => {
  if (!orderIds.length) return;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // 删除关联消息、会话由外键或应用层处理，此处仅删除订单本身
    await connection.query('DELETE FROM orders WHERE id IN (' + orderIds.map(() => '?').join(',') + ')', orderIds);
    await connection.commit();
  } catch (e) {
    await connection.rollback();
    throw e;
  } finally {
    connection.release();
  }
};

/**
 * 同一商品是否还有其他进行中的订单。
 * 取消订单时只有不存在其他进行中订单，才把商品恢复为可售。
 */
export const hasActiveOrdersForProduct = async (
  productId: number,
  excludeOrderId: number
): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1
       FROM orders
      WHERE product_id = ?
        AND id <> ?
        AND status IN ('pending', 'confirmed', 'paid', 'shipped')
      LIMIT 1`,
    [productId, excludeOrderId]
  );
  return rows.length > 0;
};


/* ===== 交易凭证（只增不删，每单最多6张） ===== */

export interface OrderEvidenceRow extends RowDataPacket {
  id: number;
  order_id: number;
  uploader_id: number;
  image_url: string;
  note: string | null;
  created_at: Date;
  uploader_name?: string;
}

export const listOrderEvidence = async (orderId: number): Promise<OrderEvidenceRow[]> => {
  const [rows] = await pool.query<OrderEvidenceRow[]>(
    `SELECT e.*, u.username AS uploader_name
       FROM order_evidence e
       LEFT JOIN users u ON u.id = e.uploader_id
      WHERE e.order_id = ?
      ORDER BY e.id ASC`,
    [orderId]
  );
  return rows;
};

/** 追加凭证：事务内计数，超过 6 张拒绝；不提供删除入口 */
export const addOrderEvidence = async (
  orderId: number,
  uploaderId: number,
  imageUrl: string,
  note: string | null
): Promise<{ ok: boolean; reason?: 'limit' }> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM order_evidence WHERE order_id = ? FOR UPDATE',
      [orderId]
    );
    if (Number(rows[0]?.cnt || 0) >= 6) {
      await conn.rollback();
      return { ok: false, reason: 'limit' };
    }
    await conn.query(
      'INSERT INTO order_evidence (order_id, uploader_id, image_url, note) VALUES (?, ?, ?, ?)',
      [orderId, uploaderId, imageUrl, note]
    );
    await conn.commit();
    return { ok: true };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

/* ===== 双向确认（买家收货 + 卖家交付） ===== */

/**
 * 记录一方确认；双方都确认时订单落 completed 并返回 completed=true。
 * 只允许 confirmed/shipped 状态确认；重复确认幂等返回 already。
 */
export const confirmHandover = async (
  orderId: number,
  role: 'buyer' | 'seller'
): Promise<{ completed: boolean; already: boolean }> => {
  const field = role === 'buyer' ? 'buyer_received_at' : 'seller_delivered_at';
  const other = role === 'buyer' ? 'seller_delivered_at' : 'buyer_received_at';
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket[]>(
      'SELECT status, buyer_received_at, seller_delivered_at FROM orders WHERE id = ? FOR UPDATE',
      [orderId]
    );
    const row = rows[0];
    if (!row || !['confirmed', 'shipped'].includes(row.status)) {
      await conn.rollback();
      return { completed: false, already: true };
    }
    if (row[field]) {
      await conn.rollback();
      return { completed: false, already: true };
    }
    const bothReady = !!row[other];
    if (bothReady) {
      await conn.query(
        `UPDATE orders SET ${field} = NOW(), status = 'completed', completed_at = NOW(), handover_alert_at = NULL WHERE id = ?`,
        [orderId]
      );
    } else {
      await conn.query(`UPDATE orders SET ${field} = NOW() WHERE id = ?`, [orderId]);
    }
    await conn.commit();
    return { completed: bothReady, already: false };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

/** 单方确认超时且对方无响应的订单（提醒管理员，不自动完成） */
export const findHandoverStale = async (hours: number): Promise<Order[]> => {
  const [rows] = await pool.query<Order[]>(
    `SELECT o.*, p.title AS product_title,
            u_buyer.username AS buyer_name, u_seller.username AS seller_name
       FROM orders o
       LEFT JOIN products p ON p.id = o.product_id
       LEFT JOIN users u_buyer ON u_buyer.id = o.buyer_id
       LEFT JOIN users u_seller ON u_seller.id = o.seller_id
      WHERE o.status IN ('confirmed','shipped')
        AND o.handover_alert_at IS NULL
        AND (
          (o.buyer_received_at IS NOT NULL AND o.seller_delivered_at IS NULL
           AND o.buyer_received_at <= DATE_SUB(NOW(), INTERVAL ? HOUR))
          OR
          (o.seller_delivered_at IS NOT NULL AND o.buyer_received_at IS NULL
           AND o.seller_delivered_at <= DATE_SUB(NOW(), INTERVAL ? HOUR))
        )
        AND NOT EXISTS (
          SELECT 1 FROM order_disputes d
           WHERE d.order_id = o.id AND d.status IN ('open','processing','resolved','rejected')
        )
      LIMIT 50`,
    [hours, hours]
  );
  return rows;
};

export const markHandoverAlerted = async (orderId: number): Promise<void> => {
  await pool.query('UPDATE orders SET handover_alert_at = NOW() WHERE id = ?', [orderId]);
};
