import { day } from './dates.ts'
import { localDate, type Snapshot, type SystemInfo } from './model.ts'
import { z } from 'zod'
export type Inspection = { ok: boolean; message: string }
export type Health = { database: Inspection; backup: Inspection; at: string; name: string }
export const cleanRequest = z.object({ names: z.array(z.string().max(100)).min(1).max(5000) }).strict()
export const bytesOf = (list: Snapshot[]) => list.reduce((sum, s) => sum + s.size, 0)
export function cleanupChoices(list: Snapshot[], today = localDate()) {
  const before = day(-30, today)
  return list
    .filter((s) => s.name.startsWith('auto-'))
    .sort((a, b) => b.created.localeCompare(a.created))
    .slice(7)
    .filter((s) => s.name.slice(5, 15) < before && localDate(new Date(s.created)) < before)
}
export function reminder(info: SystemInfo, today = localDate()) {
  if (info.autoError) return info.autoError
  const snaps = info.snapshots
  const last = snaps[0]
  if (!last) return '未找到备份，请先创建一份完整备份。'
  if (info.available !== null && info.available < Math.max(100 * 1024 * 1024, 2 * last.size))
    return '备份磁盘剩余空间较少，请检查可用空间。'
  if (localDate(new Date(last.created)) < day(-1, today)) return '最近两天没有新备份，请检查备份位置。'
  const manual = snaps.find((s) => s.name.startsWith('manual-'))
  if (localDate(new Date((manual || snaps[snaps.length - 1]).created)) <= day(-7, today))
    return '建议做一次手动备份，并下载到另一块磁盘。'
  return ''
}
