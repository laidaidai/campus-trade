import pool from '../config/database';

export interface User {
  id?: number;
  username: string;
  email: string;
  password: string;
  avatar?: string | null;
  phone?: string | null;
  role?: 'user' | 'admin' | 'super_admin' | 'moderator';
  status?: 'active' | 'banned' | 'deactivated';
  phone_deadline?: Date | null;
  phone_reminded_at?: Date | null;
  deactivated_at?: Date | null;
  deactivated_reason?: string | null;
  register_ip?: string | null;
  device_fingerprint?: string | null;
  normalized_email?: string | null;
  must_change_password?: number | boolean;
  ban_until?: Date | null;
  ban_reason?: string | null;
  mute_until?: Date | null;
  mute_reason?: string | null;
  publish_ban_until?: Date | null;
  publish_ban_reason?: string | null;
  created_at?: Date;
  updated_at?: Date;
}

export class UserModel {
  static async create(
    user: Omit<User, 'id' | 'created_at' | 'updated_at'>
  ): Promise<number> {
    const {
      username,
      email,
      password,
      avatar,
      phone,
      register_ip,
      device_fingerprint,
      normalized_email,
    } = user;
    try {
      const [result] = await pool.execute(
        `INSERT INTO users
          (username, email, password, avatar, phone, register_ip, device_fingerprint, normalized_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          username,
          email,
          password,
          avatar || null,
          phone || null,
          register_ip || null,
          device_fingerprint || null,
          normalized_email || null,
        ]
      );
      return (result as any).insertId;
    } catch (error: any) {
      console.error('用户创建失败:', {
        username,
        email,
        error: {
          code: error.code,
          errno: error.errno,
          sqlState: error.sqlState,
          message: error.message,
          sql: error.sql
        }
      });
      throw error; // 重新抛出错误，让控制器处理
    }
  }

  static async findByEmail(email: string): Promise<User | null> {
    const [rows] = await pool.execute(
      'SELECT * FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const users = rows as User[];
    return users.length > 0 ? users[0] : null;
  }

  static async findByNormalizedEmail(normalizedEmail: string): Promise<User | null> {
    const [rows] = await pool.execute(
      `SELECT * FROM users WHERE normalized_email = ? AND status != 'deactivated' LIMIT 1`,
      [normalizedEmail]
    );
    const users = rows as User[];
    return users.length > 0 ? users[0] : null;
  }

  static async findByPhone(phone: string): Promise<User | null> {
    const [rows] = await pool.execute(
      `SELECT * FROM users WHERE phone = ? AND status != 'deactivated' LIMIT 1`,
      [phone]
    );
    const users = rows as User[];
    return users.length > 0 ? users[0] : null;
  }

  static async findById(id: number): Promise<User | null> {
    const [rows] = await pool.execute(
      `SELECT id, username, email, avatar, phone, role, status,
              phone_deadline, phone_reminded_at, deactivated_at, deactivated_reason,
              ban_until, ban_reason, mute_until, mute_reason,
              publish_ban_until, publish_ban_reason,
              must_change_password, created_at
         FROM users
        WHERE id = ?`,
      [id]
    );
    const users = rows as User[];
    return users.length > 0 ? users[0] : null;
  }

  static async findAll(): Promise<User[]> {
    const [rows] = await pool.execute(
      'SELECT id, username, email, avatar, phone, role, status, phone_deadline, created_at FROM users'
    );
    return rows as User[];
  }

  static async findByUsername(username: string): Promise<User | null> {
    const [rows] = await pool.execute(
      'SELECT * FROM users WHERE username = ? LIMIT 1',
      [username]
    );
    const users = rows as User[];
    return users.length > 0 ? users[0] : null;
  }

  static async updateProfile(
    id: number,
    updates: Partial<Pick<User, 'username' | 'email' | 'avatar' | 'phone' | 'normalized_email'>>
  ): Promise<boolean> {
    const fields: string[] = [];
    const values: any[] = [];

    if (updates.username) {
      fields.push('username = ?');
      values.push(updates.username);
    }
    if (updates.email) {
      fields.push('email = ?');
      values.push(updates.email);
    }
    if (updates.normalized_email) {
      fields.push('normalized_email = ?');
      values.push(updates.normalized_email);
    }
    if (updates.avatar !== undefined) {
      fields.push('avatar = ?');
      values.push(updates.avatar);
    }
    if (updates.phone !== undefined) {
      fields.push('phone = ?');
      values.push(updates.phone);
      if (updates.phone) {
        fields.push('phone_deadline = NULL', 'phone_reminded_at = NULL');
      }
    }

    if (fields.length === 0) return false;

    values.push(id);
    const [result] = await pool.execute(
      `UPDATE users SET ${fields.join(', ')} WHERE id = ?`,
      values
    );
    return (result as any).affectedRows > 0;
  }

  static async updatePassword(id: number, hashedPassword: string, mustChange = false): Promise<boolean> {
    const [result] = await pool.execute(
      'UPDATE users SET password = ?, must_change_password = ? WHERE id = ?',
      [hashedPassword, mustChange ? 1 : 0, id]
    );
    return (result as any).affectedRows > 0;
  }
}