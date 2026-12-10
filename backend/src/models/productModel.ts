import pool from '../config/database';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

export interface Product {
  id: number;
  title: string;
  description: string;
  price: number;
  condition: 'new' | 'like-new' | 'good' | 'fair' | 'poor';
  category: string;
  images: string[];
  seller_id: number;
  status: 'available' | 'sold' | 'reserved' | 'removed' | 'frozen';
  created_at: Date;
  updated_at: Date;
  // 浏览计数（详情页访问时原子自增）
  view_count?: number;
  // 关联信息
  seller_name?: string;
  seller_avatar?: string;
  seller_rating?: number | null;
  seller_review_count?: number;
}

export interface ProductWithSeller extends Product {
  seller_name: string;
  seller_avatar: string;
  seller_rating?: number | null;
  seller_review_count?: number;
  seller_phone_bound?: boolean;
  hidden_due_to_no_phone?: boolean;
}

/** 对外公开展示商品的卖家合规条件：账号状态正常（手机号绑定只做系统提醒，不再限制商品可见性） */
const SELLER_PUBLIC_VISIBLE_SQL = "u.status = 'active'";

export const getAllProducts = async (
  category?: string,
  status: string = 'available',
  limit: number = 20,
  offset: number = 0,
  search?: string,
  sellerId?: number,
  shuffleSeed?: string
): Promise<ProductWithSeller[]> => {
  let query = `
    SELECT 
      p.*,
      u.username as seller_name,
      u.avatar as seller_avatar,
      COALESCE(COUNT(DISTINCT f.id), 0) as favorite_count,
      ${search ? `
      CASE 
        WHEN p.title LIKE ? THEN 3
        WHEN p.title LIKE ? THEN 2
        WHEN p.category LIKE ? THEN 1
        WHEN p.description LIKE ? THEN 1
        ELSE 0
      END as relevance
      ` : '0 as relevance'}
    FROM products p
    LEFT JOIN users u ON p.seller_id = u.id
    LEFT JOIN favorites f ON p.id = f.product_id
    WHERE ${SELLER_PUBLIC_VISIBLE_SQL} AND p.admin_hidden = 0
  `;
  
  const params: any[] = [];
  
  // 添加搜索相关度参数
  if (search) {
    const exactMatch = search;
    const startMatch = `${search}%`;
    const containsMatch = `%${search}%`;
    params.push(exactMatch, startMatch, containsMatch, containsMatch);
  }
  
  // 状态过滤（如果status为空或'all'，则不过滤状态）
  if (status && status !== 'all' && status !== '') {
    query += ' AND p.status = ?';
    params.push(status);
  } else {
    // 未指定状态时隐藏「已下架」（管理后台 removed），避免全站列表/搜索露出
    query += " AND p.status != 'removed'";
  }
  
  // 模糊搜索条件（含分类名：让搜索页「按分类浏览」磁贴直接可搜）
  if (search) {
    query += ' AND (p.title LIKE ? OR p.description LIKE ? OR p.category LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  
  if (category && category !== 'all') {
    query += ' AND p.category = ?';
    params.push(category);
  }
  
  // 按卖家ID过滤
  if (sellerId) {
    query += ' AND p.seller_id = ?';
    params.push(sellerId);
  }
  
  // 添加 GROUP BY 子句
  query += ' GROUP BY p.id';
  
  // 排序：搜索按相关度；首页传稳定 seed 做随机顺序，翻页/切分类时顺序不漂移
  if (shuffleSeed && !search) {
    // 不用 MD5/RAND 等数据库函数：当前 MySQL 构建未提供 MD5，且需保证分页稳定。
    // 把 seed 折叠成一对整数，对 id 做取模置换，同一 seed 每次查询顺序完全一致。
    let hash = 2166136261;
    for (let i = 0; i < shuffleSeed.length; i += 1) {
      hash = Math.imul(hash ^ shuffleSeed.charCodeAt(i), 16777619);
    }
    const multiplier = (Math.abs(hash) % 2147483646) + 1;
    const offsetKey = Math.abs(Math.imul(hash, 2654435761)) % 2147483647;
    query += ' ORDER BY ((p.id * ? + ?) % 2147483647) ASC, p.id ASC LIMIT ? OFFSET ?';
    params.push(multiplier, offsetKey);
  } else if (search) {
    query += ' ORDER BY relevance DESC, p.created_at DESC LIMIT ? OFFSET ?';
  } else {
    query += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?';
  }
  params.push(limit, offset);
  
  const [rows] = await pool.query<RowDataPacket[]>(query, params);
  
  // 解析 JSON 字段
  return rows.map(row => ({
    ...row,
    images: typeof row.images === 'string' ? JSON.parse(row.images) : row.images
  })) as ProductWithSeller[];
};

export const getProductById = async (
  id: number,
  options?: { includeUnboundSeller?: boolean; includeHidden?: boolean }
): Promise<ProductWithSeller | null> => {
  const visibilityClause = options?.includeUnboundSeller
    ? ''
    : ` AND ${SELLER_PUBLIC_VISIBLE_SQL}`;
  // 被管理员隐藏的商品对外一律 404；仅卖家本人与管理员预览时放行
  const hiddenClause = options?.includeHidden ? '' : ' AND p.admin_hidden = 0';
  const [rows] = await pool.query<RowDataPacket[]>(
    `
    SELECT 
      p.*,
      u.username as seller_name,
      u.avatar as seller_avatar,
      (${SELLER_PUBLIC_VISIBLE_SQL}) as seller_phone_bound,
      COALESCE(COUNT(DISTINCT f.id), 0) as favorite_count,
      (SELECT ROUND(AVG(rr.rating), 1)
         FROM reviews rr
         JOIN orders ro ON ro.id = rr.order_id
        WHERE rr.reviewee_id = p.seller_id
          AND ro.status = 'completed'
          AND ro.completed_at IS NOT NULL
          AND ro.completed_at <= DATE_SUB(NOW(), INTERVAL 3 DAY)) as seller_rating,
      (SELECT COUNT(*)
         FROM reviews rr
         JOIN orders ro ON ro.id = rr.order_id
        WHERE rr.reviewee_id = p.seller_id
          AND ro.status = 'completed'
          AND ro.completed_at IS NOT NULL
          AND ro.completed_at <= DATE_SUB(NOW(), INTERVAL 3 DAY)) as seller_review_count
    FROM products p
    LEFT JOIN users u ON p.seller_id = u.id
    LEFT JOIN favorites f ON p.id = f.product_id
    WHERE p.id = ? AND p.status != 'removed'${hiddenClause}${visibilityClause}
    GROUP BY p.id
    `,
    [id]
  );
  
  if (rows.length === 0) return null;
  
  const product = rows[0];
  const sellerPhoneBound = Boolean(product.seller_phone_bound);
  return {
    ...product,
    seller_phone_bound: sellerPhoneBound,
    hidden_due_to_no_phone: !sellerPhoneBound,
    images: typeof product.images === 'string' ? JSON.parse(product.images) : product.images
  } as ProductWithSeller;
};

/**
 * 浏览计数原子自增。返回自增后的最新值，供详情页即时回显。
 */
export const incrementViewCount = async (id: number): Promise<number | null> => {
  const [result] = await pool.query<ResultSetHeader>(
    'UPDATE products SET view_count = view_count + 1 WHERE id = ?',
    [id]
  );
  if (result.affectedRows === 0) return null;
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT view_count FROM products WHERE id = ?',
    [id]
  );
  return rows.length > 0 ? Number(rows[0].view_count) : null;
};

