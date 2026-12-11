-- ============================================================================
-- Campus Trade · 校园二手交易平台 · 全功能演示数据种子（可重复执行）
-- ----------------------------------------------------------------------------
-- 用途：在 seed.demo.sql（演示卖家与在售商品）基础上，补齐覆盖各业务模块的
--       展示数据：买家账号、收货地址、订单（多状态）、双向评价、会话与私信、
--       收藏、浏览历史、交易凭证、纠纷线程与信用记录、反馈工单。
--
-- 执行顺序：
--   mysql -uroot -p campus_trade < backend/database/schema.template.sql
--   mysql -uroot -p campus_trade < backend/database/seed.demo.sql
--   mysql -uroot -p campus_trade < backend/database/seed.full-demo.sql
--
-- 约定：
--   * 演示账号统一密码：Demo@123456（bcrypt 哈希内置，SQL 不写明文密码）。
--   * 演示买家邮箱使用保留的 .invalid 后缀；卖家与商品由 seed.demo.sql 提供，
--     本文件一律按用户名 / 商品标题反查 id，不写死主键，兼容全新库与现有库。
--   * 图片为本地静态资源，目录：
--       /uploads/avatars/   人物头像（preset-* 卖家、buyer-* 买家）
--       /uploads/products/  商品实拍图（seed-*）
--       /uploads/evidence/  交易 / 纠纷凭证图（演示占位）
--       /uploads/messages/  会话图片消息（演示占位）
--   * 幂等：重复执行会先清理本种子生成的演示业务数据再重插；不触碰超管账号
--     及其历史数据。彻底移除演示账号见文件末尾说明。
--   * 本文件只造演示数据，不涉及资金托管、担保支付或代收代付。
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
START TRANSACTION;

-- ----------------------------------------------------------------------------
-- 1. 演示买家（已存在同名用户则跳过，不覆盖现有账号）
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO users (
  username, email, password, avatar, phone, role, status,
  must_change_password, normalized_email
) VALUES
  ('王一博', 'b_wangyibo@example.invalid',  '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/buyer-1.jpg', '13800002001', 'user', 'active', 1, 'b_wangyibo@example.invalid'),
  ('李思雨', 'b_lisiyu@example.invalid',   '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/buyer-2.jpg', '13800002002', 'user', 'active', 1, 'b_lisiyu@example.invalid'),
  ('张子涵', 'b_zhangzihan@example.invalid','$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/buyer-3.jpg', '13800002003', 'user', 'active', 1, 'b_zhangzihan@example.invalid'),
  ('刘雨欣', 'b_liuyuxin@example.invalid', '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/buyer-4.jpg', '13800002004', 'user', 'active', 1, 'b_liuyuxin@example.invalid'),
  ('陈子墨', 'b_chenzimo@example.invalid', '$2a$12$/KEe/AlsCtJO8nuvnnfyCurhOyAzYcq5RsVd9GljC403ZaWBB79tq', '/uploads/avatars/buyer-5.jpg', '13800002005', 'user', 'active', 1, 'b_chenzimo@example.invalid');

-- ----------------------------------------------------------------------------
-- 2. 清理上一次由本种子生成的演示业务数据（按演示买家 / 卖家隔离，子表先删）
-- ----------------------------------------------------------------------------
DELETE fm FROM feedback_messages fm
JOIN feedback_tickets t ON t.id = fm.ticket_id
WHERE t.contact_email LIKE 'b_%@example.invalid' OR t.username IN ('王一博','李思雨','张子涵','刘雨欣','陈子墨');

DELETE t FROM feedback_tickets t
WHERE t.contact_email LIKE 'b_%@example.invalid' OR t.username IN ('王一博','李思雨','张子涵','刘雨欣','陈子墨');

DELETE dm FROM order_dispute_messages dm
JOIN order_disputes d ON d.id = dm.dispute_id
WHERE d.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR d.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE d FROM order_disputes d
WHERE d.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR d.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE te FROM user_trust_events te
WHERE te.user_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid'
                      OR username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE ev FROM order_evidence ev
JOIN orders o ON o.id = ev.order_id
WHERE o.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR o.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE r FROM reviews r
JOIN orders o ON o.id = r.order_id
WHERE o.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR o.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE m FROM messages m
JOIN conversations c ON c.id = m.conversation_id
WHERE c.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR c.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE c FROM conversations c
WHERE c.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR c.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

