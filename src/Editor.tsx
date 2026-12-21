import { parseMoney } from '../shared/finance'
import { useState, useEffect, lazy, Suspense, type FormEvent } from 'react'
import {
  History,
  Archive,
  ArchiveRestore,
  Trash2,
  Paperclip,
  Timer,
  Star,
  Pin,
  Download,
  Plus,
  FileText,
  Link2,
  X,
  Check,
} from 'lucide-react'
import { useApp, asUpload, saveDownload, label } from './app'
import { Choose, Priority, Modal, IconButton, Bar } from './ui'
import {
  kindNames,
  repeats,
  localDate,
  nowISO,
  recordSchema,
  fileSize,
  isLinked,
  secondsOf,
  duration,
  type Item,
  type Kind,
  type Upload,
} from '../shared/model'
import { projectProgress, toggleTask } from '../shared/dates'
import { specs, type Field, newItem } from './fields'
import { phone } from './mobile'
import { ReminderEditor } from './PhoneTools'
import { reminderKind } from '../shared/reminders'
import { DayDetails } from './DayReview'
const Markdown = lazy(() => import('./Markdown'))
const markdownKinds: Kind[] = ['note', 'journal', 'review', 'work']
const conversions: Kind[] = ['task', 'note', 'project', 'event', 'countdown', 'entry', 'wish']
const moneyText = (v: string) => (v ? String(Number(v) / 100) : '')

