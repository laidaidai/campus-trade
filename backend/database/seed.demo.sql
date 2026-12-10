-- ============================================================================
-- Campus Trade · 校园二手交易平台 · 演示数据种子（可重复执行）
-- ----------------------------------------------------------------------------
-- 用途：为本地 / 测试环境注入一批贴近真实校园二手场景的演示商品与演示卖家，
--       方便后续同学快速看到带图商品列表、详情与分类效果。
--
-- 执行顺序：先执行 schema.template.sql 建好表结构，再执行本文件。
--   mysql -uroot -p campus_trade < backend/database/schema.template.sql
--   mysql -uroot -p campus_trade < backend/database/seed.demo.sql
--
-- 约定：
--   * 演示卖家使用保留的 .invalid 邮箱，不与真实邮箱冲突；已存在同名用户时
--     INSERT IGNORE 跳过，不覆盖现有账号。
--   * 演示账号统一密码：Demo@123456（bcrypt 哈希，禁止在 SQL 中写明文密码）。
--   * 商品图片为本地静态资源，位于 backend/uploads/products/seed-*.jpg，
--     线上路径前缀 /uploads/products/。
--   * 重置演示数据：重新执行本文件即可（幂等）；它会先清空演示卖家名下的
--     演示商品再重新注入。如需彻底移除演示账号：
--       DELETE FROM users WHERE email LIKE '%@example.invalid';
--   * 本文件只造演示数据，不涉及资金托管、担保支付或代收代付。
-- ============================================================================

SET NAMES utf8mb4;
START TRANSACTION;

-- ----------------------------------------------------------------------------
-- 1. 演示卖家（已存在同名用户则跳过，不覆盖）
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO users (
  username, email, password, avatar, phone, role, status,
  must_change_password, normalized_email
) VALUES
  ('顾星野', 'demo.guxingye@example.invalid',   '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-2.jpg', '13800001001', 'user', 'active', 1, 'demo.guxingye@example.invalid'),
  ('林知夏', 'demo.linzhixia@example.invalid',  '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-3.jpg', '13800001002', 'user', 'active', 1, 'demo.linzhixia@example.invalid'),
  ('周予安', 'demo.zhouyuan@example.invalid',   '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-4.jpg', '13800001003', 'user', 'active', 1, 'demo.zhouyuan@example.invalid'),
  ('陈屿',   'demo.chenyu@example.invalid',     '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-5.jpg', '13800001004', 'user', 'active', 1, 'demo.chenyu@example.invalid'),
  ('苏晚',   'demo.suwan@example.invalid',     '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-6.jpg', '13800001005', 'user', 'active', 1, 'demo.suwan@example.invalid'),
  ('沈亦舟', 'demo.shenyizhou@example.invalid', '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-7.jpg', '13800001006', 'user', 'active', 1, 'demo.shenyizhou@example.invalid'),
  ('江小满', 'demo.jiangxiaoman@example.invalid','$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-8.jpg', '13800001007', 'user', 'active', 1, 'demo.jiangxiaoman@example.invalid'),
  ('许一诺', 'demo.xuyinuo@example.invalid',    '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/preset-1.jpg', '13800001008', 'user', 'active', 1, 'demo.xuyinuo@example.invalid');

-- ----------------------------------------------------------------------------
-- 2. 分类（只补齐演示所需分类，不覆盖已有分类）
-- ----------------------------------------------------------------------------
INSERT INTO categories (name, icon, sort_order) VALUES
  ('电子产品', '📱', 1),
  ('图书教材', '📚', 2),
  ('生活用品', '🏠', 3),
  ('服装鞋帽', '👔', 4),
  ('运动器材', '⚽', 5),
  ('美妆护肤', '💄', 6),
  ('数码配件', '🔌', 7),
  ('文具用品', '✏️', 8),
  ('食品饮料', '🍔', 9),
  ('其他',     '📦', 10)
ON DUPLICATE KEY UPDATE
  icon = VALUES(icon),
  sort_order = VALUES(sort_order);

-- ----------------------------------------------------------------------------
-- 3. 清理上一次由本种子生成的演示商品，保证可重复执行
--    （按演示卖家名下商品清理，不依赖描述文字）
-- ----------------------------------------------------------------------------
DELETE p FROM products p
JOIN users u ON u.id = p.seller_id
WHERE u.username IN
  ('顾星野', '林知夏', '周予安', '陈屿', '苏晚', '沈亦舟', '江小满', '许一诺');

