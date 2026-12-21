import {
  defaults,
  changeSchema,
  prefSchema,
  timerSchema,
  nowISO,
  type State,
  type Item,
} from '../shared/model'
import {
  baseSchema,
  records,
  resultSchema,
  version,
  validBody,
  type Ticket,
  type Base,
} from '../shared/sync'
import { z } from 'zod'
import { AssistantError, keyError, sizeError, statusMessage } from '../shared/assistant'

type DeviceBridge = {
  reminderStatus?: () => string
  openReminderSettings?: (action: 'allow' | 'settings' | 'exact' | 'channel', mode: string) => void
  testReminder?: (mode: string) => boolean
  addWidget?: (type: 'tasks' | 'events') => void
  takeTarget?: () => string
  protectAI?: (id: string, endpoint: string, key: string) => void
  chatAI?: (id: string, endpoint: string, credential: string, sealed: boolean, body: string) => void
  cancelAI?: (id: string) => void
  integrity?: () => boolean
  read: (previous: boolean) => string
  write: (payload: string, rev: number, checkpoint: boolean) => boolean
  send: (
    key: string,
    host: string,
    port: number,
    pin: string,
    token: string,
    client: string,
    op: string,
    body: string,
  ) => void
  take: (key: string) => string
  saveText: (name: string, text: string) => void
}
declare global {
  interface Window {
    MySpaceNative?: DeviceBridge
    finishExchange?: (key: string) => void
  }
}
export const native = window.MySpaceNative
export const phone = !!native
const localSchema = z.object({
  rev: z.number().int().nonnegative(),
  items: records,
  prefs: prefSchema,
  timer: timerSchema.nullable(),
  files: z.array(z.never()),
  base: baseSchema,
  workspace: z.string().uuid().optional(),
  synced: z.string(),
  dirty: z.array(z.string().uuid()),
})
type LocalData = z.infer<typeof localSchema>
let data: LocalData
function read(raw: string): LocalData {
  return raw
    ? localSchema.parse(JSON.parse(raw))
    : { rev: 0, items: [], prefs: defaults, timer: null, files: [], base: {}, synced: '', dirty: [] }
}
export function current(): State {
  const { rev, items, prefs, timer, files } = data
  return { rev, items, prefs, timer, files }
}
export function phoneInfo() {
  return { synced: data.synced, dirty: data.dirty.length, workspace: data.workspace }
}
export function inspectPhone() {
  const raw = native?.read(false)
  if (!raw || !native?.integrity?.()) throw Error('数据库检查未通过，请保留应用数据并先导出记录。')
  const d = read(raw)
  const previous = native.read(true)
  if (previous) read(previous)
  return { size: new TextEncoder().encode(raw).byteLength, count: d.items.length, previous: !!previous }
}
function write(d: LocalData, checkpoint = false) {
  const value = validBody(d, 24 * 1024 * 1024)
  if (!native?.write(value, data.rev, checkpoint))
    throw Error('手机写入失败，请检查存储空间或重新打开应用。')
  data = d
  return current()
}
export function deviceAPI(path: string, body?: unknown): State {
  if (path === 'state') {
    const raw = native!.read(false)
    if (typeof raw !== 'string') throw Error('无法读取手机数据库，请重启应用，切勿清除数据')
    data = read(raw)
    return raw ? current() : write({ ...data, rev: 1 })
  }
  if (path !== 'change') throw Error('这项操作请在电脑上进行')
  const c = changeSchema.parse(body)
  if (c.rev !== data.rev) throw Error('记录已变化，请重新打开')
  if (c.files?.length) throw Error('请在电脑上添加附件')
  const byId = new Map(data.items.map((row) => [row.id, row]))
  const dirty = new Set(data.dirty)
  for (const row of c.items || []) {
    byId.set(row.id, { ...row, updated: nowISO() })
    dirty.add(row.id)
  }
  if (byId.size > 30000) throw Error('手机最多储存 30000 条记录。')
  return write({
    ...data,
    rev: data.rev + 1,
    items: [...byId.values()],
    dirty: [...dirty],
    prefs: c.prefs || data.prefs,
    timer: c.timer === undefined ? data.timer : c.timer,
  })
}
export function beforeSync(): State {
  const raw = native!.read(true)
  if (!raw) throw Error('没有可恢复的手机快照')
  return write({ ...read(raw), rev: data.rev + 1 }, true)
}
const pending = new Map<string, (s: string) => void>()
if (native)
  window.finishExchange = (key) => {
    const body = native.take(key)
    pending.get(key)?.(body)
    pending.delete(key)
  }
export function assistantCall(invoke: (bridge: DeviceBridge, id: string) => void, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const id = crypto.randomUUID()
    const cleanup = () => {
      pending.delete(id)
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      cleanup()
      reject(new AssistantError(statusMessage(408)))
      native?.cancelAI?.(id)
    }
    const timer = setTimeout(cancel, 60000)
    if (signal.aborted) return cancel()
    signal.addEventListener('abort', cancel)
    pending.set(id, (s) => {
      cleanup()
      if (typeof s === 'string' && !s.startsWith('!')) return resolve(s)
      const message =
        s === '!key'
          ? keyError
          : s === '!large'
            ? sizeError
            : statusMessage(s === '!timeout' ? 408 : Number(s?.slice(1)))
      reject(new AssistantError(message))
    })
    try {
      invoke(native!, id)
    } catch {
      cleanup()
      reject(new AssistantError('手机未能启动 AI 助手，请检查安装包版本。'))
    }
  })
}
export function request(
  ticket: Ticket,
  client: string,
  op: 'offer' | 'result' | 'ack' | 'cancel',
  payload = '{}',
) {
  return new Promise<string>((resolve, reject) => {
    const id = crypto.randomUUID()
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(Error('连接超时，请检查手机和电脑是否能互相访问'))
    }, 35000)
    pending.set(id, (s) => {
      clearTimeout(timer)
      if (s === '!' || typeof s !== 'string')
        reject(Error('未能连接或同步已结束。请检查 Wi-Fi、电脑防火墙和系统时间，再重新扫码。'))
      else resolve(s)
    })
    try {
      native!.send(id, ticket.host, ticket.port, ticket.pin, ticket.token, client, op, payload)
    } catch {
      pending.delete(id)
      clearTimeout(timer)
      reject(Error('未能启动传输，请重新打开应用再试。'))
    }
  })
}
export function offer(ticket: Ticket, client: string) {
  if (data.workspace && data.workspace !== ticket.workspace)
    throw Error('这不是上次同步的电脑空间，已停止发送。更换电脑请先迁移原备份。')
  return validBody({
    v: version,
    space: 'main',
    workspace: ticket.workspace,
    client,
    items: data.items,
    base: data.base,
  })
}
export function applyResult(ticket: Ticket, rev: number, json: string) {
  if (rev !== data.rev) throw Error('同步期间手机记录有变化，请重新扫码')
  const result = resultSchema.parse(JSON.parse(json))
  if (result.workspace !== ticket.workspace || !matches(result.items, result.base))
    throw Error('收到的数据不完整，未修改手机')
  return write(
    {
      ...data,
      rev: rev + 1,
      items: result.items,
      base: result.base,
      workspace: result.workspace,
      synced: nowISO(),
      dirty: [],
    },
    true,
  )
}
function matches(rows: Item[], base: Base) {
  return Object.keys(base).length === rows.length && rows.every((r) => !!base[r.id])
}