export const createProduct = async (productData: {
  title: string;
  description: string;
  price: number;
  condition: string;
  category: string;
  images: string[];
  seller_id: number;
}): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO products (title, description, price, \`condition\`, category, images, seller_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      productData.title,
      productData.description,
      productData.price,
      productData.condition,
      productData.category,
      JSON.stringify(productData.images),
      productData.seller_id
    ]
  );
  return result.insertId;
};

/** 卖家视角读取自己商品的状态、类目与隐藏标记，编辑/改状态的守卫共用一次查询 */
export const getProductOwnedState = async (
  id: number,
  sellerId: number
): Promise<{ status: string; category: string; admin_hidden: number } | null> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT status, category, admin_hidden FROM products WHERE id = ? AND seller_id = ? LIMIT 1',
    [id, sellerId]
  );
  if (!rows.length) return null;
  return {
    status: String(rows[0].status),
    category: String(rows[0].category || ''),
    admin_hidden: Number(rows[0].admin_hidden || 0)
  };
};

export const updateProductStatus = async (
  id: number,
  status: 'available' | 'sold' | 'reserved',
  sellerId?: number,
  fromStatus?: string
): Promise<boolean> => {
  const conditions = ['id = ?'];
  const params: any[] = [status, id];
  if (sellerId !== undefined) {
    conditions.push('seller_id = ?');
    params.push(sellerId);
  }
  if (fromStatus) {
    conditions.push('status = ?');
    params.push(fromStatus);
  }
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET status = ? WHERE ${conditions.join(' AND ')}`,
    params
  );
  return result.affectedRows > 0;
};