-- ----------------------------------------------------------------------------
-- 4. 演示商品（seller_id 按用户名反查，兼容现有账号与新种子账号）
--    成色：new / like-new / good / fair / poor；状态：available
-- ----------------------------------------------------------------------------
INSERT INTO products
  (title, description, price, `condition`, category, images, seller_id, status, view_count)
VALUES
  ('13.3 英寸轻薄笔记本 8G+256G 办公够用',
   '自用轻薄本，续航正常，键盘无油光，外观有轻微使用痕迹，适合上课记笔记、写文档。带原装充电器，可当面验机。',
   2680.00, 'like-new', '电子产品', JSON_ARRAY('/uploads/products/seed-laptop.jpg'),
   (SELECT id FROM users WHERE username = '顾星野' LIMIT 1), 'available', 128),

  ('24 英寸 IPS 显示器 可壁挂',
   '24 英寸 IPS 屏，色彩正常无坏点，底座稳，支持壁挂。宿舍桌面升级用，搬家带走不便故出。',
   420.00, 'good', '电子产品', JSON_ARRAY('/uploads/products/seed-monitor.jpg'),
   (SELECT id FROM users WHERE username = '林知夏' LIMIT 1), 'available', 86),

  ('头戴式蓝牙耳机 降噪长续航',
   '头戴蓝牙耳机，续航约 30 小时，佩戴不夹头，耳罩无破损。换了入耳式故出，配件齐全。',
   259.00, 'good', '数码配件', JSON_ARRAY('/uploads/products/seed-headphone.jpg'),
   (SELECT id FROM users WHERE username = '周予安' LIMIT 1), 'available', 214),

  ('闲置二手书一批 商业/励志类',
   '毕业清闲置，一摞商业、励志类旧书，内页干净无划线，打包出，单本不单卖。',
   32.00, 'good', '图书教材', JSON_ARRAY('/uploads/products/seed-books.jpg'),
   (SELECT id FROM users WHERE username = '陈屿' LIMIT 1), 'available', 45),

  ('开学文具套装 中性笔+笔记本',
   '全新未拆文具套装，中性笔若干加两本笔记本，开学用不上，低价出。',
   16.00, 'new', '文具用品', JSON_ARRAY('/uploads/products/seed-stationery.jpg'),
   (SELECT id FROM users WHERE username = '苏晚' LIMIT 1), 'available', 37),

  ('可折叠护眼 LED 台灯 三档调光',
   '折叠护眼台灯，三档色温可调，USB 供电，宿舍床头书桌都能用，功能正常。',
   58.00, 'good', '生活用品', JSON_ARRAY('/uploads/products/seed-lamp.jpg'),
   (SELECT id FROM users WHERE username = '沈亦舟' LIMIT 1), 'available', 72),

  ('带盖桌面收纳箱 杂物整理盒',
   '带盖收纳箱，放桌面整理杂物、护肤品都合适，边角有轻微划痕，不影响使用。',
   22.00, 'fair', '生活用品', JSON_ARRAY('/uploads/products/seed-storage.jpg'),
   (SELECT id FROM users WHERE username = '江小满' LIMIT 1), 'available', 19),

  ('宽松连帽卫衣 M 码 加绒保暖',
   'M 码加绒连帽卫衣，宽松版型，洗过几次，起球已处理，秋冬内搭外穿均可。',
   45.00, 'fair', '服装鞋帽', JSON_ARRAY('/uploads/products/seed-hoodie.jpg'),
   (SELECT id FROM users WHERE username = '许一诺' LIMIT 1), 'available', 53),

  ('复古慢跑鞋 42 码 九成新',
   '42 码复古慢跑鞋，穿了不到十次，鞋底磨损轻，鞋型挺括，脚感舒适。',
   118.00, 'good', '服装鞋帽', JSON_ARRAY('/uploads/products/seed-shoes.jpg'),
   (SELECT id FROM users WHERE username = '顾星野' LIMIT 1), 'available', 91),

  ('5kg 哑铃一对 家用健身',
   '5kg 包胶哑铃一对，无异味不掉漆，居家练臂肩用，闲置转让。',
   68.00, 'good', '运动器材', JSON_ARRAY('/uploads/products/seed-dumbbell.jpg'),
   (SELECT id FROM users WHERE username = '林知夏' LIMIT 1), 'available', 33),

  ('26 寸通勤自行车 好骑好刹',
   '26 寸通勤自行车，变速顺畅、刹车灵敏，车筐车铃齐全，日常上课通勤够用。',
   360.00, 'good', '其他', JSON_ARRAY('/uploads/products/seed-bike.jpg'),
   (SELECT id FROM users WHERE username = '周予安' LIMIT 1), 'available', 156);

COMMIT;
