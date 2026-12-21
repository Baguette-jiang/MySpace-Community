import { createPortal } from 'react-dom'
import {
  useContext,
  createContext,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react'
import {
  active,
  make,
  nowISO,
  localDate,
  elapsed,
  type State,
  type Page,
  type Kind,
  type Item,
  type Prefs,
  type Space,
  type Changes,
  type Timer,
  type Upload,
  kindNames,
  pages,
} from '../shared/model'
import { toggleTask } from '../shared/dates'
import { CheckCircle2, AlertCircle, LoaderCircle } from 'lucide-react'
import { Shell } from './Shell'
import { Editor } from './Editor'
import { Command, QuickCreate, TimerPanel, LayoutPanel, QuickBill } from './Panels'
import { newItem } from './fields'
import { phone, native, deviceAPI } from './mobile'
import { SyncPanel } from './SyncPanel'
import { DayReview } from './DayReview'
import { Assistant } from './Assistant'

export type Panel =
  | 'assistant'
  | 'assistantSettings'
  | 'daily'
  | 'sync'
  | 'command'
  | 'quick'
  | 'bill'
  | 'timer'
  | 'layout'
  | 'capture'
  | 'trash'
  | 'recent'
  | 'favorites'
  | 'archive'
export type Controller = {
  state: State
  space: Space
  items: Item[]
  live: Item[]
  page: Page
  area: string
  today: string
  now: number
  dark: boolean
  busy: boolean
  go: (p: Page, a?: string) => void
  switchSpace: () => void
  open: (p: Panel | null) => void
  edit: (item: Item | null) => void
  create: (kind: Kind, props?: Partial<Item>) => void
  save: (changes: Changes, message?: string, undo?: boolean) => Promise<boolean>
  preferences: (p: Partial<Prefs>, msg?: string) => Promise<boolean>
  toggle: (i: Item) => void
  remove: (i: Item[]) => Promise<boolean>
  notice: (msg: string, error?: boolean) => void
  api: <T>(path: string, body?: unknown, signal?: AbortSignal) => Promise<T>
  restored: (s: State) => void
  synchronized: (s: State) => void
  runTimer: (i?: Item, kind?: Timer['kind']) => void
  finishTimer: () => Promise<void>
}
export const Context = createContext<Controller | null>(null)
export function useApp() {
  return useContext(Context)!
}
type Toast = { msg: string; error?: boolean; undo?: Changes }
function route() {
  const [p, a] = location.hash.slice(1).split('/')
  let area = ''
  try {
    if (p === 'projects' && a) area = decodeURIComponent(a)
    if (p === 'settings' && (a === 'backups' || a === 'modules')) area = a
  } catch {}
  return { page: (Object.hasOwn(pages, p) ? p : 'home') as Page, area }
}
export function App() {
  const space: Space = !phone && sessionStorage.getItem('space') === 'demo' ? 'demo' : 'main'
  const [state, setState] = useState<State>()
  const [error, setError] = useState('')
  const [nav, setNav] = useState(route)
  const [toast, setToast] = useState<Toast>()
  const [panel, open] = useState<Panel | null>(null)
  const [item, setItem] = useState<Item | null>(null)
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  const [system, setSystem] = useState(matchMedia('(prefers-color-scheme:dark)').matches)
  const lock = useRef(false)
  const dark = state?.prefs.theme === 'dark' || (state?.prefs.theme === 'system' && system)
  const base = '/api/' + space + '/'
  async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    if (phone) return deviceAPI(path, body) as T
    const file = body instanceof File
    const r = await fetch(
      base + path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            signal,
            headers: {
              'Content-Type': file ? 'application/octet-stream' : 'application/json',
              'X-MySpace': '1',
            },
            body: file ? body : JSON.stringify(body),
          },
    )
    const result = await r.json()
    if (!r.ok) throw Error(result.error || '请求失败')
    return result
  }
  useEffect(() => {
    api<State>('state')
      .then(setState)
      .catch((e) => setError(String(e)))
    const id = setInterval(() => setNow(Date.now()), 30000)
    const media = matchMedia('(prefers-color-scheme:dark)')
    function update() {
      setSystem(media.matches)
    }
    function change() {
      setNav(route())
      open(null)
      setItem(null)
      window.scrollTo(0, 0)
    }
    media.addEventListener('change', update)
    window.addEventListener('hashchange', change)
    return () => {
      clearInterval(id)
      window.removeEventListener('hashchange', change)
      media.removeEventListener('change', update)
    }
  }, [])
  useEffect(() => {
    if (!state?.timer?.running) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [state?.timer?.running])
  useEffect(() => {
    if (!native?.takeTarget || !state) return
    const follow = () => {
      setNow(Date.now())
      // Keep the pending destination until an open editor or other dialog is closed.
      if (item || panel || busy) return
      const target = native?.takeTarget?.()
      if (!target) return
      if (target === 'calendar' || target === 'tasks') {
        go(target)
        return
      }
      const record = state.items.find(
        (r) => r.id === target && active(r) && ['event', 'task'].includes(r.kind),
      )
      if (record) edit(record)
      else notice('这条记录已移除或归档。')
    }
    follow()
    window.addEventListener('phone-resume', follow)
    return () => window.removeEventListener('phone-resume', follow)
  }, [state, item, panel, busy])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(undefined), toast.undo || toast.error ? 6500 : 2700)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    const color = state?.prefs.accent || '#286e54'
    document.documentElement.style.setProperty('--brand', color)
    document.title = (space === 'demo' ? '演示 · ' : '') + pages[nav.page] + ' · 自留地'
  }, [dark, nav.page, state?.prefs.accent])
  useLayoutEffect(() => {
    function keyboard(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'k' && !item && (!panel || panel === 'command')) {
        e.preventDefault()
        open(panel === 'command' ? null : 'command')
        return
      }
      if (item || panel) return
      if (mod && e.shiftKey && e.code === 'Space') {
        e.preventDefault()
        open('capture')
        return
      }
      if (
        mod ||
        e.altKey ||
        (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')
      )
        return
      if (e.key === 'q') {
        e.preventDefault()
        open('capture')
      }
      if (e.key === 'b') {
        e.preventDefault()
        open('bill')
      }
      if (e.key === 't') {
        e.preventDefault()
        create('task')
      }
      if (e.key === 'n') {
        e.preventDefault()
        create('note')
      }
      if (e.key === '/') {
        e.preventDefault()
        open('command')
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [item, panel, state, nav.area])
  function notice(msg: string, error = false) {
    setToast({ msg, error })
  }
  function edit(i: Item | null) {
    open(null)
    setItem(i)
    if (i && state?.items.some((a) => a.id === i.id)) {
      const key = space + '-recent'
      const recents = (localStorage.getItem(key) || '').split(',').filter((k) => k && k !== i.id)
      localStorage.setItem(key, [i.id, ...recents].slice(0, 25).join(','))
    }
  }
  function create(kind: Kind, props: Partial<Item> = {}) {
    edit(newItem(kind, { ...(nav.page === 'projects' && nav.area ? { area: nav.area } : {}), ...props }))
  }
  if (!state)
    return (
      <main className="loading">
        <img src="/sprout.svg" width="46" alt="" />
        {error ? (
          <>
            <h2>无法打开本地工作空间</h2>
            <p>{error}</p>
            <button className="primary" onClick={() => location.reload()}>
              重新连接
            </button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            正在打开自留地
          </>
        )}
      </main>
    )
  const { items, prefs, timer } = state
  const today = localDate(new Date(now))
  async function save(changes: Changes, message = '', undo = false) {
    if (lock.current) {
      notice('正在保存，请稍后重试', true)
      return false
    }
    lock.current = true
    setBusy(true)
    try {
      const before: Changes = {}
      if (undo) {
        if (changes.items)
          before.items = changes.items.map(
            (i) => items.find((x) => x.id === i.id) || { ...i, deleted: nowISO() },
          )
        if (changes.prefs) before.prefs = prefs
        if (changes.timer !== undefined) before.timer = timer
      }
      const result = await api<State>('change', { rev: state!.rev, ...changes })
      setState(result)
      setToast(message ? { msg: message, undo: undo ? before : undefined } : undefined)
      return true
    } catch (e) {
      notice(e instanceof Error ? e.message : '无法保存，请检查本地服务', true)
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  function preferences(p: Partial<Prefs>, msg = '') {
    return save({ prefs: { ...prefs, ...p } }, msg)
  }
  function go(p: Page, a = '') {
    open(null)
    edit(null)
    location.hash = p + (a ? '/' + encodeURIComponent(a) : '')
  }
  async function remove(rows: Item[]) {
    if (
      !confirm(
        '将“' +
          rows[0].title +
          '”' +
          (rows.length > 1 ? '等 ' + rows.length + ' 条记录' : '') +
          '移至回收站？可随时恢复。',
      )
    )
      return false
    return save({ items: rows.map((i) => ({ ...i, deleted: nowISO() })) }, '已移至回收站', true)
  }
  function toggle(i: Item) {
    void save(
      { items: toggleTask(i, items) },
      i.completed ? '已恢复待办' : i.repeat ? '已完成，已检查下一期任务' : '任务已完成',
      true,
    )
  }
  function switchSpace() {
    sessionStorage.setItem('space', space === 'main' ? 'demo' : 'main')
    location.hash = 'home'
    location.reload()
  }
  function runTimer(i?: Item, kind: Timer['kind'] = '专注') {
    if (!timer) {
      const project = i?.kind === 'project' ? i.id : i?.project || ''
      void save({
        timer: {
          title: i?.title || kind,
          related: i?.id || '',
          project,
          kind,
          start: Date.now(),
          elapsed: 0,
          running: true,
          target: prefs.focusMinutes * 60,
        },
      })
    }
    edit(null)
    open('timer')
  }
  async function finishTimer() {
    if (!timer) return
    const seconds = Math.max(1, elapsed(timer))
    const ref = items.find((r) => r.id === timer.related)
    const entry = make('session', timer.title, {
      date: localDate(),
      project: timer.project,
      links: timer.related ? [timer.related] : [],
      area: ref?.area || '',
      status: timer.kind,
      fields: { seconds: String(seconds), minutes: String(+(seconds / 60).toFixed(2)) },
    })
    if (await save({ items: [entry], timer: null }, '已保存计时记录', true)) open(null)
  }
  const archivedAreas = new Set(prefs.custom.filter((c) => c.archived).map((c) => c.area))
  const archivedWork = new Set(
    items.filter((w) => w.kind === 'workspace' && !active(w)).map((w) => w.id),
  )
  const ctrl: Controller = {
    state,
    space,
    items,
    live: items.filter(
      (i) =>
        active(i) &&
        !archivedAreas.has(i.area) &&
        !archivedWork.has(i.fields.workspace) &&
        !i.links.some((id) => archivedWork.has(id)),
    ),
    ...nav,
    today,
    now,
    dark,
    busy,
    go,
    switchSpace,
    open,
    edit,
    create,
    save,
    preferences,
    toggle,
    remove,
    notice,
    api,
    synchronized: (s) => {
      setState(s)
      setToast(undefined)
    },
    restored: (s) => {
      setState(s)
      open(null)
      notice('已恢复备份，原数据已保留快照')
    },
    runTimer,
    finishTimer,
  }
  return (
    <Context.Provider value={ctrl}>
      <Shell />
      {space === 'main' && (panel === 'assistant' || panel === 'assistantSettings') && (
        <Assistant settings={panel === 'assistantSettings'} />
      )}
      {panel === 'daily' && <DayReview />}
      {panel === 'sync' && <SyncPanel />}
      {item && <Editor key={item.id} initial={item} />}
      {panel === 'quick' && <QuickCreate />}
      {panel === 'bill' && <QuickBill />}
      {panel === 'timer' && <TimerPanel />}
      {panel === 'layout' && <LayoutPanel />}
      {panel && ['command', 'capture', 'recent', 'trash', 'archive', 'favorites'].includes(panel) && (
        <Command mode={panel} />
      )}
      {toast &&
        createPortal(
          <aside
            className={'toast ' + (toast.error ? 'error' : '')}
            role="status"
            onClick={() => !toast.undo && setToast(undefined)}
          >
            {toast.error ? <AlertCircle /> : <CheckCircle2 />}
            <span>{toast.msg}</span>
            {toast.undo && <button onClick={() => save(toast.undo!, '已撤销')}>撤销</button>}
          </aside>,
          ((item || panel) && document.querySelector('dialog[open]')) || document.body,
        )}
    </Context.Provider>
  )
}
export function label(i: Item) {
  return kindNames[i.kind] + ' · ' + i.title
}
export function saveDownload(filename: string, content: string, type = 'text/plain') {
  if (native) return native.saveText(filename, content)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
}
export async function asUpload(file: File, owner: string): Promise<Upload> {
  if (file.size > 25 * 1024 * 1024) throw Error('附件最大 25 MB')
  const bytes = await new Promise<string>((ok, fail) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(',')[1])
    r.onerror = () => fail(Error('读取失败'))
    r.readAsDataURL(file)
  })
  return { id: crypto.randomUUID(), owner, name: file.name, type: file.type, bytes }
}
export type Children = { children: ReactNode }
