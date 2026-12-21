import { createHash } from 'node:crypto'
import { type Item } from '../shared/model.ts'
import { type Base, type Decisions, type Summary, type Clash } from '../shared/sync.ts'
function normalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(normalize)
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, val]) => [k, normalize(val)]),
    )
  return v
}
// Timestamps are device-local bookkeeping. Never use their ordering to pick a winner.
export function fingerprint(i: Item) {
  const content = { ...i, updated: '' }
  return createHash('sha256')
    .update(JSON.stringify(normalize(content)))
    .digest('hex')
}
export function baseline(rows: Item[]): Base {
  return Object.fromEntries(rows.map((i) => [i.id, fingerprint(i)]))
}
export function planSync(pc: Item[], phone: Item[], base: Base) {
  const left = new Map(pc.map((i) => [i.id, i]))
  const right = new Map(phone.map((i) => [i.id, i]))
  const put = new Map<string, Item>()
  const conflicts: Clash[] = []
  let toPhone = 0,
    trashPC = 0,
    trashPhone = 0
  for (const id of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(id),
      b = right.get(id)
    const x = a && fingerprint(a),
      y = b && fingerprint(b),
      old = base[id]
    if (x === y) continue
    // Absence is not a deletion. Only explicit tombstones propagate deletions.
    if (!a || !b) {
      if (old) {
        conflicts.push({
          id,
          desktop: a || null,
          phone: b || null,
          reason: '曾同步的记录在一端缺失，请确认是否保留',
        })
        continue
      }
      if (b) put.set(id, b)
      else toPhone++
      continue
    }
    if (old && x === old) {
      if (!a.deleted && b.deleted) trashPC++
      put.set(id, b)
      continue
    }
    if (old && y === old) {
      if (!b.deleted && a.deleted) trashPhone++
      toPhone++
      continue
    }
    conflicts.push({
      id,
      desktop: a,
      phone: b,
      reason: a.deleted || b.deleted ? '删除与修改冲突' : '两端都改过这条记录',
    })
  }
  const summary: Summary = {
    toPC: put.size,
    toPhone,
    trashPC,
    trashPhone,
    conflicts,
    pcCount: pc.length,
    phoneCount: phone.length,
  }
  function decide(decisions: Decisions) {
    const result = new Map(put)
    for (const c of conflicts) {
      const pick = decisions[c.id]
      if (pick !== 'phone' && pick !== 'desktop') throw Error('请处理每一条冲突')
      const selected = pick === 'phone' ? c.phone : c.desktop
      if (!selected) throw Error('缺失的记录不能当作删除，请保留可用版本')
      if (pick === 'phone') result.set(c.id, selected)
    }
    // Completing the same recurring task offline can create two children with different IDs.
    // Suppress the second child only for otherwise identical automatic instances.
    const children = new Map<string, Item>()
    for (const i of left.values())
      if (i.kind === 'task' && i.fields.previous && !i.deleted) children.set(i.fields.previous, i)
    for (const i of result.values()) {
      if (i.kind !== 'task' || i.deleted || !i.fields.previous || left.has(i.id)) continue
      const sibling = children.get(i.fields.previous)
      if (!sibling) continue
      const normalizeChild = (r: Item) => fingerprint({ ...r, id: i.id, rank: 0, created: '' })
      if (
        normalizeChild(sibling) === normalizeChild(i) &&
        !phone.some(
          (r) => r.parent === i.id || r.links.includes(i.id) || Object.values(r.fields).includes(i.id),
        )
      )
        result.delete(i.id)
    }
    return [...result.values()]
  }
  return { summary, decide }
}