/**
 * 仅当商品仍为 available 时原子地标记为 reserved。
 * 返回 false 表示已被其他请求抢先下单。
 */
export const reserveProduct = async (id: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET status = 'reserved' WHERE id = ? AND status = 'available'`,
    [id]
  );
  return result.affectedRows > 0;
};

/**
 * 订单完成后把预留商品落为已售。
 */
export const finalizeProductSold = async (id: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET status = 'sold' WHERE id = ? AND status IN ('reserved', 'available')`,
    [id]
  );
  return result.affectedRows > 0;
};

/**
 * 取消订单时仅释放仍在预留中的商品，不影响已售商品。
 */
export const releaseProductReservation = async (id: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET status = 'available' WHERE id = ? AND status = 'reserved'`,
    [id]
  );
  return result.affectedRows > 0;
};

/**
 * 商品是否已有订单。有订单的商品禁止物理删除，避免订单历史被级联删除。
 */
export const hasOrdersForProduct = async (id: number): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT 1 FROM orders WHERE product_id = ? LIMIT 1',
    [id]
  );
  return rows.length > 0;
};

// 更新商品基础信息（标题、价格、描述、类别、成色、状态、图片）
export const updateProduct = async (
  id: number,
  data: {
    title?: string;
    price?: number;
    description?: string;
    category?: string;
    condition?: string;
    status?: 'available' | 'sold' | 'reserved';
    images?: string[];
  },
  sellerId?: number,
  fromStatus?: string
): Promise<boolean> => {
  const fields: string[] = [];
  const params: any[] = [];

  if (data.title !== undefined) { fields.push('title = ?'); params.push(data.title); }
  if (data.price !== undefined) { fields.push('price = ?'); params.push(data.price); }
  if (data.description !== undefined) { fields.push('description = ?'); params.push(data.description); }
  if (data.category !== undefined) { fields.push('category = ?'); params.push(data.category); }
  if (data.condition !== undefined) { fields.push('`condition` = ?'); params.push(data.condition); }
  if (data.status !== undefined) { fields.push('status = ?'); params.push(data.status); }
  if (data.images !== undefined) { fields.push('images = ?'); params.push(JSON.stringify(data.images)); }

  if (fields.length === 0) {
    return false;
  }

  let where = sellerId !== undefined ? 'WHERE id = ? AND seller_id = ?' : 'WHERE id = ?';
  const whereParams = sellerId !== undefined ? [...params, id, sellerId] : [...params, id];
  // 改状态时带上原状态条件，避免与下单/售出并发时把已售商品改回在售
  if (data.status !== undefined && fromStatus) {
    where += ' AND status = ?';
    whereParams.push(fromStatus);
  }
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE products SET ${fields.join(', ')} ${where}`,
    whereParams
  );
  return result.affectedRows > 0;
};

export const deleteProduct = async (id: number, sellerId?: number): Promise<boolean> => {
  const [result] = await pool.query<ResultSetHeader>(
    sellerId !== undefined
      ? 'DELETE FROM products WHERE id = ? AND seller_id = ?'
      : 'DELETE FROM products WHERE id = ?',
    sellerId !== undefined ? [id, sellerId] : [id]
  );
  return result.affectedRows > 0;
};

// 获取用户发布的商品（个人中心“我的发布”，含未绑定手机号状态标记）
export const getUserProducts = async (
  userId: number,
  status?: string,
  limit: number = 20,
  offset: number = 0
): Promise<ProductWithSeller[]> => {
  let query = `
    SELECT 
      p.*,
      u.username as seller_name,
      u.avatar as seller_avatar,
      (${SELLER_PUBLIC_VISIBLE_SQL}) as seller_phone_bound
    FROM products p
    LEFT JOIN users u ON p.seller_id = u.id
    WHERE p.seller_id = ?
  `;
  
  const params: any[] = [userId];
  
  if (status && status !== 'all') {
    query += ' AND p.status = ?';
    params.push(status);
  }
  
  query += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  
  const [rows] = await pool.query<RowDataPacket[]>(query, params);
  
  return rows.map(row => {
    const sellerPhoneBound = Boolean(row.seller_phone_bound);
    return {
      ...row,
      seller_phone_bound: sellerPhoneBound,
      hidden_due_to_no_phone: !sellerPhoneBound,
      images: typeof row.images === 'string' ? JSON.parse(row.images) : row.images
    };
  }) as ProductWithSeller[];
};
