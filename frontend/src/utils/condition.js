/**
 * 成色术语唯一源：发布页选项文案 = 详情页展示文案。
 * 两处必须从这里取，禁止各写一份 map。
 */
export const CONDITIONS = [
  { value: 'new', label: '全新' },
  { value: 'like-new', label: '几乎全新' },
  { value: 'good', label: '轻微使用痕迹' },
  { value: 'fair', label: '明显使用痕迹' },
  { value: 'poor', label: '重度使用' }
]

const conditionMap = Object.fromEntries(CONDITIONS.map((c) => [c.value, c.label]))

export function getConditionText(condition) {
  return conditionMap[condition] || condition
}