export function Editor({ initial }: { initial: Item }) {
  const { state, items, live, space, save, remove, edit, create, busy, runTimer } = useApp()
  const existing = items.find((i) => i.id === initial.id)
  const key = space + '-draft-' + (existing ? initial.id : initial.kind)
  const [draft] = useState<Item | undefined>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(key) || 'null')
      if ((s && s.updated >= initial.updated && existing) || (s && !existing)) return s
    } catch {}
  })
  const [i, set] = useState(initial)
  const [money, setMoney] = useState<Record<string, string>>({})
  const [tags, setTags] = useState(i.tags.join('，'))
  const [files, setFiles] = useState<Upload[]>([])
  const [err, setErr] = useState('')
  const [preview, show] = useState(false)
  const [query, setQuery] = useState('')
  const [dirty, mark] = useState(false)
  const [draftVisible, setDraftVisible] = useState(!!draft)
  const kind = i.kind
  const daily = kind === 'review' && i.fields.period === '日'
  const spec = daily ? { ...specs.review, dated: false, fields: [] } : specs[kind] || {}
  const isMD = markdownKinds.includes(kind)
  const attachments = state.files.filter((f) => f.owner === i.id)
  const linked = items.filter((r) => r.id !== i.id && !r.deleted && (isLinked(i, r) || isLinked(r, i)))
  const isTask = kind === 'task',
    isProject = kind === 'project'
  const timed = ['event', 'task'].includes(kind)
  const prog = projectProgress(i, items)
  const timedSeconds = linked
    .filter((r) => ['session'].includes(r.kind))
    .reduce((s, r) => s + secondsOf(r), 0)
  const options = (arr: Item[]) =>
    arr.filter((r) => r.id !== i.id).map((r): [string, string] => [r.id, r.title])
  function patch(p: Partial<Item>) {
    set((r) => ({ ...r, ...p }))
    mark(true)
    setDraftVisible(false)
  }
  function field(k: string, v: string) {
    patch({ fields: { ...i.fields, [k]: v } })
  }
  function convert(k: Kind) {
    const base = newItem(k)
    patch({
      ...base,
      id: i.id,
      title: i.title,
      body: i.body,
      area: i.area || base.area,
      date: i.date || base.date,
      project: k === 'project' ? '' : i.project,
      links: i.links,
      created: i.created,
      updated: i.updated,
      tags: i.tags,
    })
  }
  useEffect(() => {
    if (!dirty || !isMD) return
    const id = setTimeout(() => {
      try {
        localStorage.setItem(key, JSON.stringify(i))
      } catch {
        setErr('浏览器草稿空间已满，请手动保存')
      }
    }, 350)
    return () => clearTimeout(id)
  }, [dirty, i, isMD])
  function close() {
    if (dirty && !confirm('放弃本次未保存的更改？')) return
    if (dirty) localStorage.removeItem(key)
    edit(null)
  }
  async function submit(e?: FormEvent) {
    e?.preventDefault()
    setErr('')
    try {
      const fields = { ...i.fields }
      if (!fields.androidReminder) delete fields.androidReminder
      for (const [k, value] of Object.entries(money)) fields[k] = parseMoney(value)
      if (fields.seconds && existing && fields.minutes !== existing.fields.minutes) delete fields.seconds
      if (kind === 'chapter' && fields.above) {
        let ancestor = fields.above
        const chain = new Set([i.id])
        while (ancestor) {
          if (chain.has(ancestor)) throw Error('上级章节不能形成循环')
          chain.add(ancestor)
          const parent = items.find((r) => r.id === ancestor)
          if (parent?.fields.thesis !== fields.thesis) throw Error('上级章节应属于同一篇论文')
          ancestor = parent.fields.above
        }
      }
      if (kind === 'writing' && fields.chapter)
        fields.thesis = items.find((r) => r.id === fields.chapter)?.fields.thesis || fields.thesis
      if (fields.progress && (+fields.progress < 0 || +fields.progress > 100))
        throw Error('进度范围为 0 到 100')
      if (kind === 'entry' && i.status !== '转账') delete fields.to
      if (!i.repeat) delete fields.until
      if (
        kind === 'entry' &&
        i.status === '转账' &&
        (!live.some((a) => a.kind === 'account' && a.id === fields.account) ||
          !live.some((a) => a.kind === 'account' && a.id === fields.to))
      )
        throw Error('转账需要两个可用的账户，请先在财务的资产页添加账户')
      if (i.kind === 'project' && i.date && i.plan && i.date < i.plan)
        throw Error('目标日期不能早于开始日期')
      if (kind === 'collection' && Number(fields.rating) > 10) throw Error('评分上限为 10')
      if (kind === 'habit' && fields.goal && (!Number.isInteger(+fields.goal) || +fields.goal < 1))
        throw Error('目标次数应为正整数')
      if (fields.correct && +fields.correct > Number(fields.total || 0))
        throw Error('正确数量不能超过总题数')
      if (i.kind === 'event' && !i.date) throw Error('请设置日程日期')
      if (i.kind === 'task' && i.parent) {
        let parent = i.parent
        const seen = new Set([i.id])
        while (parent) {
          if (seen.has(parent)) throw Error('子任务无法循环关联')
          seen.add(parent)
          parent = items.find((r) => r.id === parent)?.parent || ''
        }
      }
      const data = {
        ...i,
        title: i.title.trim(),
        fields,
        tags: [...new Set(tags.split(/[,，\s]+/).filter(Boolean))],
      }
      const done = ['已完成', '已掌握', '已读', '已实现', '已结束'].includes(data.status)
      if (spec.status)
        data.completed = done
          ? fields.finished
            ? new Date(fields.finished + 'T12:00:00').toISOString()
            : data.completed || nowISO()
          : ''
      const check = recordSchema.safeParse(data)
      if (!check.success) throw Error(check.error.issues[0].message)
      const updates =
        isTask && done && !existing?.completed
          ? toggleTask({ ...check.data, completed: '' }, items)
          : [check.data]
      if (
        await save(
          { items: updates, files },
          existing ? '修改已保存' : '已添加' + kindNames[kind],
          files.length === 0,
        )
      ) {
        localStorage.removeItem(key)
        edit(null)
      } else setErr('未能保存，请检查数据、附件大小或刷新页面后重试。')
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败')
    }
  }
  function renderField([k, name, t]: Field) {
    const value = i.fields[k] || ''
    const moneyField = t === 'money'
    return (
      <label key={k} className={t === 'textarea' ? 'full' : ''}>
        {name}
        {t === 'textarea' ? (
          <textarea rows={2} value={value} onChange={(e) => field(k, e.target.value)} />
        ) : typeof t === 'object' ? (
          <Choose
            label={name}
            value={value}
            options={t}
            empty={k === 'eligibility' ? '待确认' : '请选择'}
            onChange={(v) => field(k, v)}
          />
        ) : t && Object.hasOwn(kindNames, t) ? (
          <Choose
            label={name}
            value={value}
            options={options(items.filter((r) => r.kind === t && !r.deleted))}
            empty="未关联"
            onChange={(v) => field(k, v)}
          />
        ) : (
          <input
            type={moneyField ? 'number' : t || 'text'}
            step={moneyField ? '0.01' : 'any'}
            min={t === 'number' ? '0' : undefined}
            value={moneyField ? (money[k] ?? moneyText(value)) : value}
            onChange={(e) => {
              if (moneyField) {
                setMoney({ ...money, [k]: e.target.value })
                mark(true)
              } else field(k, e.target.value)
            }}
          />
        )}
      </label>
    )
  }
  return (
    <Modal
      title={(existing ? '编辑' : '新建') + kindNames[kind]}
      onClose={close}
      wide={isMD || isProject || (!!spec.fields && spec.fields.length > 4)}
    >
      <form
        className="edit-form"
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.ctrlKey && e.key === 'Enter') {
            e.preventDefault()
            void submit()
          }
        }}
      >
        <div className="dialog-scroll">
          {draftVisible && draft && (
            <div className="callout">
              有未保存的本地草稿
              <button type="button" onClick={() => patch(draft)}>
                恢复草稿
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem(key)
                  setDraftVisible(false)
                }}
              >
                忽略
              </button>
            </div>
          )}
          {daily && <DayDetails record={i} />}
          {initial.kind === 'inbox' && (
            <label className="inline-label">
              整理为
              <Choose
                label="整理为"
                value={kind}
                options={(['inbox', ...conversions] as Kind[]).map((k) => [k, kindNames[k]])}
                onChange={(v) => convert(v as Kind)}
              />
            </label>
          )}
          {kind === 'countdown' && (
            <datalist id="countdown-suggestions">
              {['生日', '毕业', '长途旅行', '项目交付', '重要纪念日'].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          )}
          <div className="title-row">
            <input
              data-focus
              list={kind === 'countdown' ? 'countdown-suggestions' : undefined}
              aria-label="标题"
              autoComplete="off"
              className="title-input"
              value={i.title}
              onChange={(e) => patch({ title: e.target.value })}
              required
              maxLength={256}
              placeholder={spec.placeholder || '输入' + kindNames[kind] + '名称'}
            />
            <IconButton
              label={i.favorite ? '取消收藏' : '收藏'}
              className={i.favorite ? 'marked' : ''}
              onClick={() => patch({ favorite: !i.favorite })}
            >
              <Star fill={i.favorite ? 'currentColor' : 'none'} />
            </IconButton>
            <IconButton
              label={i.pinned ? '取消置顶' : '置顶'}
              className={i.pinned ? 'accent' : ''}
              onClick={() => patch({ pinned: !i.pinned })}
            >
              <Pin fill={i.pinned ? 'currentColor' : 'none'} />
            </IconButton>
          </div>
          {isProject && (
            <div className="project-info">
              <small>
                任务 {prog.count} / {prog.tasks.length}　·　投入 {duration(timedSeconds)}　·　进度{' '}
                {prog.value}%
              </small>
              <Bar value={prog.value} />
            </div>
          )}
          {isMD && (
            <div className="actions between">
              <div className="tabs">
                <button type="button" className={!preview ? 'selected' : ''} onClick={() => show(false)}>
                  编辑
                </button>
                <button type="button" className={preview ? 'selected' : ''} onClick={() => show(true)}>
                  预览
                </button>
              </div>
              <small>自动暂存草稿 · Ctrl + Enter 保存</small>
            </div>
          )}
          {preview ? (
            <Suspense fallback={<p>正在排版…</p>}>
              <Markdown
                text={i.body || '暂无内容'}
                canLeave={() => !dirty || confirm('离开当前笔记？未保存的改动仅在本机草稿中保留。')}
              />
            </Suspense>
          ) : (
            <textarea
              aria-label="正文"
              className={'body-input ' + (isMD ? 'writing' : '')}
              rows={isMD ? 10 : 3}
              placeholder={
                isMD ? '使用 Markdown 写作，输入 [[标题]] 建立链接…' : spec.body || '补充说明…'
              }
              value={i.body}
              onChange={(e) => patch({ body: e.target.value })}
            />
          )}
          <div className="form-grid">
            {kind !== 'inbox' && (
              <label>
                所属领域
                <Choose
                  label="所属领域"
                  value={i.area}
                  options={[...new Set([...state.prefs.areas, ...(i.area ? [i.area] : [])])]}
                  empty="未分类"
                  onChange={(area) => patch({ area })}
                />
              </label>
            )}
            {!isProject && kind !== 'inbox' && (
              <label>
                所属项目
                <Choose
                  label="所属项目"
                  value={i.project}
                  options={options(
                    items.filter(
                      (r) => r.kind === 'project' && !r.deleted && (!r.archived || r.id === i.project),
                    ),
                  )}
                  empty="无项目"
                  onChange={(project) =>
                    patch({ project, area: items.find((r) => r.id === project)?.area || i.area })
                  }
                />
              </label>
            )}
            {spec.status && (
              <label>
                {kind === 'entry' ? '收支类型' : kind === 'journal' ? '心情' : '状态'}
                <Choose
                  label="状态"
                  value={i.status}
                  options={spec.status}
                  onChange={(status) =>
                    patch({ status, repeat: ['生日', '纪念日'].includes(status) ? 'yearly' : i.repeat })
                  }
                />
              </label>
            )}
            {isTask && (
              <label>
                优先级
                <Priority value={i.priority} onChange={(priority) => patch({ priority })} />
              </label>
            )}
            {(timed || isProject || kind === 'countdown' || spec.dated || kind === 'saving') && (
              <label>
                {isTask
                  ? '截止日期'
                  : isProject || kind === 'saving'
                    ? '目标日期'
                    : kind === 'countdown'
                      ? '目标日期（可留空）'
                      : '日期'}
                <input
                  type="date"
                  aria-label="日期"
                  value={i.date}
                  onChange={(e) => patch({ date: e.target.value })}
                />
              </label>
            )}
            {timed && (
              <label>
                {isTask ? '截止时间' : '开始时间（留空全天）'}
                <input type="time" value={i.time} onChange={(e) => patch({ time: e.target.value })} />
              </label>
            )}
            {timed && !isTask && (
              <>
                <label>
                  结束日期（多日）
                  <input
                    type="date"
                    value={i.endDate}
                    onChange={(e) => patch({ endDate: e.target.value })}
                  />
                </label>
                <label>
                  结束时间
                  <input
                    type="time"
                    value={i.endTime}
                    onChange={(e) => patch({ endTime: e.target.value })}
                  />
                </label>
              </>
            )}
            {(isTask || isProject) && (
              <label>
                {isProject ? '开始日期' : '计划执行日期'}
                <input type="date" value={i.plan} onChange={(e) => patch({ plan: e.target.value })} />
              </label>
            )}
            {isTask && (
              <>
                <label>
                  计划执行时间
                  <input
                    type="time"
                    value={i.planTime}
                    onChange={(e) => patch({ planTime: e.target.value })}
                  />
                </label>
                <label>
                  父任务
                  <Choose
                    label="父任务"
                    value={i.parent}
                    options={options(live.filter((r) => r.kind === 'task'))}
                    empty="无父任务"
                    onChange={(parent) =>
                      patch({
                        parent,
                        project: items.find((r) => r.id === parent)?.project || i.project,
                      })
                    }
                  />
                </label>
              </>
            )}
            {(timed || kind === 'entry') && (
              <label>
                重复
                <Choose
                  label="重复"
                  value={i.repeat}
                  options={Object.entries(repeats)}
                  onChange={(v) => patch({ repeat: v as Item['repeat'] })}
                />
              </label>
            )}
            {i.repeat && renderField(['until', '重复截止', 'date'])}
            {phone && reminderKind(kind) && (
              <ReminderEditor item={i} change={(value) => field('androidReminder', value)} />
            )}
            {spec.fields
              ?.filter(([k]) => kind !== 'entry' || k !== 'to' || i.status === '转账')
              .map(renderField)}
            {isTask && (
              <label>
                今日聚焦
                <Choose
                  label="设为今日聚焦"
                  value={i.focusDay === localDate() ? '是' : '否'}
                  options={['是', '否']}
                  onChange={(v) => {
                    if (
                      v === '是' &&
                      live.filter(
                        (t) =>
                          t.kind === 'task' &&
                          !t.completed &&
                          t.focusDay === localDate() &&
                          t.id !== i.id,
                      ).length >= 3
                    ) {
                      setErr('已选三项今日聚焦，请先取消一项。')
                      return
                    }
                    patch({ focusDay: v === '是' ? localDate() : '' })
                  }}
                />
              </label>
            )}
            <label>
              标签
              <input
                value={tags}
                onChange={(e) => {
                  mark(true)
                  setTags(e.target.value)
                }}
                placeholder="用空格或逗号分隔"
              />
            </label>
          </div>
          {!phone && (
            <details className="extra" open={attachments.length + files.length > 0 || undefined}>
              <summary>
                <Paperclip />
                附件 {attachments.length + files.length || ''}
              </summary>
              <div className="stack">
                {attachments.map((f) => (
                  <div className="actions" key={f.id}>
                    <a className="ellipsis" href={'/api/' + space + '/file/' + f.id} download={f.name}>
                      {f.name} · {fileSize(f.size)}
                    </a>
                    {isMD && f.type.startsWith('image/') && (
                      <button
                        type="button"
                        onClick={() =>
                          patch({
                            body:
                              i.body +
                              '\n![' +
                              f.name +
                              '](/api/' +
                              space +
                              '/file/' +
                              f.id +
                              '?preview)',
                          })
                        }
                      >
                        插入图片
                      </button>
                    )}
                  </div>
                ))}
                {files.map((f) => (
                  <div className="actions" key={f.id}>
                    {f.name}
                    <IconButton
                      label="移除待上传文件"
                      onClick={() => setFiles(files.filter((a) => a !== f))}
                    >
                      <X />
                    </IconButton>
                  </div>
                ))}
                <input
                  type="file"
                  multiple
                  aria-label="添加附件"
                  onChange={async (e) => {
                    try {
                      const raw = Array.from(e.target.files || [])
                      if (
                        raw.reduce((n, f) => n + f.size, 0) +
                          files.reduce((n, f) => n + f.bytes.length * 0.75, 0) >
                        32 * 1024 * 1024
                      )
                        throw Error('一次最多添加 32 MB 附件')
                      setFiles(files.concat(await Promise.all(raw.map((f) => asUpload(f, i.id)))))
                      mark(true)
                    } catch (e) {
                      setErr(String(e))
                    }
                  }}
                />
                <small>
                  单个文件至多 25 MB，保存在本地数据库。{isProject ? '第一张图片作为封面。' : ''}
                </small>
              </div>
            </details>
          )}
          <details className="extra" open={linked.length > 0 || undefined}>
            <summary>
              <Link2 />
              关联记录 {linked.length || ''}
              {timedSeconds > 0 ? ' · 计时 ' + duration(timedSeconds) : ''}
            </summary>
            <div className="stack">
              {linked.map((r) => (
                <div className="actions" key={r.id}>
                  <button
                    className="left ellipsis grow"
                    type="button"
                    onClick={() => {
                      if (!dirty || confirm('放弃未保存的更改并打开关联记录？')) edit(r)
                    }}
                  >
                    {label(r)}
                  </button>
                  {i.links.includes(r.id) && (
                    <IconButton
                      label="取消关联"
                      onClick={() => patch({ links: i.links.filter((id) => id !== r.id) })}
                    >
                      <X />
                    </IconButton>
                  )}
                </div>
              ))}
              <input
                placeholder="搜索要关联的记录…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query &&
                items
                  .filter(
                    (r) =>
                      !r.deleted &&
                      r.id !== i.id &&
                      !i.links.includes(r.id) &&
                      r.title.toLowerCase().includes(query.toLowerCase()),
                  )
                  .slice(0, 8)
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="left"
                      onClick={() => {
                        patch({ links: [...i.links, r.id] })
                        setQuery('')
                      }}
                    >
                      <Plus />
                      {label(r)}
                    </button>
                  ))}
            </div>
          </details>
          {!phone &&
            existing &&
            [
              'thesis',
              'chapter',
              'writing',
              'paper',
              'legal',
              'note',
              'journal',
              'work',
              'review',
            ].includes(kind) && (
              <Versions
                owner={i.id}
                load={(old) => {
                  patch({ title: old.title, body: old.body, fields: old.fields })
                  show(false)
                }}
              />
            )}
          {existing && (
            <div className="actions wrap extra-tools">
              {isMD && (
                <button
                  type="button"
                  onClick={() => saveDownload(i.title + '.md', '# ' + i.title + '\n\n' + i.body)}
                >
                  <Download />
                  导出 Markdown
                </button>
              )}
              {(isTask || isProject) && (
                <button type="button" disabled={dirty} onClick={() => runTimer(existing, '专注')}>
                  <Timer />
                  开始计时
                </button>
              )}
              {(isTask || isProject || kind === 'job' || kind === 'wish' || kind === 'work') &&
                (
                  (isProject
                    ? ['task', 'event', 'note']
                    : isTask
                      ? ['task']
                      : kind === 'wish'
                        ? ['project', 'task', 'saving']
                        : kind === 'work'
                          ? ['resume', 'task']
                          : ['task', 'event']) as Kind[]
                ).map((k) => (
                  <button
                    key={k}
                    type="button"
                    disabled={dirty}
                    onClick={() =>
                      create(k, {
                        area: i.area,
                        project: isProject ? i.id : i.project,
                        parent: isTask ? i.id : '',
                        links: [i.id],
                        ...(kind === 'job'
                          ? { date: (k === 'task' ? i.fields.deadline : i.fields.exam) || '' }
                          : {}),
                        title: ['wish', 'work', 'job'].includes(kind) ? i.title : '',
                      })
                    }
                  >
                    <Plus />
                    {isTask ? '子任务' : kindNames[k]}
                  </button>
                ))}
              {kind === 'note' && (
                <button
                  type="button"
                  disabled={dirty}
                  onClick={() => create('note', { body: i.body, area: i.area, tags: i.tags })}
                >
                  <FileText />
                  复制内容
                </button>
              )}
            </div>
          )}
        </div>
        <footer className="dialog-foot">
          {err && (
            <span className="urgent" role="alert">
              {err}
            </span>
          )}
          {existing && (
            <>
              <IconButton
                label="移至回收站"
                className="danger"
                disabled={busy}
                onClick={async () => {
                  if (await remove([existing])) {
                    localStorage.removeItem(key)
                    edit(null)
                  }
                }}
              >
                <Trash2 />
              </IconButton>
              <IconButton
                label={i.archived ? '取消归档' : '归档'}
                disabled={busy || dirty}
                onClick={async () => {
                  if (
                    await save(
                      { items: [{ ...existing, archived: !i.archived }] },
                      i.archived ? '已取消归档' : '已归档',
                      true,
                    )
                  )
                    edit(null)
                }}
              >
                {i.archived ? <ArchiveRestore /> : <Archive />}
              </IconButton>
            </>
          )}
          <span className="grow" />
          <button type="button" className="secondary" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={busy} type="submit">
            <Check />
            {busy ? '正在保存' : '保存'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
function Versions({ owner, load }: { owner: string; load: (old: Item) => void }) {
  const { api } = useApp()
  const [history, set] = useState<{ id: string; title: string; saved: string }[]>()
  const [old, select] = useState<Item>()
  const [error, fail] = useState('')
  return (
    <details
      className="extra"
      onToggle={async (e) => {
        if (e.currentTarget.open && !history)
          try {
            set(await api('history/' + owner))
          } catch (e) {
            fail(String(e))
          }
      }}
    >
      <summary>
        <History />
        历史版本
      </summary>
      <div className="stack">
        {history?.length === 0 && <small>修改并保存正文、标题或专业字段后，旧版将保留在这里。</small>}
        {error && <span className="urgent">{error}</span>}
        {history?.map((v) => (
          <button
            type="button"
            className="left ellipsis"
            key={v.id}
            onClick={async () => {
              try {
                select(await api<Item>('history/' + owner + '?revision=' + v.id))
              } catch (e) {
                fail(String(e))
              }
            }}
          >
            {new Date(v.saved).toLocaleString('zh-CN')} · {v.title}
          </button>
        ))}
        {old && (
          <>
            <textarea
              aria-label="版本内容"
              readOnly
              rows={5}
              value={old.title + '\n' + old.body + '\n' + Object.values(old.fields).join(' · ')}
            />
            <button
              type="button"
              className="secondary"
              onClick={() => {
                if (
                  confirm(
                    '将历史标题、正文与专业字段载入编辑器？保存后才会生效，当前附件和关联保持不变。',
                  )
                )
                  load(old)
              }}
            >
              载入此版本
            </button>
          </>
        )}
      </div>
    </details>
  )
}