DELETE f FROM favorites f
WHERE f.user_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid');

DELETE v FROM view_history v
WHERE v.user_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid');

DELETE a FROM user_addresses a
WHERE a.user_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid');

DELETE o FROM orders o
WHERE o.buyer_id IN (SELECT id FROM users WHERE email LIKE 'b_%@example.invalid')
   OR o.seller_id IN (SELECT id FROM users WHERE username IN ('顾星野','林知夏','周予安','陈屿','苏晚','沈亦舟','江小满','许一诺'));

-- ----------------------------------------------------------------------------
-- 3. 收货地址（演示买家；默认地址标记 1）
-- ----------------------------------------------------------------------------
INSERT INTO user_addresses (user_id, name, phone, province, city, district, detail, is_default)
VALUES
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), '王一博', '13800002001', '江西省', '赣州市', '章贡区', '大学城东区 6 栋 312', 1),
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), '王一博', '13800002001', '江西省', '赣州市', '南康区', '学院南路快递驿站', 0),
  ((SELECT id FROM users WHERE username='李思雨' LIMIT 1), '李思雨', '13800002002', '江西省', '赣州市', '章贡区', '大学城西区 2 栋 508', 1),
  ((SELECT id FROM users WHERE username='张子涵' LIMIT 1), '张子涵', '13800002003', '江西省', '赣州市', '赣县区', '宿舍北区 9 栋 220', 1),
  ((SELECT id FROM users WHERE username='刘雨欣' LIMIT 1), '刘雨欣', '13800002004', '江西省', '赣州市', '章贡区', '宿舍南区 1 栋 415', 1),
  ((SELECT id FROM users WHERE username='陈子墨' LIMIT 1), '陈子墨', '13800002005', '江西省', '赣州市', '南康区', '研究生公寓 3 栋 107', 1);

-- ----------------------------------------------------------------------------
-- 4. 订单（多状态覆盖：completed / shipped / confirmed / pending / cancelled）
--    商品与人员均按标题 / 用户名反查；风险确认 risk_ack_at 下单即落库。
-- ----------------------------------------------------------------------------
-- O1 · 邮寄 · 已完成（笔记本，买家王一博）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, meetup_place, meetup_time,
   status, address_id, remark, created_at, paid_at, confirmed_at, shipped_at,
   completed_at, address_name, address_phone, address_full, risk_ack_at,
   buyer_received_at, seller_delivered_at)
VALUES
  ((SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1),
   2680.00, 'shipping', NULL, NULL, 'completed',
   (SELECT id FROM user_addresses WHERE user_id=(SELECT id FROM users WHERE username='王一博' LIMIT 1) AND is_default=1 LIMIT 1),
   '麻烦发货前再拍一张屏幕确认无坏点',
   NOW()-INTERVAL 7 DAY, NOW()-INTERVAL 6 DAY, NOW()-INTERVAL 6 DAY, NOW()-INTERVAL 6 DAY,
   NOW()-INTERVAL 5 DAY, '王一博', '13800002001', '江西省赣州市章贡区大学城东区 6 栋 312',
   NOW()-INTERVAL 7 DAY, NOW()-INTERVAL 5 DAY, NOW()-INTERVAL 5 DAY);

-- O2 · 面交 · 已完成（显示器，买家李思雨）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, meetup_place, meetup_time,
   status, remark, created_at, confirmed_at, completed_at,
   address_name, address_phone, address_full, risk_ack_at,
   buyer_received_at, seller_delivered_at)
VALUES
  ((SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   420.00, 'meetup', '大学城一食堂门口', '周六下午 3 点', 'completed',
   '当面验屏，确认无坏点再交接',
   NOW()-INTERVAL 7 DAY, NOW()-INTERVAL 6 DAY, NOW()-INTERVAL 6 DAY,
   '李思雨', '13800002002', '江西省赣州市章贡区大学城西区 2 栋 508',
   NOW()-INTERVAL 7 DAY, NOW()-INTERVAL 6 DAY, NOW()-INTERVAL 6 DAY);

-- O3 · 邮寄 · 已发货（耳机，买家张子涵）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, status,
   remark, created_at, confirmed_at, shipped_at, address_name, address_phone, address_full, risk_ack_at)
