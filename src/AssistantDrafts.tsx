import { useState } from 'react'
import { CalendarDays, Inbox, ListChecks, NotebookPen, Pencil, X, Check } from 'lucide-react'
import { fmt, weekday } from '../shared/dates'
import { recordSchema, type Item } from '../shared/model'
import { visibleFields, type Draft as ModelDraft } from '../shared/assistant'
import { ReminderEditor } from './PhoneTools'
import { phone } from './mobile'
import { newItem } from './fields'
import { IconButton } from './ui'

// Only an explicit switch in this editor can set an alarm. The model schema omits it.
type Draft = ModelDraft & { localReminder?: string }

const types = {
  inbox: { label: '想法 · 收件箱', icon: Inbox },
  event: { label: '日程', icon: CalendarDays },
  task: { label: '任务', icon: ListChecks },
  note: { label: '笔记', icon: NotebookPen },
}

function issue(d: Draft) {
  if (!d.title.trim()) return '请填写标题。'
  if (d.kind === 'event' && !d.date) return '请补充日程日期，或改为想法。'
  if (d.time && !d.date) return '请补充日期或清空时间。'
  if (d.endTime && !d.time) return '请补充开始时间。'
  if (d.endDate && d.endDate < d.date) return '结束日期不能早于开始日期。'
  if (d.endTime && (!d.endDate || d.endDate === d.date) && d.endTime < d.time)
    return '结束时间不能早于开始时间。'
  return ''
}

function when(d: Draft) {
  if (!d.date) return d.kind === 'task' ? '未设截止日期' : ''
  return (
    (d.kind === 'task' ? '截止 ' : '') +
    fmt(d.date, 'yyyy年M月d日') +
    ' ' +
    weekday(d.date) +
    ' ' +
    d.time +
    (d.endDate || d.endTime ? ' – ' : '') +
    (d.endDate && d.endDate !== d.date ? fmt(d.endDate, 'yyyy年M月d日') + ' ' : '') +
    d.endTime
  )
}

function Card({
  draft,
  change,
  remove,
  disabled,
}: {
  draft: Draft
  change: (d: Draft) => void
  remove: () => void
  disabled: boolean
}) {
  const [edit, setEdit] = useState(!!issue(draft))
  const { label, icon: Icon } = types[draft.kind]
  const patch = (fields: Partial<Draft>) => change({ ...draft, ...fields })
  const problem = issue(draft)
  return (
    <section className="ai-card" aria-label={label + '草稿'}>
      <div className="ai-actions">
        <Icon />
        <b>{label}</b>
        <span className="grow" />
        <button className="link" disabled={disabled} onClick={() => setEdit(!edit)} aria-expanded={edit}>
          {edit ? <Check /> : <Pencil />}
          {edit ? '收起' : '修改'}
        </button>
        <IconButton label={'移除草稿 ' + draft.title} disabled={disabled} onClick={remove}>
          <X />
        </IconButton>
      </div>
      {edit ? (
        <fieldset className="ai-fields" disabled={disabled}>
          <label>
            记录类型
            <select
              value={draft.kind}
              onChange={(e) =>
                change(visibleFields({ ...draft, kind: e.target.value as Draft['kind'] }))
              }
            >
              {Object.entries(types).map(([id, t]) => (
                <option key={id} value={id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            标题
            <input
              value={draft.title}
              maxLength={256}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          {(draft.kind === 'event' || draft.kind === 'task') && (
            <>
              <label>
                {draft.kind === 'task' ? '截止日期' : '日程日期'}
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => patch({ date: e.target.value })}
                />
              </label>
              <label>
                {draft.kind === 'task' ? '截止时间' : '开始时间'}
                <input
                  type="time"
                  value={draft.time}
                  onChange={(e) => patch({ time: e.target.value })}
                />
              </label>
            </>
          )}
          {draft.kind === 'event' && (
            <>
              <label>
                结束日期（可选）
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(e) => patch({ endDate: e.target.value })}
                />
              </label>
              <label>
                结束时间（可选）
                <input
                  type="time"
                  value={draft.endTime}
                  onChange={(e) => patch({ endTime: e.target.value })}
                />
              </label>
            </>
          )}
          <label className="full">
            正文
            <textarea
              rows={2}
              value={draft.body}
              maxLength={4000}
              onChange={(e) => patch({ body: e.target.value })}
            />
          </label>
        </fieldset>
      ) : (
        <>
          <h3>{draft.title}</h3>
          {when(draft) && <p className="ai-when">{when(draft)}</p>}
          {draft.body && <p>{draft.body}</p>}
        </>
      )}
      {phone && draft.kind === 'event' && (
        <fieldset disabled={disabled} className="ai-reminder">
          <ReminderEditor
            item={{
              kind: 'event',
              date: draft.date,
              time: draft.time,
              repeat: '',
              fields: { androidReminder: draft.localReminder || '' },
            }}
            change={(value) => patch({ localReminder: value || undefined })}
          />
        </fieldset>
      )}
      {problem && (
        <p className="urgent" role="alert">
          {problem}
        </p>
      )}
    </section>
  )
}

export function AssistantDrafts({
  drafts,
  update,
  commit,
  disabled,
}: {
  drafts: Draft[]
  update: (drafts: Draft[]) => void
  commit: (items: Item[]) => void
  disabled: boolean
}) {
  const [error, fail] = useState('')
  function save() {
    const rows: Item[] = []
    for (const draft of drafts) {
      if (issue(draft)) return fail(issue(draft))
      const entry = newItem(draft.kind, visibleFields(draft))
      if (phone && draft.kind === 'event' && draft.localReminder)
        entry.fields.androidReminder = draft.localReminder
      const row = recordSchema.safeParse(entry)
      if (!row.success) return fail('请核对标题、日期和时间。')
      rows.push(row.data)
    }
    commit(rows)
  }
  return (
    <div className="ai-drafts">
      {drafts.map((d, i) => (
        <Card
          key={drafts.length + '-' + i}
          draft={d}
          disabled={disabled}
          remove={() => {
            fail('')
            update(drafts.filter((_, n) => n !== i))
          }}
          change={(value) => {
            fail('')
            update(drafts.map((r, n) => (n === i ? value : r)))
          }}
        />
      ))}
      {error && (
        <p className="urgent" role="alert">
          {error}
        </p>
      )}
      <div className="ai-actions">
        <small className="grow">请核对后再写入本机</small>
        <button className="primary" disabled={disabled || drafts.some(issue)} onClick={save}>
          <Check />
          确认保存 {drafts.length} 条
        </button>
      </div>
    </div>
  )
}
