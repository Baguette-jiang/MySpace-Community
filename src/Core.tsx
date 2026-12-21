import { useState } from 'react'
import {
  Archive,
  Trash2,
  Check,
  Square,
  CheckSquare,
  Star,
  FileUp,
  ChevronRight,
  FolderKanban,
  Timer,
  NotebookPen,
  Search,
  Crosshair,
  Clock3,
  Pin,
} from 'lucide-react'
import { useApp } from './app'
import {
  Head,
  Empty,
  Tabs,
  Choose,
  Add,
  SimpleLine,
  TaskLine,
  DragList,
  IconButton,
  Bar,
  Chip,
  tone,
  Priority,
} from './ui'
import { Capture } from './Panels'
import {
  byRank,
  make,
  recent,
  byDate,
  priorities,
  localDate,
  kindNames,
  type Item,
  duration,
  secondsOf,
} from '../shared/model'
import { day, fmt, projectProgress, toggleTask } from '../shared/dates'
import { Calendar } from './Calendar'
export function InboxPage() {
  const { live, remove, edit } = useApp()
  const rows = live.filter((i) => i.kind === 'inbox').sort(recent)
  return (
    <>
      <Head title="收件箱" sub="先记下来，稍后再整理。按 Q 可在任意页面快速收件。" />
      <Capture />
      <div className="card">
        <div className="section-head">
          <h2>待整理</h2>
          <span className="counter">{rows.length}</span>
        </div>
        {rows.map((i) => (
          <SimpleLine
            key={i.id}
            item={i}
            sub={new Date(i.created).toLocaleString('zh-CN')}
            action={
              <>
                <button className="subtle" onClick={() => edit(i)}>
                  整理
                  <ChevronRight />
                </button>
                <IconButton label="删除" onClick={() => remove([i])}>
                  <Trash2 />
                </IconButton>
              </>
            }
          />
        ))}
        {!rows.length && <Empty title="收件箱已清空" hint="想法、链接和待办都可以先放在这里。" />}
      </div>
    </>
  )
}
export function Filter({ q, set }: { q: string; set: (v: string) => void }) {
  return (
    <div className="filter">
      <Search />
      <input
        type="search"
        placeholder="搜索…"
        aria-label="筛选内容"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
    </div>
  )
}
export function Tasks() {
  const { state, live, today, save, remove, edit, runTimer, open, notice } = useApp()
  const [view, select] = useState('列表'),
    [period, change] = useState('全部'),
    [area, filter] = useState(''),
    [project, choose] = useState(''),
    [order, sort] = useState('手动排序')
  const [selected, pick] = useState<string[]>([])
  const [priority, level] = useState(2)
  const [q, search] = useState('')
  const [newDate, pickDate] = useState('')
  const filters: Record<string, (i: Item) => boolean> = {
    全部: (i) => !i.completed,
    今天: (i) => !i.completed && (i.date === today || i.plan === today || i.focusDay === today),
    明天: (i) => !i.completed && i.date === day(1),
    最近七天: (i) => !i.completed && i.date >= today && i.date <= day(6),
    已逾期: (i) => !i.completed && !!i.date && i.date < today,
    高优先级: (i) => !i.completed && i.priority === 3,
    无截止日期: (i) => !i.completed && !i.date,
    已完成: (i) => !!i.completed,
  }
  const all = live
    .filter(
      (i) =>
        i.kind === 'task' &&
        (!area || i.area === area) &&
        (!project || i.project === project) &&
        [i.title, i.body, ...i.tags].join(' ').toLowerCase().includes(q.toLowerCase()),
    )
    .sort(
      order === '截止日期' ? byDate : order === '优先级' ? (a, b) => b.priority - a.priority : byRank,
    )
  const rows = all.filter(filters[period])
  const picked = rows.filter((i) => selected.includes(i.id))
  async function batch(fn: (i: Item) => Item[]) {
    if (await save({ items: picked.flatMap(fn) }, '已修改 ' + picked.length + ' 条任务', true)) pick([])
  }
  function focus(i: Item) {
    if (
      i.focusDay !== today &&
      live.filter((r) => r.kind === 'task' && r.focusDay === today && !r.completed).length >= 3
    ) {
      notice('今日聚焦已有三件事，请先取消一项')
      return
    }
    void save(
      { items: [{ ...i, focusDay: i.focusDay === today ? '' : today }] },
      i.focusDay === today ? '已取消聚焦' : '已加入今日聚焦',
      true,
    )
  }
  const projects = live.filter((i) => i.kind === 'project')
  return (
    <>
      <Head
        title="任务"
        sub={
          all.filter((i) => !i.completed).length +
          ' 项待办 · ' +
          all.filter(filters.已逾期).length +
          ' 项逾期'
        }
      >
        <Tabs options={['列表', '看板', '日历']} value={view} onChange={select} />
        <Add
          kind="task"
          props={{ area, project, date: period === '今天' ? today : period === '明天' ? day(1) : '' }}
        />
      </Head>
      <div className="toolbar">
        <Filter q={q} set={search} />
        <Choose
          label="筛选领域"
          value={area}
          options={state.prefs.areas}
          empty="所有领域"
          onChange={filter}
        />
        <Choose
          label="筛选项目"
          value={project}
          options={projects.map((i) => [i.id, i.title])}
          empty="所有项目"
          onChange={choose}
        />
        <Choose
          label="排序方式"
          value={order}
          options={['手动排序', '截止日期', '优先级']}
          onChange={sort}
        />
      </div>
      {view === '列表' ? (
        <div className="card">
          <div className="toolbar">
            <Tabs
              options={Object.keys(filters)}
              value={period}
              onChange={(v) => {
                pick([])
                change(v)
              }}
            />
          </div>
          {rows.length > 0 && (
            <div className="toolbar list-tools">
              <button
                className="muted"
                onClick={() => pick(picked.length === rows.length ? [] : rows.map((i) => i.id))}
              >
                {picked.length === rows.length ? <CheckSquare /> : <Square />}
                {picked.length ? '已选 ' + picked.length + ' 项' : '全选'}
              </button>
              {picked.length > 0 && (
                <>
                  <Priority value={priority} onChange={level} />
                  <button className="subtle" onClick={() => batch((i) => [{ ...i, priority }])}>
                    设为{priorities[priority]}
                  </button>
                  <input
                    type="date"
                    value={newDate}
                    aria-label="批量日期"
                    onChange={(e) => pickDate(e.target.value)}
                  />
                  <button className="subtle" onClick={() => batch((i) => [{ ...i, date: newDate }])}>
                    {newDate ? '修改截止日' : '清除截止日'}
                  </button>
                  <button className="subtle" onClick={() => batch((i) => toggleTask(i, live))}>
                    <Check />
                    {period === '已完成' ? '恢复' : '完成'}
                  </button>
                  <IconButton
                    label="批量删除"
                    onClick={async () => {
                      if (await remove(picked)) pick([])
                    }}
                  >
                    <Trash2 />
                  </IconButton>
                </>
              )}
            </div>
          )}
          <DragList items={rows}>
            {(i) => (
              <div className="task-row">
                <input
                  aria-label={'选择 ' + i.title}
                  type="checkbox"
                  checked={selected.includes(i.id)}
                  onChange={() =>
                    pick(
                      selected.includes(i.id)
                        ? selected.filter((id) => id !== i.id)
                        : [...selected, i.id],
                    )
                  }
                />
                <div className="grow">
                  <TaskLine item={i} grip={order === '手动排序'} />
                  {(i.parent || i.project || i.tags.length > 0) && (
                    <small className="indent ellipsis">
                      {[
                        live.find((r) => r.id === i.parent)?.title,
                        projects.find((r) => r.id === i.project)?.title,
                        ...i.tags.map((t) => '#' + t),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </div>
                <IconButton
                  label="今日聚焦"
                  className={i.focusDay === today ? 'accent' : ''}
                  onClick={() => focus(i)}
                >
                  <Crosshair />
                </IconButton>
                <IconButton label="开始计时" onClick={() => runTimer(i)}>
                  <Timer />
                </IconButton>
              </div>
            )}
          </DragList>
          {!rows.length && (
            <Empty title="这里没有任务" hint="新建任务，或试试其他筛选条件。">
              <Add kind="task" />
            </Empty>
          )}
        </div>
      ) : view === '看板' ? (
        <div className="board">
          {['待办', '进行中', '已完成'].map((status) => {
            const group = all.filter((i) => (i.completed ? '已完成' : i.status || '待办') === status)
            return (
              <section
                key={status}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const i = all.find((r) => r.id === e.dataTransfer.getData('text/plain'))
                  if (!i) return
                  const updates = !!i.completed !== (status === '已完成') ? toggleTask(i, live) : [i]
                  updates[0] = { ...updates[0], status }
                  void save({ items: updates }, '状态已更新', true)
                }}
              >
                <div className="section-head">
                  <h3>{status}</h3>
                  <small>{group.length}</small>
                </div>
                {group.map((i) => (
                  <button
                    key={i.id}
                    className="card board-item"
                    draggable
                    onClick={() => edit(i)}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', i.id)}
                  >
                    <strong>{i.title}</strong>
                    <div className="actions between">
                      <Chip area={i.area} />
                      <small>{i.date}</small>
                    </div>
                  </button>
                ))}
              </section>
            )
          })}
        </div>
      ) : (
        <Calendar limited={all} />
      )}
      <div className="card timer-history">
        <div className="section-head">
          <Clock3 />
          <h2>最近计时</h2>
          <span className="grow" />
          <button className="link" onClick={() => open('timer')}>
            专注计时
            <ChevronRight />
          </button>
        </div>
        {live
          .filter((i) => i.kind === 'session')
          .sort(recent)
          .slice(0, 5)
          .map((i) => (
            <SimpleLine item={i} key={i.id} sub={i.date + ' · ' + duration(secondsOf(i))} />
          ))}
        <Add small kind="session" label="手动补记时间" />
      </div>
    </>
  )
}
export function Projects() {
  const { live, items, edit, open, state, space, create } = useApp()
  const [tab, change] = useState('全部')
  const [q, set] = useState('')
  const rows = live
    .filter((i) => i.kind === 'project' && (tab === '全部' || i.status === tab) && i.title.includes(q))
    .sort(byRank)
  return (
    <>
      <Head title="项目" sub="把任务、日程、笔记和时间投入放在一起。">
        <button className="secondary" onClick={() => open('archive')}>
          <Archive />
          归档
        </button>
        <Add kind="project" />
      </Head>
      <div className="toolbar">
        <Tabs options={['全部', '进行中', '暂停', '已完成']} value={tab} onChange={change} />
        <Filter q={q} set={set} />
      </div>
      <div className="tile-grid">
        {rows.map((i) => {
          const { value, count, tasks } = projectProgress(i, items)
          const cover = state.files.find((f) => f.owner === i.id && f.type.startsWith('image/'))
          return (
            <section className="card project-card" key={i.id}>
              {cover && <img src={'/api/' + space + '/file/' + cover.id + '?preview'} alt="项目封面" />}
              <button className="tile" onClick={() => edit(i)}>
                <span className="actions">
                  <span className={'square ' + tone(i.area)}>
                    <FolderKanban />
                  </span>
                  <Chip area={i.area} />
                  <span className="grow" />
                  <small>{i.status}</small>
                </span>
                <h2>{i.title}</h2>
                <p>{i.fields.phase || i.body.slice(0, 75) || '尚未填写简介'}</p>
                <span className="actions between">
                  <small>
                    {count} / {tasks.length} 任务
                  </small>
                  <small>{value}%</small>
                </span>
                <Bar value={value} color={tone(i.area)} />
              </button>
              <div className="card-foot">
                <small>{i.date ? fmt(i.date) + ' 前' : '未设目标日'}</small>
                <div className="actions">
                  {(['task', 'event', 'note'] as const).map((k) => (
                    <button
                      className="link"
                      key={k}
                      title={'添加' + kindNames[k]}
                      onClick={() => create(k, { project: i.id, area: i.area })}
                    >
                      {kindNames[k]}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )
        })}
      </div>
      {!rows.length && (
        <div className="card">
          <Empty title="暂无项目" hint="创建项目后，可在其中添加任务、日程和笔记。">
            <Add kind="project" />
          </Empty>
        </div>
      )}
    </>
  )
}
export function Library() {
  const { live, edit, create, save, notice } = useApp()
  const [q, set] = useState(''),
    [tab, change] = useState('最近编辑'),
    [folder, choose] = useState('')
  const notes = live.filter((i) => i.kind === 'note')
  const rows = notes
    .filter(
      (i) =>
        (tab === '收藏' ? i.favorite : tab === '模板' ? i.fields.template === '是' : true) &&
        (!folder || i.fields.folder === folder) &&
        [i.title, i.body, ...i.tags].join(' ').toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || recent(a, b))
  return (
    <>
      <Head title="知识库" sub="用 Markdown 记录，用 [[标题]] 或关联记录连接笔记。">
        <label className="secondary file-btn">
          <FileUp />
          导入 Markdown
          <input
            type="file"
            accept=".md,.markdown,.txt"
            multiple
            onChange={async (e) => {
              const files = Array.from(e.target.files || [])
              if (!files.length) return
              if (
                files.length > 100 ||
                files.reduce((sum, file) => sum + file.size, 0) > 12 * 1024 * 1024 ||
                files.some((f) => f.size > 1000000 || !/(md|markdown|txt)$/i.test(f.name))
              ) {
                notice('请选择至多 100 个小于 1 MB 的 Markdown 或文本文件，合计不超过 12 MB', true)
                return
              }
              const data = await Promise.all(
                files.map(async (f) => {
                  const body = await f.text()
                  const header = body.match(/^# (.+)\r?\n/)
                  return make('note', (header?.[1] || f.name.replace(/\.[^.]+$/, '')).slice(0, 256), {
                    body: header ? body.slice(header[0].length).trimStart() : body,
                    fields: { folder },
                  })
                }),
              )
              void save({ items: data }, '已导入 ' + data.length + ' 篇笔记', true)
            }}
          />
        </label>
        <Add kind="note" />
      </Head>
      <div className="toolbar">
        <Tabs options={['最近编辑', '收藏', '模板']} value={tab} onChange={change} />
        <Filter q={q} set={set} />
        <Choose
          label="文件夹"
          options={[...new Set(notes.map((i) => i.fields.folder).filter(Boolean))]}
          value={folder}
          empty="全部文件夹"
          onChange={choose}
        />
      </div>
      <div className="tile-grid">
        {rows.map((i) => (
          <div key={i.id} className="card">
            <button className="tile" onClick={() => edit(i)}>
              <span className="actions">
                <NotebookPen />
                <small>{i.fields.folder || '笔记'}</small>
                <span className="grow" />
                {i.pinned && <Pin />}
                {i.favorite && <Star className="marked" />}
              </span>
              <h2>{i.title}</h2>
              <p>{i.body.slice(0, 105) || '空白笔记'}</p>
              <small className="ellipsis">
                {fmt(localDate(new Date(i.updated)))}　{i.tags.map((t) => '#' + t).join(' ')}
              </small>
            </button>
            {i.fields.template === '是' && (
              <button
                className="link"
                onClick={() => create('note', { body: i.body, tags: i.tags, area: i.area })}
              >
                使用模板
              </button>
            )}
          </div>
        ))}
      </div>
      {!rows.length && (
        <div className="card">
          <Empty title="这里还没有笔记">
            <Add kind="note" />
          </Empty>
        </div>
      )}
    </>
  )
}
