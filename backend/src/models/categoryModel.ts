import pool from '../config/database';
import { RowDataPacket } from 'mysql2';

export interface Category {
  id: number;
  name: string;
  icon: string;
  sort_order: number;
  is_active: number;
  created_at: Date;
}

/** 前台口径：只返回启用中的类目（停用的类目不再出现在发布页与分类筛选） */
export const getAllCategories = async (): Promise<Category[]> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC'
  );
  return rows as Category[];
};

export const getCategoryById = async (id: number): Promise<Category | null> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM categories WHERE id = ?',
    [id]
  );
  return rows.length > 0 ? (rows[0] as Category) : null;
};

/** 发布/编辑口径：类目必须存在且处于启用状态，停用类目不能再被选中 */
export const findActiveCategoryByName = async (name: string): Promise<Category | null> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM categories WHERE name = ? AND is_active = 1 LIMIT 1',
    [name]
  );
  return rows.length > 0 ? (rows[0] as Category) : null;
};
