import pool from './database';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { normalizeEmailForDedup } from '../utils/antiAbuse';

/**
 * 幂等补齐运行所需的结构与历史数据。
 *
 * 项目没有独立的 migration 目录，这里集中处理少量必要的结构升级，
 * 避免新代码在旧数据库上直接报 Unknown column。
 */
const addColumnIfMissing = async (
  table: string,
  column: string,
  definition: string
): Promise<void> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );

  if (rows.length === 0) {
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN ${definition}`);
    console.log(`✅ ${table}.${column} 已补齐`);
  }
};

const addIndexIfMissing = async (
  table: string,
  indexName: string,
  columnsSql: string
): Promise<void> => {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT INDEX_NAME
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  if (rows.length === 0) {
    await pool.query(`ALTER TABLE \`${table}\` ADD KEY \`${indexName}\` (${columnsSql})`);
    console.log(`✅ ${table}.${indexName} 索引已补齐`);
  }
};

export const ensureSchema = async (): Promise<void> => {
  // 订单收货信息快照：地址被删除后，历史订单仍能展示当时的收货信息
  await addColumnIfMissing('orders', 'address_name', 'address_name VARCHAR(50) NULL');
  await addColumnIfMissing('orders', 'address_phone', 'address_phone VARCHAR(20) NULL');
  await addColumnIfMissing('orders', 'address_full', 'address_full VARCHAR(300) NULL');

  // 用户表扩展：支持已注销状态(deactivated)、未填手机号7天倒计时、一人一号防刷指纹、管理员重置统一密码标记
  const [statusColRows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_TYPE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'status'`
  );
  const statusColType = String(statusColRows[0]?.COLUMN_TYPE || '');
  if (statusColType && !statusColType.includes('deactivated')) {
    await pool.query(
      `ALTER TABLE users MODIFY COLUMN status ENUM('active','banned','deactivated') NOT NULL DEFAULT 'active'`
    );
    console.log('✅ users.status 已扩展支持 deactivated');
  }

  // 超级管理员角色：保留 admin 作为普通管理员，super_admin 单独拥有管理员身份授予/撤销权
  const [roleColRows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_TYPE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`
  );
  const roleColType = String(roleColRows[0]?.COLUMN_TYPE || '');
  if (roleColType && !roleColType.includes('super_admin')) {
    await pool.query(
      `ALTER TABLE users MODIFY COLUMN role ENUM('user','admin','super_admin','moderator') NOT NULL DEFAULT 'user'`
    );
    console.log('✅ users.role 已扩展支持 super_admin');
  }

  // 首次升级把用户名 admin 的既有管理员提升为超级管理员；已有超级管理员时不覆盖
  const [superRows] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM users WHERE role = 'super_admin' LIMIT 1`
  );
  if (superRows.length === 0) {
    const [promote] = await pool.query<ResultSetHeader>(
      `UPDATE users SET role = 'super_admin' WHERE username = 'admin' AND role = 'admin' LIMIT 1`
    );
    if (promote.affectedRows > 0) {
      console.log('✅ admin 已设为超级管理员');
    }
  }

  await addColumnIfMissing('users', 'phone_deadline', 'phone_deadline DATETIME NULL');
  await addColumnIfMissing('users', 'phone_reminded_at', 'phone_reminded_at DATETIME NULL');
  await addColumnIfMissing('users', 'deactivated_at', 'deactivated_at DATETIME NULL');
  await addColumnIfMissing('users', 'deactivated_reason', 'deactivated_reason VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'register_ip', 'register_ip VARCHAR(64) NULL');
  await addColumnIfMissing('users', 'device_fingerprint', 'device_fingerprint VARCHAR(128) NULL');
  await addColumnIfMissing('users', 'normalized_email', 'normalized_email VARCHAR(150) NULL');
  await addColumnIfMissing('users', 'must_change_password', 'must_change_password TINYINT(1) NOT NULL DEFAULT 0');

  // 用户处置：封号 / 禁言 / 禁止发布均可带到期时间，NULL 表示永久
  await addColumnIfMissing('users', 'ban_until', 'ban_until DATETIME NULL');
  await addColumnIfMissing('users', 'ban_reason', 'ban_reason VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'mute_until', 'mute_until DATETIME NULL');
  await addColumnIfMissing('users', 'mute_reason', 'mute_reason VARCHAR(255) NULL');
  await addColumnIfMissing('users', 'publish_ban_until', 'publish_ban_until DATETIME NULL');
  await addColumnIfMissing('users', 'publish_ban_reason', 'publish_ban_reason VARCHAR(255) NULL');

  // 类目停用：停用后不再出现在发布页与前台分类筛选，历史商品仍保留类目字符串
  await addColumnIfMissing('categories', 'is_active', 'is_active TINYINT(1) NOT NULL DEFAULT 1');

  // 商品违规隐藏：与交易态解耦，sold/reserved 也能对外隐藏，不影响订单与纠纷凭证
  await addColumnIfMissing('products', 'admin_hidden', 'admin_hidden TINYINT(1) NOT NULL DEFAULT 0');
  await addColumnIfMissing('products', 'admin_hidden_reason', 'admin_hidden_reason VARCHAR(255) NULL');

  // 账号注销连带下架：只标记「因卖家注销被下架」的商品，恢复账号时据此原样复原
  // 管理员手动下架 / 违规隐藏不会置这一位，避免恢复账号把违规处置一并抹掉
  await addColumnIfMissing(
    'products',
    'removed_by_deactivation',
    'removed_by_deactivation TINYINT(1) NOT NULL DEFAULT 0'
  );

  // 历史数据回填：当前仍处于注销状态的账号，名下「已下架」商品视为注销连带下架，
  // 让这些账号恢复时能一并复原商品（管理员手动下架只对存活账号生效，不会误标）
  await pool.query(
    `UPDATE products p
       JOIN users u ON p.seller_id = u.id
        SET p.removed_by_deactivation = 1
      WHERE u.status = 'deactivated' AND p.status = 'removed' AND p.removed_by_deactivation = 0`
  );

  await addIndexIfMissing('users', 'idx_users_phone', 'phone');
  await addIndexIfMissing('users', 'idx_users_norm_email', 'normalized_email');
  await addIndexIfMissing('users', 'idx_users_reg_ip', 'register_ip');
  await addIndexIfMissing('users', 'idx_users_device_fp', 'device_fingerprint');
  await addIndexIfMissing('users', 'idx_users_phone_deadline', 'phone_deadline');
  await addIndexIfMissing('users', 'idx_users_ban_until', 'ban_until');
  await addIndexIfMissing('users', 'idx_users_mute_until', 'mute_until');
  await addIndexIfMissing('users', 'idx_users_publish_ban_until', 'publish_ban_until');

  // 清洗空白手机号为 NULL，避免空字符串干扰未绑定判定
  await pool.query(`UPDATE users SET phone = NULL WHERE phone IS NOT NULL AND TRIM(phone) = ''`);

  // 回填历史用户的 normalized_email
  const [missingNormUsers] = await pool.query<RowDataPacket[]>(
    `SELECT id, email FROM users WHERE normalized_email IS NULL OR TRIM(normalized_email) = ''`
  );
  for (const row of missingNormUsers) {
    const norm = normalizeEmailForDedup(String(row.email || ''));
    if (norm) {
      await pool.query('UPDATE users SET normalized_email = ? WHERE id = ?', [norm, row.id]);
    }
  }

  // 平台安全与运行配置表（统一重置密码、防批量注册阈值、手机号宽限天数等）
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key VARCHAR(64) PRIMARY KEY,
      setting_value VARCHAR(512) NOT NULL,
      updated_by INT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 系统消息与平台公告表
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_notifications (
      id INT PRIMARY KEY AUTO_INCREMENT,
      scope ENUM('broadcast','direct') NOT NULL DEFAULT 'direct',
      user_id INT NULL,
      category VARCHAR(32) NOT NULL DEFAULT 'announcement',
      severity ENUM('info','warning','danger') NOT NULL DEFAULT 'info',
      title VARCHAR(120) NOT NULL,
      content TEXT NOT NULL,
      action_url VARCHAR(255) NULL,
      action_label VARCHAR(40) NULL,
      related_type VARCHAR(32) NULL,
      related_id INT NULL,
      sender_id INT NULL,
      sender_name VARCHAR(50) NOT NULL DEFAULT '校园交易系统',
      is_pinned TINYINT(1) NOT NULL DEFAULT 0,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      read_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_sys_notif_scope_time (scope, created_at),
      KEY idx_sys_notif_user_read (user_id, is_read, created_at),
      KEY idx_sys_notif_category (category)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 广播公告已读记录（每个用户独立记录是否已读）
  await pool.query(`
    CREATE TABLE IF NOT EXISTS system_notification_reads (
      notification_id INT NOT NULL,
      user_id INT NOT NULL,
      read_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (notification_id, user_id),
      KEY idx_sys_read_user (user_id),
      CONSTRAINT fk_sys_read_notif FOREIGN KEY (notification_id) REFERENCES system_notifications(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 上传文件归属表：删除图片时必须能确认“是谁上传的”
  await pool.query(`
    CREATE TABLE IF NOT EXISTS uploaded_files (
      id INT PRIMARY KEY AUTO_INCREMENT,
      filename VARCHAR(255) NOT NULL,
      upload_type VARCHAR(20) NOT NULL DEFAULT 'products',
      user_id INT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_filename_type (filename, upload_type),
      KEY idx_user (user_id),
      CONSTRAINT fk_uploaded_files_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 管理操作审计：后台全部写操作落库，供 /admin/logs 回溯与撤销
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_logs (
      id INT PRIMARY KEY AUTO_INCREMENT,
      admin_id INT NOT NULL,
      admin_name VARCHAR(50) NOT NULL,
      action VARCHAR(50) NOT NULL,
      target_type VARCHAR(20) NOT NULL,
      target_id INT NULL,
      detail VARCHAR(500) NULL,
      prev_state TEXT NULL,
      reverted_at DATETIME NULL,
      reverted_by_name VARCHAR(50) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_admin_logs_time (created_at),
      KEY idx_admin_logs_admin (admin_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  await addColumnIfMissing('admin_logs', 'prev_state', 'prev_state TEXT NULL');
  await addColumnIfMissing('admin_logs', 'reverted_at', 'reverted_at DATETIME NULL');
  await addColumnIfMissing('admin_logs', 'reverted_by_name', 'reverted_by_name VARCHAR(50) NULL');

  // 详情列扩大为 TEXT：长处理原因、快照说明不再被 500 字截断
  const [logDetailCol] = await pool.query<RowDataPacket[]>(
    `SELECT DATA_TYPE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'admin_logs' AND COLUMN_NAME = 'detail'`
  );
  if (String(logDetailCol[0]?.DATA_TYPE || '').toLowerCase() !== 'text') {
    await pool.query('ALTER TABLE admin_logs MODIFY COLUMN detail TEXT NULL');
    console.log('✅ admin_logs.detail 已扩展为 TEXT');
  }

  // 用户与系统之间的沟通渠道：反馈工单 + 消息线程
  await pool.query(`
    CREATE TABLE IF NOT EXISTS feedback_tickets (
      id INT NOT NULL AUTO_INCREMENT,
      user_id INT NULL,
      username VARCHAR(50) NOT NULL,
      contact_email VARCHAR(150) NOT NULL,
      category ENUM('account','trade','report','suggestion','other') NOT NULL DEFAULT 'other',
      subject VARCHAR(120) NOT NULL,
      content TEXT NOT NULL,
      status ENUM('pending','replied','closed') NOT NULL DEFAULT 'pending',
      priority ENUM('normal','high') NOT NULL DEFAULT 'normal',
      access_token VARCHAR(64) NULL,
      last_user_message_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_user_read_at DATETIME NULL,
      last_admin_reply_at DATETIME NULL,
      admin_unread TINYINT(1) NOT NULL DEFAULT 1,
      reminded_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      closed_at DATETIME NULL,
      PRIMARY KEY (id),
      KEY idx_feedback_status_time (status, last_user_message_at),
      KEY idx_feedback_user (user_id, created_at),
      KEY idx_feedback_guest_email (contact_email, created_at),
      UNIQUE KEY uniq_feedback_token (access_token),
      CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await addColumnIfMissing('feedback_tickets', 'last_user_read_at', 'last_user_read_at DATETIME NULL AFTER last_user_message_at');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS feedback_messages (
      id INT NOT NULL AUTO_INCREMENT,
      ticket_id INT NOT NULL,
      sender_type ENUM('user','admin','system') NOT NULL DEFAULT 'user',
      sender_id INT NULL,
      sender_name VARCHAR(50) NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_feedback_message_time (ticket_id, created_at),
      CONSTRAINT fk_feedback_message_ticket FOREIGN KEY (ticket_id) REFERENCES feedback_tickets(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 未回复提醒去重：同一来源 / 同一消息 / 同一收件人只提醒一次
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reply_reminders (
      id INT NOT NULL AUTO_INCREMENT,
      source ENUM('feedback','chat') NOT NULL,
      ref_id INT NOT NULL,
      recipient_key VARCHAR(191) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uniq_reply_reminder (source, ref_id, recipient_key),
      KEY idx_reply_reminder_recipient (recipient_key, created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 订单管理员标注：独立表存纠纷标记与备注，保持 orders 主表仍由买卖双方驱动
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_order_notes (
      order_id INT PRIMARY KEY,
      dispute_flag ENUM('none', 'disputed', 'resolved') NOT NULL DEFAULT 'none',
      note TEXT NULL,
      updated_by INT NULL,
      updated_by_name VARCHAR(50) NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      KEY idx_admin_order_notes_dispute (dispute_flag),
      CONSTRAINT fk_admin_order_notes_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 订单纠纷：用户发起，管理员受理并给出处理结果；一单一纠纷，消息线程独立于聊天
  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_disputes (
      id INT PRIMARY KEY AUTO_INCREMENT,
      order_id INT NOT NULL,
      buyer_id INT NOT NULL,
      seller_id INT NOT NULL,
      initiator_id INT NOT NULL,
      reason ENUM('not_received','not_as_described','refund','other') NOT NULL DEFAULT 'other',
      description TEXT NOT NULL,
      status ENUM('open','processing','resolved','rejected','cancelled') NOT NULL DEFAULT 'open',
      resolution ENUM('refund','return','compensate','no_action','other') NULL,
      resolution_note TEXT NULL,
      handled_by INT NULL,
      handled_by_name VARCHAR(50) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      closed_at DATETIME NULL,
      UNIQUE KEY uniq_order_dispute (order_id),
      KEY idx_dispute_status_time (status, created_at),
      CONSTRAINT fk_order_disputes_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_order_disputes_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_order_disputes_seller FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_dispute_messages (
      id INT PRIMARY KEY AUTO_INCREMENT,
      dispute_id INT NOT NULL,
      sender_id INT NOT NULL,
      sender_role ENUM('buyer','seller','admin') NOT NULL,
      content VARCHAR(1000) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_dispute_message_time (dispute_id, created_at),
      CONSTRAINT fk_dispute_messages_dispute FOREIGN KEY (dispute_id) REFERENCES order_disputes(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 纠纷举证附件：发起与补充说明均可带 1-3 张图片，供平台判断物品状态
  await addColumnIfMissing('order_disputes', 'attachments', 'attachments JSON NULL');
  await addColumnIfMissing('order_dispute_messages', 'attachments', 'attachments JSON NULL');

  // 纠纷生命周期扩展：裁决后进入申诉期（appeal_deadline），期满自动置 closed 终态；
  // 发起纠纷时冻结商品，product_status_before 记录冻结前状态供结案恢复
  const [disputeStatusRows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_TYPE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_disputes' AND COLUMN_NAME = 'status'`
  );
  const disputeStatusType = String(disputeStatusRows[0]?.COLUMN_TYPE || '');
  if (disputeStatusType && !disputeStatusType.includes('closed')) {
    await pool.query(
      `ALTER TABLE order_disputes MODIFY COLUMN status ENUM('open','processing','resolved','rejected','cancelled','closed') NOT NULL DEFAULT 'open'`
    );
    console.log('✅ order_disputes.status 已扩展支持 closed 终态');
  }
  await addColumnIfMissing('order_disputes', 'appeal_deadline', 'appeal_deadline DATETIME NULL');
  await addColumnIfMissing('order_disputes', 'product_status_before', 'product_status_before VARCHAR(20) NULL');

  // 商品冻结态：纠纷未结期间商品不可交易、不可编辑关键信息
  const [productStatusRows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_TYPE
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'status'`
  );
  const productStatusType = String(productStatusRows[0]?.COLUMN_TYPE || '');
  if (productStatusType && !productStatusType.includes('frozen')) {
    await pool.query(
      `ALTER TABLE products MODIFY COLUMN status ENUM('available','sold','reserved','removed','frozen') DEFAULT 'available'`
    );
    console.log('✅ products.status 已扩展支持 frozen 冻结态');
  }

  // 买家风险告知确认时间：完成交易前必须勾选「先验货后付款」等线下交易风险提示
  await addColumnIfMissing('orders', 'risk_ack_at', 'risk_ack_at DATETIME NULL');

  // 用户信用分级：由终局裁决派生，管理员可带理由手动调整，全量留痕
  await addColumnIfMissing(
    'users',
    'trust_level',
    `trust_level ENUM('normal','warned','restricted','dishonest') NOT NULL DEFAULT 'normal'`
  );

  // 信用事件流水：降级/回升/申诉/手动调整全部留痕；申诉复用本表（appeal_status）
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_trust_events (
      id INT NOT NULL AUTO_INCREMENT,
      user_id INT NOT NULL,
      dispute_id INT NULL,
      event_type ENUM('downgrade','upgrade','appeal','manual') NOT NULL,
      from_level ENUM('normal','warned','restricted','dishonest') NOT NULL,
      to_level ENUM('normal','warned','restricted','dishonest') NOT NULL,
      reason TEXT NULL,
      attachments JSON NULL,
      operator_id INT NULL,
      appeal_status ENUM('pending','approved','rejected') NULL,
      review_note TEXT NULL,
      reviewed_by INT NULL,
      reviewed_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_trust_user_time (user_id, created_at),
      KEY idx_trust_appeal (event_type, appeal_status),
      CONSTRAINT fk_trust_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_trust_dispute FOREIGN KEY (dispute_id) REFERENCES order_disputes(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 裁决履行跟踪：败诉方（liable_user_id）在期限内线下履行退款/退货/补偿，
  // 超期未履行触发信用降级；履行确认可回升一级
  await addColumnIfMissing('order_disputes', 'liable_user_id', 'liable_user_id INT NULL');
  await addColumnIfMissing(
    'order_disputes',
    'fulfillment_status',
    `fulfillment_status ENUM('none','pending','claimed','confirmed','overdue') NOT NULL DEFAULT 'none'`
  );
  await addColumnIfMissing('order_disputes', 'fulfillment_deadline', 'fulfillment_deadline DATETIME NULL');
  await addColumnIfMissing('order_disputes', 'fulfillment_claimed_at', 'fulfillment_claimed_at DATETIME NULL');
  await addColumnIfMissing('order_disputes', 'fulfillment_confirmed_at', 'fulfillment_confirmed_at DATETIME NULL');

  // 双向确认：买家确认收货 + 卖家确认交付都到位才完成订单；
  // 单方确认超时（默认72h）提醒管理员介入，不自动完成
  await addColumnIfMissing('orders', 'buyer_received_at', 'buyer_received_at DATETIME NULL');
  await addColumnIfMissing('orders', 'seller_delivered_at', 'seller_delivered_at DATETIME NULL');
  await addColumnIfMissing('orders', 'handover_alert_at', 'handover_alert_at DATETIME NULL');

  // 交易凭证：双方上传转账截图/面交照片，每单最多6张，只增不删，纠纷自动关联
  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_evidence (
      id INT NOT NULL AUTO_INCREMENT,
      order_id INT NOT NULL,
      uploader_id INT NOT NULL,
      image_url VARCHAR(255) NOT NULL,
      note VARCHAR(100) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_evidence_order (order_id, created_at),
      CONSTRAINT fk_evidence_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_evidence_uploader FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // AI 引擎运行时配置（单行 id=1，保存后热生效覆盖 .env 默认值）
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_ai_settings (
      id TINYINT PRIMARY KEY DEFAULT 1,
      enabled TINYINT(1) NULL,
      chat_enabled TINYINT(1) NOT NULL DEFAULT 1,
      describe_enabled TINYINT(1) NOT NULL DEFAULT 1,
      provider VARCHAR(32) NOT NULL DEFAULT 'custom',
      base_url VARCHAR(255) NULL,
      model VARCHAR(100) NULL,
      api_key VARCHAR(512) NULL,
      temperature DECIMAL(3,2) NOT NULL DEFAULT 0.70,
      max_tokens INT NOT NULL DEFAULT 1024,
      max_tool_rounds INT NOT NULL DEFAULT 4,
      timeout_ms INT NOT NULL DEFAULT 60000,
      max_history INT NOT NULL DEFAULT 20,
      enabled_tools VARCHAR(255) NULL,
      system_prompt TEXT NULL,
      describe_prompt TEXT NULL,
      updated_by INT NULL,
      updated_by_name VARCHAR(50) NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // AI 默认提示词的订单状态口径修正：实际状态机为 待确认/已确认/已付款/已发货/已完成/已取消
  const [promptFix] = await pool.query<ResultSetHeader>(
    `UPDATE admin_ai_settings
        SET system_prompt = REPLACE(system_prompt,
              '订单状态：待付款 / 已付款 / 已发货 / 已完成 / 已取消',
              '订单状态：待确认 / 已确认 / 已付款 / 已发货 / 已完成 / 已取消'),
            updated_at = updated_at
      WHERE system_prompt LIKE '%订单状态：待付款 / 已付款 / 已发货 / 已完成 / 已取消%'`
  );
  if (promptFix.affectedRows > 0) {
    console.log('✅ AI 系统提示词的订单状态已对齐实际状态机');
  }

  // 历史默认头像（外部 ui-avatars 链接或空头像）统一补齐为预设头像（preset-1~8）
  const [result] = await pool.query(
    `UPDATE users
        SET avatar = CONCAT('/uploads/avatars/preset-', MOD(id, 8) + 1, '.jpg')
      WHERE avatar IS NULL
         OR TRIM(avatar) = ''
         OR avatar LIKE 'https://ui-avatars.com/%'`
  );
  const changed = (result as any).affectedRows || 0;
  if (changed > 0) {
    console.log(`✅ 已为 ${changed} 个历史账号补齐预设头像`);
  }
};
