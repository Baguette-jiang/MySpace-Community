import { type Item } from './model.ts'
export function parseMoney(text: string) {
  if (!text) return ''
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) throw Error('金额最多保留两位小数')
  const [a, b = ''] = text.replace('-', '').split('.')
  const value = BigInt(a) * 100n + BigInt(b.padEnd(2, '0'))
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('金额过大')
  return String(text.startsWith('-') ? -value : value)
}
export function yuan(n: number) {
  return '¥' + (n / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
export function cashFlow(rows: Item[]) {
  let income = 0,
    expense = 0
  const groups = new Map<string, number>()
  for (const i of rows) {
    if (i.kind !== 'entry' || i.deleted || i.status === '转账') continue
    const val = Number(i.fields.amountCents)
    if (i.status === '收入') {
      income += val
      continue
    }
    const out = val * (i.status === '退款' ? -1 : 1)
    expense += out
    const name = i.fields.category || '未分类'
    groups.set(name, (groups.get(name) || 0) + out)
  }
  return { income, expense, net: income - expense, groups }
}
export function balances(rows: Item[], end: string) {
  const byId = new Map<string, number>()
  for (const i of rows.filter((i) => !i.deleted && i.kind === 'account' && (!i.date || i.date <= end))) {
    byId.set(i.id, (i.status === '负债' ? -1 : 1) * Number(i.fields.initialCents || 0))
  }
  function change(id: string, value: number) {
    const key = byId.has(id) ? id : ''
    byId.set(key, (byId.get(key) || 0) + value)
  }
  for (const i of rows.filter((i) => !i.deleted && i.kind === 'entry' && i.date <= end)) {
    const val = Number(i.fields.amountCents)
    change(i.fields.account, ['收入', '退款'].includes(i.status) ? val : -val)
    if (i.status === '转账') change(i.fields.to, val)
  }
  return { byId, net: [...byId.values()].reduce((s, v) => s + v, 0) }
}
