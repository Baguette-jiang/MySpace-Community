import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from 'react'
import {
  X,
  Plus,
  ArrowRight,
  Check,
  GripVertical,
  Flag,
  ChevronDown,
  Inbox,
  ArrowUp,
  ArrowDown,
} from 'lucide-react'
import { type Item, type Kind, kindNames, priorities } from '../shared/model'
import { fmt, diff } from '../shared/dates'
import { useApp } from './app'
export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button className={'icon ' + className} type="button" title={label} aria-label={label} {...props}>
      {children}
    </button>
  )
}
export function Modal({
  title,
  onClose,
  children,
  wide = false,
  compact = false,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
  compact?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    const prev = document.activeElement as HTMLElement
    if (!el.open) el.showModal()
    el.querySelector<HTMLElement>('[data-focus]')?.focus()
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = ''
      prev?.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : compact ? 'compact' : ''}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="dialog-box">
        <div className="dialog-title">
          <h2>{title}</h2>
          <IconButton label="关闭" onClick={onClose}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Head({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}
export function Add({
  kind,
  label,
  props,
  small = false,
}: {
  kind: Kind
  label?: string
  props?: Partial<Item>
  small?: boolean
}) {
  const { create } = useApp()
  return small ? (
    <IconButton label={label || '新建' + kindNames[kind]} onClick={() => create(kind, props)}>
      <Plus />
    </IconButton>
  ) : (
    <button className="primary" onClick={() => create(kind, props)}>
      <Plus />
      {label || '新建' + kindNames[kind]}
    </button>
  )
}
export function Empty({
  title = '暂无记录',
  hint,
  children,
}: {
  title?: string
  hint?: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <Inbox />
      <strong>{title}</strong>
      {hint && <p>{hint}</p>}
      {children}
    </div>
  )
}
export function Tabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly T[]
  value: string
  onChange: (v: T) => void
}) {
  return (
    <div className="tabs">
      {options.map((o) => (
        <button
          type="button"
          className={o === value ? 'selected' : ''}
          key={o}
          onClick={() => onChange(o)}
        >
          {o}
        </button>
      ))}
    </div>
  )
}
export function Choose({
  options,
  value,
  onChange,
  label,
  empty,
}: {
  options: readonly string[] | string[][]
  value: string
  onChange: (v: string) => void
  label: string
  empty?: string
}) {
  return (
    <span className="select">
      <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((o) =>
          typeof o === 'string' ? (
            <option key={o}>{o}</option>
          ) : (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ),
        )}
      </select>
      <ChevronDown />
    </span>
  )
}
export const hues = ['green', 'blue', 'amber', 'purple', 'rose', 'teal']
export function tone(area: string) {
  const i = ['学业', '就业', '工作', '财务', '生活'].indexOf(area)
  return hues[i < 0 ? [...area].reduce((s, v) => s + v.charCodeAt(0), 0) % 6 : i]
}
export function Chip({ area }: { area: string }) {
  return area ? <span className={'chip ' + tone(area)}>{area}</span> : null
}
export function Bar({ value, color = 'green' }: { value: number; color?: string }) {
  return (
    <div className={'bar ' + color} role="progressbar" aria-valuenow={value}>
      <i style={{ width: Math.max(0, Math.min(100, value)) + '%' }} />
    </div>
  )
}
export function TaskLine({
  item: i,
  grip = false,
  brief = false,
}: {
  item: Item
  grip?: boolean
  brief?: boolean
}) {
  const { toggle, edit, today } = useApp()
  const late = i.date && i.date < today && !i.completed
  return (
    <div className={'task-line ' + (i.completed ? 'done' : '')}>
      {grip && <GripVertical className="grip" />}
      <button
        className={'check p' + i.priority}
        onClick={() => toggle(i)}
        aria-label={(i.completed ? '取消完成 ' : '完成 ') + i.title}
      >
        {i.completed && <Check />}
      </button>
      <button className="row-title ellipsis" onClick={() => edit(i)}>
        {i.title}
      </button>
      {i.focusDay === today && !i.completed ? (
        <Flag className="accent-flag small" aria-label="今日聚焦" />
      ) : (
        i.priority === 3 && <Flag className="urgent small" />
      )}
      <Chip area={i.area} />
      {(i.date || i.time) && (
        <span className={'row-time ' + (late ? 'urgent' : '')}>
          {late
            ? '逾期 ' + diff(today, i.date) + ' 天'
            : i.date !== today
              ? fmt(i.date, 'M/d')
              : i.time || (!brief ? '今天' : '')}
        </span>
      )}
    </div>
  )
}
export function SimpleLine({ item, sub, action }: { item: Item; sub?: string; action?: ReactNode }) {
  const { edit } = useApp()
  return (
    <div className="simple-line">
      <button className="grow left" onClick={() => edit(item)}>
        <span className="ellipsis">{item.title}</span>
        <small className="ellipsis">
          {sub ?? [kindNames[item.kind], item.status, item.date].filter(Boolean).join(' · ')}
        </small>
      </button>
      <Chip area={item.area} />
      {action || (
        <IconButton label={'打开 ' + item.title} onClick={() => edit(item)}>
          <ArrowRight />
        </IconButton>
      )}
    </div>
  )
}
export function reorder<T>(list: T[], from: number, to: number) {
  const copy = list.slice()
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return copy
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}
export function Move({ at, size, onMove }: { at: number; size: number; onMove: (to: number) => void }) {
  return (
    <div className="actions tight">
      <IconButton label="上移" disabled={at === 0} onClick={() => onMove(at - 1)}>
        <ArrowUp />
      </IconButton>
      <IconButton label="下移" disabled={at === size - 1} onClick={() => onMove(at + 1)}>
        <ArrowDown />
      </IconButton>
    </div>
  )
}
// With focusSlots, the list starts with today's focus: a task dropped into one of those slots
// becomes today's focus and one moved out of them loses it. Other focus days are kept.
export function DragList({
  items,
  children,
  focusSlots = false,
}: {
  items: Item[]
  children: (i: Item) => ReactNode
  focusSlots?: boolean
}) {
  const { save, today } = useApp()
  return items.map((i, n) => (
    <div
      key={i.id}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/dash-id', i.id)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const id = e.dataTransfer.getData('text/dash-id')
        const pos = items.findIndex((a) => a.id === id)
        if (pos < 0 || pos === n) return
        const ranks = items.map((a) => a.rank).sort((a, b) => a - b)
        void save(
          {
            items: reorder(items, pos, n).map((r, index) => ({
              ...r,
              rank: ranks[index] + index / 100,
              ...(focusSlots && items.some((row) => row.focusDay === today)
                ? {
                    focusDay:
                      items[index].focusDay === today ? today : r.focusDay === today ? '' : r.focusDay,
                  }
                : {}),
            })),
          },
          '已调整顺序',
          true,
        )
      }}
    >
      {children(i)}
    </div>
  ))
}
export function Priority({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <Choose
      label="优先级"
      value={String(value)}
      options={priorities.map((p, n): [string, string] => [String(n), p])}
      onChange={(v) => onChange(+v)}
    />
  )
}