VALUES
  ((SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1),
   (SELECT id FROM users WHERE username='周予安' LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   259.00, 'shipping', 'shipped',
   '发中通即可，到宿舍驿站',
   NOW()-INTERVAL 3 DAY, NOW()-INTERVAL 2 DAY, NOW()-INTERVAL 1 DAY,
   '张子涵', '13800002003', '江西省赣州市赣县区宿舍北区 9 栋 220', NOW()-INTERVAL 3 DAY);

-- O4 · 面交 · 卖家已确认（慢跑鞋，买家刘雨欣）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, meetup_place, meetup_time,
   status, created_at, confirmed_at, address_name, address_phone, address_full, risk_ack_at, seller_delivered_at)
VALUES
  ((SELECT id FROM products WHERE title='复古慢跑鞋 42 码 九成新' LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   (SELECT id FROM users WHERE username='刘雨欣' LIMIT 1),
   118.00, 'meetup', '图书馆侧门', '周日上午 10 点', 'confirmed',
   NOW()-INTERVAL 3 DAY, NOW()-INTERVAL 2 DAY,
   '刘雨欣', '13800002004', '江西省赣州市章贡区宿舍南区 1 栋 415',
   NOW()-INTERVAL 3 DAY, NOW()-INTERVAL 2 DAY);

-- O5 · 邮寄 · 待确认（台灯，买家陈子墨）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, status,
   remark, created_at, address_name, address_phone, address_full, risk_ack_at)
VALUES
  ((SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1),
   (SELECT id FROM users WHERE username='沈亦舟' LIMIT 1),
   (SELECT id FROM users WHERE username='陈子墨' LIMIT 1),
   58.00, 'shipping', 'pending',
   '请问可以帮忙留到下周一带吗',
   NOW()-INTERVAL 1 DAY,
   '陈子墨', '13800002005', '江西省赣州市南康区研究生公寓 3 栋 107', NOW()-INTERVAL 1 DAY);

-- O6 · 邮寄 · 已取消（收纳箱，买家王一博）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, status,
   remark, created_at, cancelled_at, address_name, address_phone, address_full, risk_ack_at)
VALUES
  ((SELECT id FROM products WHERE title='带盖桌面收纳箱 杂物整理盒' LIMIT 1),
   (SELECT id FROM users WHERE username='江小满' LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1),
   22.00, 'shipping', 'cancelled',
   '已经在别处买到，取消订单',
   NOW()-INTERVAL 4 DAY, NOW()-INTERVAL 3 DAY,
   '王一博', '13800002001', '江西省赣州市章贡区大学城东区 6 栋 312', NOW()-INTERVAL 4 DAY);

-- O7 · 邮寄 · 纠纷已裁决（卫衣，买家李思雨；卖家许一诺）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, status,
   remark, created_at, confirmed_at, address_name, address_phone, address_full, risk_ack_at)
VALUES
  ((SELECT id FROM products WHERE title='宽松连帽卫衣 M 码 加绒保暖' LIMIT 1),
   (SELECT id FROM users WHERE username='许一诺' LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   45.00, 'shipping', 'confirmed',
   '收到后发现起球较明显，已申请平台介入',
   NOW()-INTERVAL 5 DAY, NOW()-INTERVAL 4 DAY,
   '李思雨', '13800002002', '江西省赣州市章贡区大学城西区 2 栋 508', NOW()-INTERVAL 5 DAY);

-- O8 · 面交 · 纠纷处理中（哑铃，买家张子涵；卖家林知夏）
INSERT INTO orders
  (product_id, seller_id, buyer_id, price, delivery_mode, meetup_place, meetup_time,
   status, remark, created_at, confirmed_at, address_name, address_phone, address_full, risk_ack_at)
VALUES
  ((SELECT id FROM products WHERE title='5kg 哑铃一对 家用健身' LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   68.00, 'meetup', '体育馆门口', '周五傍晚 6 点', 'confirmed',
   '包胶有掉皮，与照片不符，已发起纠纷',
   NOW()-INTERVAL 3 DAY, NOW()-INTERVAL 2 DAY,
   '张子涵', '13800002003', '江西省赣州市赣县区宿舍北区 9 栋 220', NOW()-INTERVAL 3 DAY);

-- 纠纷关联商品在处理期内冻结下单（O7 卫衣、O8 哑铃）
UPDATE products SET status='frozen'
WHERE title IN ('宽松连帽卫衣 M 码 加绒保暖', '5kg 哑铃一对 家用健身');

-- ----------------------------------------------------------------------------
-- 5. 双向评价（仅已完成订单；完成满 3 天，评价进入公开评价墙）
-- ----------------------------------------------------------------------------
-- O1 笔记本：买家评卖家 / 卖家评买家
INSERT INTO reviews (order_id, reviewer_id, reviewee_id, rating, content)
VALUES
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='王一博' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   5, '卖家回复很快，验机没问题，包装也严实，交易很爽快。'),
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='王一博' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1),
   4, '沟通顺畅，当面交接很配合，下次欢迎再来。');

