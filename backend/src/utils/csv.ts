/**
 * CSV 单元格转义工具
 *
 * 标准 CSV 转义（逗号 / 双引号 / 换行）之外，还要防止表格软件把单元格当成公式执行：
 * 以 = + - @ 或制表符 / 回车 / 换行开头的内容，一律前置单引号，
 * 这样 Excel / WPS 打开时会把它当作文本，而不是公式或控制序列。
 */
export function escapeCsvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);

  if (/^[=+\-@\t\r\n]/.test(s)) {
    s = `'${s}`;
  }

  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
