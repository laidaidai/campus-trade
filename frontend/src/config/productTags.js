/**
 * 商品标签图标预设 —— 分类 / 成色 / 状态三套，统一指向 components/island/island-icons.js 的键名。
 * 新增类目、新增成色档位时只在这里补一行，发布页 / 详情页 / 后台商品页自动跟着有图标。
 */
/* ---------- 分类标签 ---------- */
/* key 同时写进 categories.icon 字段；names 为后端类目名精确匹配；words 为新类目名的模糊兜底 */
export const CATEGORY_PRESETS = [
  { key: 'Camera', label: '相机摄影', names: ['相机', '摄影器材'], words: ['相机', '摄影', '镜头'] },
  { key: 'Audio', label: '耳机音频', names: ['耳机', '音频设备'], words: ['耳机', '音频', '音响', '麦克风'] },
  { key: 'Laptop', label: '电脑主机', names: ['电脑', '电脑整机'], words: ['电脑', '笔记本', '主机', '键盘', '显示器'] },
  { key: 'Electronics', label: '电子产品', names: ['电子产品'], words: ['电子', '手机', '平板', '数码'] },
  { key: 'Books', label: '图书教材', names: ['图书教材'], words: ['书', '教材', '资料', '考研', '笔记'] },
  { key: 'Living', label: '生活用品', names: ['生活用品'], words: ['生活', '日用', '家居', '宿舍', '床品'] },
  { key: 'Clothing', label: '服装鞋帽', names: ['服装鞋帽'], words: ['服装', '衣', '裤'] },
  { key: 'Bag', label: '箱包鞋靴', names: ['箱包', '鞋包'], words: ['包', '鞋', '箱', '帽'] },
  { key: 'Sports', label: '运动器材', names: ['运动器材'], words: ['运动', '健身', '球', '单车', '骑行'] },
  { key: 'Music', label: '乐器音响', names: ['乐器'], words: ['乐器', '吉他', '钢琴', '尤克里里'] },
  { key: 'Game', label: '游戏掌机', names: ['游戏'], words: ['游戏', '掌机', '卡带', '手办'] },
  { key: 'Beauty', label: '美妆护肤', names: ['美妆护肤'], words: ['美妆', '化妆', '护肤', '香水'] },
  { key: 'Digital', label: '数码配件', names: ['数码配件'], words: ['配件', '充电', '数据线'] },
  { key: 'Stationery', label: '文具办公', names: ['文具办公'], words: ['文具', '笔', '本子', '办公'] },
  { key: 'Food', label: '食品饮料', names: ['食品饮料'], words: ['食品', '零食', '饮料', '吃'] },
  { key: 'Pet', label: '宠物用品', names: ['宠物用品'], words: ['宠物', '猫', '狗'] },
  { key: 'Ticket', label: '票券门票', names: ['票券'], words: ['票', '券', '门票', '演出'] },
  { key: 'Other', label: '其他闲置', names: ['其他', '其它'], words: ['杂'] }
]

const CATEGORY_KEYS = new Set(CATEGORY_PRESETS.map((p) => p.key))

/** 类目 → 图标键：优先用类目表里存的 icon，存的是 emoji 或空则按名称兜底 */
export function categoryIconOf(name, icon) {
  if (icon && CATEGORY_KEYS.has(icon)) return icon
  const text = String(name || '').trim()
  if (!text) return 'Other'
  for (const preset of CATEGORY_PRESETS) {
    if (preset.names.includes(text)) return preset.key
  }
  for (const preset of CATEGORY_PRESETS) {
    if (preset.words.some((w) => text.includes(w))) return preset.key
  }
  return 'Other'
}

/* ---------- 成色标签 ---------- */
export const CONDITION_ICONS = {
  new: 'CondNew',
  'like-new': 'CondLikeNew',
  good: 'CondGood',
  fair: 'CondFair',
  poor: 'CondPoor'
}

export function conditionIconOf(value) {
  return CONDITION_ICONS[value] || 'Other'
}

/* ---------- 状态标签 ---------- */
export const STATUS_ICONS = {
  available: 'StatStock',
  reserved: 'StatHold',
  sold: 'StatSold',
  removed: 'StatDown',
  frozen: 'StatLock'
}

export function statusIconOf(value) {
  return STATUS_ICONS[value] || 'StatStock'
}