-- O2 显示器：互评 5 星
INSERT INTO reviews (order_id, reviewer_id, reviewee_id, rating, content)
VALUES
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='李思雨' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   5, '屏幕无坏点，底座稳，和描述一致，面交体验很好。'),
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='李思雨' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   5, '买家准时到场，验货干脆，交易愉快。');

-- ----------------------------------------------------------------------------
-- 6. 交易凭证（每单最多 6 张，只增不删；演示占位图位于 /uploads/evidence/）
-- ----------------------------------------------------------------------------
INSERT INTO order_evidence (order_id, uploader_id, image_url, note)
VALUES
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='王一博' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1), '/uploads/evidence/ev-laptop.jpg', '发货前实拍屏幕与外观'),
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='王一博' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1), '/uploads/evidence/ev-monitor.jpg', '配件与充电器一并交付'),
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='李思雨' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1), '/uploads/evidence/ev-monitor.jpg', '面交验屏留证'),
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='张子涵' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='周予安' LIMIT 1), '/uploads/evidence/ev-headphone.jpg', '发货前耳罩与外观留证'),
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='宽松连帽卫衣 M 码 加绒保暖' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='李思雨' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1), '/uploads/evidence/ev-books.jpg', '纠纷凭证：起球与洗水痕迹');

-- ----------------------------------------------------------------------------
-- 7. 会话与站内私信（文本 / 图片；末条发送方对应未读数）
-- ----------------------------------------------------------------------------
-- C1 笔记本 · 王一博 ↔ 顾星野
INSERT INTO conversations (product_id, buyer_id, seller_id, last_message, last_message_time, buyer_unread_count, seller_unread_count)
VALUES
  ((SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   '好的，那我拍了。', NOW()-INTERVAL 1 DAY, 0, 1);

INSERT INTO messages (conversation_id, sender_id, receiver_id, content, type, is_read, created_at)
VALUES
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='王一博' AND c.product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   '还在吗？笔记本还能优惠多少？', 'text', 1, NOW()-INTERVAL 1 DAY),
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='王一博' AND c.product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='顾星野' LIMIT 1), (SELECT id FROM users WHERE username='王一博' LIMIT 1),
   '在的，价格已经是最低价了，可当面验机。', 'text', 1, NOW()-INTERVAL 1 DAY),
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='王一博' AND c.product_id=(SELECT id FROM products WHERE title='13.3 英寸轻薄笔记本 8G+256G 办公够用' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM users WHERE username='顾星野' LIMIT 1),
   '好的，那我拍了。', 'text', 0, NOW()-INTERVAL 1 DAY);

