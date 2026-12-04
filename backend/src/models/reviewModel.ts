import pool from '../config/database';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

/** 订单完成后的评价窗口（天）；互评即可见，未互评则窗口结束后公开 */
export const REVIEW_WINDOW_DAYS = 3;
export const REVIEW_WINDOW_MS = REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export interface Review extends RowDataPacket {
  id: number;
  order_id: number;
  reviewer_id: number;
  reviewee_id: number;
  rating: number;
  content?: string | null;
  created_at: Date;
  reviewer_name?: string;
  reviewer_avatar?: string;
  completed_at?: Date | null;
  mutual_review?: number | boolean;
}

export interface ReviewWindowState {
  /** 订单完成时间是否有效 */
  started: boolean;
  /** 是否仍在 3 天评价窗口内 */
  window_open: boolean;
  /** 当前用户是否还能提交评价（需结合是否已评价） */
  can_submit: boolean;
  /** 是否已互相评价 */
  mutual: boolean;
  /** 评价内容是否可见：双方已互评，或评价窗口已结束 */
  revealed: boolean;
  /** 评价截止时间（订单完成 + 3 天） */
  deadline_at: string | null;
  /** 评价内容可见时间（订单完成 + 3 天） */
  reveal_at: string | null;
}

const toTime = (value?: Date | string | null): number | null => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

/** 订单完成满 3 天：评价窗口关闭；互评在窗口内即可见，未互评则窗口结束后公开 */
export const getReviewTimes = (completedAt?: Date | string | null) => {
  const start = toTime(completedAt);
  if (start === null) return { started: false, deadline: null, reveal: null };
  return {
    started: true,
    deadline: start + REVIEW_WINDOW_MS,
    reveal: start + REVIEW_WINDOW_MS,
  };
};

export const getReviewWindowState = (
  completedAt: Date | string | null | undefined,
  mutual: boolean,
  now = Date.now()
): ReviewWindowState => {
  const { started, deadline, reveal } = getReviewTimes(completedAt);
  const windowOpen = started && deadline !== null && now <= deadline;
  // 互评完成即可互相查看；未互评则等到窗口结束后公开
  const revealed = Boolean(mutual) || (started && reveal !== null && now >= reveal);
  return {
    started,
    window_open: Boolean(windowOpen),
    can_submit: Boolean(windowOpen),
    mutual,
    revealed: Boolean(revealed),
    deadline_at: deadline === null ? null : new Date(deadline).toISOString(),
    reveal_at: reveal === null ? null : new Date(reveal).toISOString(),
  };
};

export const getOrderReviews = async (orderId: number): Promise<Review[]> => {
  const [rows] = await pool.query<Review[]>(
    `SELECT r.*, u.username as reviewer_name, u.avatar as reviewer_avatar,
            o.completed_at,
            EXISTS (
              SELECT 1 FROM reviews rc
               WHERE rc.order_id = r.order_id
                 AND rc.reviewer_id = r.reviewee_id
                 AND rc.reviewee_id = r.reviewer_id
            ) AS mutual_review
       FROM reviews r
       LEFT JOIN users u ON r.reviewer_id = u.id
       LEFT JOIN orders o ON r.order_id = o.id
      WHERE r.order_id = ?
      ORDER BY r.created_at ASC`,
    [orderId]
  );
  return rows;
};

export const createReview = async (
  orderId: number,
  reviewerId: number,
  revieweeId: number,
  rating: number,
  content?: string
): Promise<number> => {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO reviews (order_id, reviewer_id, reviewee_id, rating, content)
     VALUES (?, ?, ?, ?, ?)`,
    [orderId, reviewerId, revieweeId, rating, content ?? null]
  );
  return result.insertId;
};

/**
 * 卖家均分只统计满 3 天、已公开的评价，与公开评价墙口径保持一致。
 * 未到可见时间的评价不参与均分，避免「墙上看不到、分数却已经变了」。
 */
export const getUserRating = async (
  userId: number
): Promise<{ rating_avg: number | null; rating_count: number }> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ROUND(AVG(r.rating), 1) as rating_avg, COUNT(*) as rating_count
       FROM reviews r
       JOIN orders o ON o.id = r.order_id
      WHERE r.reviewee_id = ?
        AND o.status = 'completed'
        AND o.completed_at IS NOT NULL
        AND o.completed_at <= DATE_SUB(NOW(), INTERVAL 3 DAY)`,
    [userId]
  );
  return {
    rating_avg: rows[0]?.rating_avg ?? null,
    rating_count: Number(rows[0]?.rating_count ?? 0)
  };
};

/**
 * 某个用户「收到」的评价列表（评价墙）
 * 订单完成满 3 天后，已提交的评价均进入公开列表；是否互评不影响公开。
 */
/** 当前用户已收到、但尚未到公开时间的评价数量（仅本人可见） */
export const getPendingReviewCount = async (userId: number): Promise<number> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total
       FROM reviews r
       JOIN orders o ON r.order_id = o.id
      WHERE r.reviewee_id = ?
        AND o.status = 'completed'
        AND o.completed_at IS NOT NULL
        AND o.completed_at > DATE_SUB(NOW(), INTERVAL 3 DAY)
        AND NOT EXISTS (
          SELECT 1 FROM reviews r2
           WHERE r2.order_id = r.order_id
             AND r2.reviewer_id = r.reviewee_id
             AND r2.reviewee_id = r.reviewer_id
        )`,
    [userId]
  );
  return Number(rows[0]?.total || 0);
};

export const getUserReviews = async (
  userId: number,
  limit = 20,
  offset = 0
): Promise<Review[]> => {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const [rows] = await pool.query<Review[]>(
    `SELECT r.id, r.order_id, r.reviewer_id, r.reviewee_id, r.rating, r.content, r.created_at,
            u.username as reviewer_name, u.avatar as reviewer_avatar,
            o.product_id as product_id, p.title as product_title
       FROM reviews r
       JOIN orders o ON r.order_id = o.id
       LEFT JOIN users u ON r.reviewer_id = u.id
       LEFT JOIN products p ON o.product_id = p.id
      WHERE r.reviewee_id = ?
        AND o.status = 'completed'
        AND o.completed_at IS NOT NULL
        AND o.completed_at <= DATE_SUB(NOW(), INTERVAL 3 DAY)
      ORDER BY r.created_at DESC
      LIMIT ? OFFSET ?`,
    [userId, safeLimit, safeOffset]
  );
  return rows;
};