-- C2 显示器 · 李思雨 ↔ 林知夏
INSERT INTO conversations (product_id, buyer_id, seller_id, last_message, last_message_time, buyer_unread_count, seller_unread_count)
VALUES
  ((SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   '支持，配件我一起给你。', NOW()-INTERVAL 2 DAY, 1, 0);

INSERT INTO messages (conversation_id, sender_id, receiver_id, content, type, is_read, created_at)
VALUES
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='李思雨' AND c.product_id=(SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1), (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   '显示器支持壁挂吗？', 'text', 1, NOW()-INTERVAL 2 DAY),
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='李思雨' AND c.product_id=(SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1), (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   '支持，壁挂配件我一起给你。', 'text', 0, NOW()-INTERVAL 2 DAY);

-- C3 耳机 · 张子涵 ↔ 周予安（含一条图片消息）
INSERT INTO conversations (product_id, buyer_id, seller_id, last_message, last_message_time, buyer_unread_count, seller_unread_count)
VALUES
  ((SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   (SELECT id FROM users WHERE username='周予安' LIMIT 1),
   '[图片]', NOW()-INTERVAL 1 DAY, 1, 0);

INSERT INTO messages (conversation_id, sender_id, receiver_id, content, type, is_read, created_at)
VALUES
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='张子涵' AND c.product_id=(SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1), (SELECT id FROM users WHERE username='周予安' LIMIT 1),
   '降噪效果怎么样？', 'text', 1, NOW()-INTERVAL 1 DAY),
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='张子涵' AND c.product_id=(SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='周予安' LIMIT 1), (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   '日常通勤够用，耳罩没有破损，发张实拍给你。', 'text', 1, NOW()-INTERVAL 1 DAY),
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='张子涵' AND c.product_id=(SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='周予安' LIMIT 1), (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   '/uploads/messages/msg-headphone.jpg', 'image', 0, NOW()-INTERVAL 1 DAY);

-- C4 台灯 · 陈子墨 ↔ 沈亦舟
INSERT INTO conversations (product_id, buyer_id, seller_id, last_message, last_message_time, buyer_unread_count, seller_unread_count)
VALUES
  ((SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1),
   (SELECT id FROM users WHERE username='陈子墨' LIMIT 1),
   (SELECT id FROM users WHERE username='沈亦舟' LIMIT 1),
   '可以，备注一下自取时间就行。', NOW()-INTERVAL 1 DAY, 1, 0);

INSERT INTO messages (conversation_id, sender_id, receiver_id, content, type, is_read, created_at)
VALUES
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='陈子墨' AND c.product_id=(SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='陈子墨' LIMIT 1), (SELECT id FROM users WHERE username='沈亦舟' LIMIT 1),
   '请问台灯能留到下周一带吗？', 'text', 1, NOW()-INTERVAL 1 DAY),
  ((SELECT c.id FROM conversations c JOIN users b ON b.id=c.buyer_id WHERE b.username='陈子墨' AND c.product_id=(SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='沈亦舟' LIMIT 1), (SELECT id FROM users WHERE username='陈子墨' LIMIT 1),
   '可以，备注一下自取时间就行。', 'text', 0, NOW()-INTERVAL 1 DAY);

-- ----------------------------------------------------------------------------
-- 8. 收藏与浏览历史
-- ----------------------------------------------------------------------------
INSERT INTO favorites (user_id, product_id)
VALUES
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1)),
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM products WHERE title='26 寸通勤自行车 好骑好刹' LIMIT 1)),
  ((SELECT id FROM users WHERE username='李思雨' LIMIT 1), (SELECT id FROM products WHERE title='闲置二手书一批 商业/励志类' LIMIT 1)),
  ((SELECT id FROM users WHERE username='李思雨' LIMIT 1), (SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1)),
  ((SELECT id FROM users WHERE username='张子涵' LIMIT 1), (SELECT id FROM products WHERE title='复古慢跑鞋 42 码 九成新' LIMIT 1)),
  ((SELECT id FROM users WHERE username='刘雨欣' LIMIT 1), (SELECT id FROM products WHERE title='开学文具套装 中性笔+笔记本' LIMIT 1)),
  ((SELECT id FROM users WHERE username='刘雨欣' LIMIT 1), (SELECT id FROM products WHERE title='带盖桌面收纳箱 杂物整理盒' LIMIT 1)),
  ((SELECT id FROM users WHERE username='陈子墨' LIMIT 1), (SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1));

INSERT INTO view_history (user_id, product_id)
VALUES
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM products WHERE title='头戴式蓝牙耳机 降噪长续航' LIMIT 1)),
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM products WHERE title='26 寸通勤自行车 好骑好刹' LIMIT 1)),
  ((SELECT id FROM users WHERE username='王一博' LIMIT 1), (SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1)),
  ((SELECT id FROM users WHERE username='李思雨' LIMIT 1), (SELECT id FROM products WHERE title='闲置二手书一批 商业/励志类' LIMIT 1)),
  ((SELECT id FROM users WHERE username='李思雨' LIMIT 1), (SELECT id FROM products WHERE title='宽松连帽卫衣 M 码 加绒保暖' LIMIT 1)),
  ((SELECT id FROM users WHERE username='张子涵' LIMIT 1), (SELECT id FROM products WHERE title='复古慢跑鞋 42 码 九成新' LIMIT 1)),
  ((SELECT id FROM users WHERE username='张子涵' LIMIT 1), (SELECT id FROM products WHERE title='5kg 哑铃一对 家用健身' LIMIT 1)),
  ((SELECT id FROM users WHERE username='刘雨欣' LIMIT 1), (SELECT id FROM products WHERE title='开学文具套装 中性笔+笔记本' LIMIT 1)),
  ((SELECT id FROM users WHERE username='陈子墨' LIMIT 1), (SELECT id FROM products WHERE title='24 英寸 IPS 显示器 可壁挂' LIMIT 1)),
  ((SELECT id FROM users WHERE username='陈子墨' LIMIT 1), (SELECT id FROM products WHERE title='可折叠护眼 LED 台灯 三档调光' LIMIT 1));

-- ----------------------------------------------------------------------------
-- 9. 纠纷线程（一单一纠纷；D1 已裁决待申诉期，D2 处理中）
-- ----------------------------------------------------------------------------
-- D1 · 卫衣 · 已裁决（卖家部分补偿，责任卖家）
INSERT INTO order_disputes
  (order_id, buyer_id, seller_id, initiator_id, reason, description, status,
   resolution, resolution_note, handled_by, handled_by_name, created_at, updated_at,
   appeal_deadline, attachments, product_status_before, liable_user_id, fulfillment_status)
VALUES
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='宽松连帽卫衣 M 码 加绒保暖' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='李思雨' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   (SELECT id FROM users WHERE username='许一诺' LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1),
   'not_as_described',
   '卫衣收到后起球比照片明显，内标也有洗水痕迹，与商品描述不符，要求处理。',
   'resolved', 'compensate',
   '平台介入：卖家补偿 15 元，商品由买家保留，双方各让一步。',
   (SELECT id FROM users WHERE role='super_admin' ORDER BY id LIMIT 1), 'admin',
   NOW()-INTERVAL 4 DAY, NOW()-INTERVAL 3 DAY,
   NOW()+INTERVAL 7 DAY, JSON_ARRAY('/uploads/evidence/ev-books.jpg'),
   'available', (SELECT id FROM users WHERE username='许一诺' LIMIT 1), 'none');

-- D2 · 哑铃 · 处理中
INSERT INTO order_disputes
  (order_id, buyer_id, seller_id, initiator_id, reason, description, status,
   resolution, handled_by, handled_by_name, created_at, updated_at,
   attachments, product_status_before, liable_user_id, fulfillment_status)
VALUES
  ((SELECT id FROM orders WHERE product_id=(SELECT id FROM products WHERE title='5kg 哑铃一对 家用健身' LIMIT 1) AND buyer_id=(SELECT id FROM users WHERE username='张子涵' LIMIT 1) LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   (SELECT id FROM users WHERE username='林知夏' LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1),
   'not_as_described',
   '包胶哑铃有掉皮，把手处有锈点，和照片不符，申请平台核实。',
   'open', NULL, NULL, NULL,
   NOW()-INTERVAL 2 DAY, NOW()-INTERVAL 2 DAY,
   JSON_ARRAY('/uploads/evidence/ev-monitor.jpg'),
   'available', NULL, 'none');

-- 纠纷留言
INSERT INTO order_dispute_messages (dispute_id, sender_id, sender_role, content, attachments, created_at)
VALUES
  ((SELECT d.id FROM order_disputes d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id WHERE b.username='李思雨' LIMIT 1),
   (SELECT id FROM users WHERE username='李思雨' LIMIT 1), 'buyer',
   '卫衣起球和洗水痕迹照片都在凭证里，麻烦平台核实。', JSON_ARRAY('/uploads/evidence/ev-books.jpg'), NOW()-INTERVAL 4 DAY),
  ((SELECT d.id FROM order_disputes d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id WHERE b.username='李思雨' LIMIT 1),
   (SELECT id FROM users WHERE username='许一诺' LIMIT 1), 'seller',
   '发出前检查过外观，起球也可能是洗涤方式导致，愿意协商补偿。', NULL, NOW()-INTERVAL 3 DAY),
  ((SELECT d.id FROM order_disputes d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id WHERE b.username='李思雨' LIMIT 1),
   (SELECT id FROM users WHERE role='super_admin' ORDER BY id LIMIT 1), 'admin',
   '已核对双方凭证，裁定卖家补偿 15 元，进入 7 天申诉期。', NULL, NOW()-INTERVAL 3 DAY),
  ((SELECT d.id FROM order_disputes d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id WHERE b.username='张子涵' LIMIT 1),
   (SELECT id FROM users WHERE username='张子涵' LIMIT 1), 'buyer',
   '哑铃掉皮和锈点实拍在附件，还请卖家说明情况。', JSON_ARRAY('/uploads/evidence/ev-monitor.jpg'), NOW()-INTERVAL 2 DAY);

-- 信用事件：D1 卖家因纠纷判责由 normal 记为 warned
INSERT INTO user_trust_events (user_id, dispute_id, event_type, from_level, to_level, reason, operator_id, created_at)
VALUES
  ((SELECT id FROM users WHERE username='许一诺' LIMIT 1),
   (SELECT d.id FROM order_disputes d JOIN orders o ON o.id=d.order_id JOIN users b ON b.id=o.buyer_id WHERE b.username='李思雨' LIMIT 1),
   'downgrade', 'normal', 'warned',
   '交易纠纷判责：商品与描述不符，裁定部分补偿，信用记一次警告。',
   (SELECT id FROM users WHERE role='super_admin' ORDER BY id LIMIT 1), NOW()-INTERVAL 3 DAY);

-- ----------------------------------------------------------------------------
-- 10. 反馈工单（待受理 / 已回复）与留言
-- ----------------------------------------------------------------------------
INSERT INTO feedback_tickets
  (user_id, username, contact_email, category, subject, content, status, priority,
   last_user_message_at, last_admin_reply_at, admin_unread, created_at, updated_at)
VALUES
  ((SELECT id FROM users WHERE username='陈子墨' LIMIT 1), '陈子墨', 'b_chenzimo@example.invalid',
   'trade', '下单后卖家一直未回复',
   '拍下台灯后咨询发货时间，卖家一天未读消息，希望平台帮忙提醒。',
   'pending', 'normal', NOW()-INTERVAL 1 DAY, NULL, 1, NOW()-INTERVAL 1 DAY, NOW()-INTERVAL 1 DAY),
  ((SELECT id FROM users WHERE username='刘雨欣' LIMIT 1), '刘雨欣', 'b_liuyuxin@example.invalid',
   'suggestion', '建议收藏夹支持分组',
   '收藏的商品多了以后不好找，建议增加分组或标签功能，方便归类。',
   'replied', 'normal', NOW()-INTERVAL 2 DAY, NOW()-INTERVAL 1 DAY, 0, NOW()-INTERVAL 2 DAY, NOW()-INTERVAL 1 DAY);

INSERT INTO feedback_messages (ticket_id, sender_type, sender_id, sender_name, content, created_at)
VALUES
  ((SELECT id FROM feedback_tickets WHERE contact_email='b_chenzimo@example.invalid' LIMIT 1),
   'user', (SELECT id FROM users WHERE username='陈子墨' LIMIT 1), '陈子墨',
   '拍下台灯后咨询发货时间，卖家一直未读，希望提醒一下。', NOW()-INTERVAL 1 DAY),
  ((SELECT id FROM feedback_tickets WHERE contact_email='b_liuyuxin@example.invalid' LIMIT 1),
   'user', (SELECT id FROM users WHERE username='刘雨欣' LIMIT 1), '刘雨欣',
   '收藏夹能不能加个分组？东西多了不好翻。', NOW()-INTERVAL 2 DAY),
  ((SELECT id FROM feedback_tickets WHERE contact_email='b_liuyuxin@example.invalid' LIMIT 1),
   'admin', (SELECT id FROM users WHERE role='super_admin' ORDER BY id LIMIT 1), 'admin',
   '感谢建议，收藏分组已记录到需求排期，后续版本考虑支持。', NOW()-INTERVAL 1 DAY);

COMMIT;
