import { parseMoney, yuan } from '../shared/finance'
import { interpret } from '../shared/quick'
import { useState, useEffect } from 'react'
import {
  Search,
  ArrowRight,
  RotateCcw,
  Play,
  Pause,
  Square,
  Plus,
  Check,
  Inbox,
  ClipboardList,
  NotebookPen,
  CalendarDays,
  Wallet,
  FolderKanban,
  Hourglass,
  PanelTopOpen,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Trash2,
} from 'lucide-react'
import { Modal, IconButton, Empty, Tabs, Choose, Move, reorder } from './ui'
import { useApp, type Panel, label } from './app'
import {
  make,
  kindNames,
  pages,
  recent,
  widgets,
  widgetList,
  clock,
  elapsed,
  type Timer,
  type Item,
  type Kind,
  type Page,
} from '../shared/model'
export function QuickCreate() {
  const { create, open } = useApp()
  const actions = [
    ['task', ClipboardList, 'T'],
    ['note', NotebookPen, 'N'],
    ['event', CalendarDays],
    ['project', FolderKanban],
    ['entry', Wallet, 'B'],
    ['countdown', Hourglass],
  ] as const
  return (
    <Modal compact title="快速新建" onClose={() => open(null)}>
      <div className="dialog-scroll menu-list">
        <button onClick={() => open('capture')}>
          <Inbox />
          一句话记录<kbd>Q</kbd>
        </button>
        {actions.map(([k, Icon, key]) => (
          <button key={k} onClick={() => (k === 'entry' ? open('bill') : create(k))}>
            <Icon />
            {k === 'entry' ? '快速记账' : kindNames[k]}
            {key && <kbd>{key}</kbd>}
          </button>
        ))}
        <button onClick={() => open('timer')}>
          <Play />
          专注计时
        </button>
      </div>
    </Modal>
  )
}
export function QuickBill() {
  const { today, live, save, open, busy, create } = useApp()
  const [amount, setAmount] = useState(''),
    [title, setTitle] = useState(''),
    [category, setCategory] = useState(''),
    [account, setAccount] = useState(''),
    [status, setStatus] = useState('支出'),
    [error, setError] = useState('')
  const accounts = live.filter((i) => i.kind === 'account')
  const recent = live.filter((i) => i.kind === 'entry' && i.fields.category)
  const cats = [
    ...new Set([
      ...recent.map((i) => i.fields.category),
      '餐饮',
      '交通',
      '日用',
      '学习',
      '休闲',
      '其他',
    ]),
  ].slice(0, 8)
  function data() {
    const amountCents = parseMoney(amount)
    if (!amountCents || Number(amountCents) <= 0) throw Error('请输入正数金额，最多两位小数')
    return {
      date: today,
      title: title.trim() || category || status,
      status,
      area: '财务',
      fields: { amountCents, category, account },
    }
  }
  return (
    <Modal title="快速记账" compact onClose={() => open(null)}>
      <form
        className="dialog-scroll stack"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            const props = data()
            if (
              await save(
                { items: [make('entry', props.title, props)] },
                '已记录' + status + ' ' + yuan(+props.fields.amountCents),
                true,
              )
            )
              open(null)
            else setError('保存失败，请刷新后检查账本。')
          } catch (e) {
            setError(String(e))
          }
        }}
      >
        <Tabs options={['支出', '收入', '退款']} value={status} onChange={setStatus} />
        <label>
          金额（元）
          <input
            data-focus
            required
            inputMode="decimal"
            value={amount}
            placeholder="0.00"
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        <input
          value={title}
          placeholder="摘要，选填"
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          value={category}
          placeholder="分类"
          maxLength={80}
          onChange={(e) => setCategory(e.target.value)}
        />
        <div className="actions wrap">
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              className={'subtle ' + (category === c ? 'accent' : '')}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        {accounts.length > 0 && (
          <Choose
            label="账户"
            value={account}
            options={accounts.map((i) => [i.id, i.title])}
            empty="未指定账户"
            onChange={setAccount}
          />
        )}
        {error && (
          <small className="urgent" role="alert">
            {error}
          </small>
        )}
        <div className="between">
          <button
            type="button"
            className="link"
            onClick={() => {
              try {
                create('entry', amount ? data() : { title, status, fields: { category, account } })
              } catch (e) {
                setError(String(e))
              }
            }}
          >
            转账或更多信息
          </button>
          <button className="primary" disabled={busy}>
            保存
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Capture({
  onDone,
  focus = false,
  home = false,
}: {
  onDone?: () => void
  focus?: boolean
  home?: boolean
}) {
  const { save, busy, create, today, items } = useApp()
  const [value, setValue] = useState('')
  const [draft, track] = useState('')
  useEffect(() => {
    if (draft && items.some((i) => i.id === draft)) {
      setValue('')
      track('')
    }
  }, [items, draft])
  const result = interpret(value, today)
  const plain = result.kind === 'inbox'
  const examples = ['明天下午三点开会', '午饭花了18元', '明天归还图书']
  async function receive() {
    if (value.trim() && (await save({ items: [make('inbox', value.trim())] }, '已收入收件箱', true))) {
      setValue('')
      onDone?.()
    }
  }
  return (
    <div className="quick-line">
      <form
        className="capture"
        onSubmit={(e) => {
          e.preventDefault()
          if (!value.trim() || busy) return
          if (plain) void receive()
          else {
            const id = crypto.randomUUID()
            track(id)
            create(result.kind, { ...result.props, id })
          }
        }}
      >
        <Plus />
        <input
          data-focus={focus || undefined}
          aria-label={home ? '一句话记录' : '快速收件'}
          maxLength={256}
          placeholder={
            home
              ? matchMedia('(max-width: 375px)').matches
                ? '一句话记录…'
                : '一句话记录，试试「午饭花了18元」'
              : '记录任务、日程、收支或想法'
          }
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" className="quick-next" disabled={!value.trim() || busy}>
          {value.trim() ? (plain ? '收件' : '预填' + kindNames[result.kind]) : '记录'}
          <ArrowRight />
        </button>
      </form>
      {value.trim() ? (
        <div className="quick-hint" aria-live="polite">
          <span>
            {result.hint}
            {!plain ? ' · 确认后保存' : ''}
          </span>
          {!plain && (
            <button className="link" disabled={busy} onClick={receive}>
              按原文收件
            </button>
          )}
        </div>
      ) : (
        focus && (
          <div className="quick-examples">
            <small>本机识别，点一句试试</small>
            {examples.map((t) => (
              <button className="subtle" key={t} onClick={() => setValue(t)}>
                {t}
              </button>
            ))}
          </div>
        )
      )}
    </div>
  )
}
export function Command({ mode }: { mode: Panel }) {
  const { items, open, edit, go, save, space, create } = useApp()
  const [q, query] = useState('')
  const [kind, filter] = useState('')
  const close = () => open(null)
  if (mode === 'capture')
    return (
      <Modal title="一句话记录" onClose={close}>
        <div className="dialog-scroll">
          <Capture focus onDone={close} />
        </div>
      </Modal>
    )
  const title =
    mode === 'recent'
      ? '最近访问'
      : mode === 'favorites'
        ? '我的收藏'
        : mode === 'trash'
          ? '回收站'
          : mode === 'archive'
            ? '已归档'
            : '全局搜索'
  const ids = (localStorage.getItem(space + '-recent') || '').split(',')
  const words = q.toLowerCase().trim().split(/\s+/)
  const match = (s: string) => words.every((w) => s.toLowerCase().includes(w))
  const results = items
    .filter(
      (i) =>
        (mode === 'trash'
          ? i.deleted
          : !i.deleted &&
            (mode === 'archive'
              ? i.archived
              : mode === 'recent'
                ? ids.includes(i.id)
                : mode === 'favorites'
                  ? i.favorite
                  : true)) &&
        (!kind || kind === i.kind) &&
        match([label(i), i.area, i.body, i.tags.join(' '), ...Object.values(i.fields)].join(' ')),
    )
    .sort(mode === 'recent' ? (a, b) => ids.indexOf(a.id) - ids.indexOf(b.id) : recent)
  const commands = (['task', 'note', 'event', 'project', 'inbox', 'entry'] as Kind[]).filter((k) =>
    match('新建' + kindNames[k]),
  )
  function select(i: Item) {
    if (mode === 'trash') void save({ items: [{ ...i, deleted: '' }] }, '已从回收站恢复', true)
    else edit(i)
  }
  return (
    <Modal title={title} onClose={close}>
      <div className="dialog-scroll">
        <div className="finder">
          <Search />
          <input
            data-focus
            placeholder="搜索标题、正文、标签或命令…"
            value={q}
            onChange={(e) => query(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && mode !== 'trash') {
                if (results[0]) select(results[0])
                else if (commands[0]) create(commands[0])
              }
            }}
          />
          <Choose
            label="类型"
            value={kind}
            empty="全部"
            options={Object.entries(kindNames)}
            onChange={filter}
          />
        </div>
        {mode === 'command' && !kind && (
          <div className="actions wrap command-links">
            {commands.map((k) => (
              <button className="subtle" key={k} onClick={() => create(k)}>
                <Plus />
                {kindNames[k]}
              </button>
            ))}
            {q &&
              Object.entries(pages)
                .filter(([, name]) => match(name))
                .map(([p, name]) => (
                  <button className="subtle" key={p} onClick={() => go(p as Page)}>
                    <ArrowRight />
                    {name}
                  </button>
                ))}
          </div>
        )}
        <small>
          {mode === 'command' && !q ? '最近编辑 · ' : ''}
          {results.length} 条记录
        </small>
        <div className="menu-list">
          {results.slice(0, 100).map((i) => (
            <button key={i.id} onClick={() => select(i)}>
              <span className="ellipsis grow">{i.title}</span>
              <small>
                {kindNames[i.kind]} {i.archived ? '· 已归档' : ''}
              </small>
              {mode === 'trash' ? (
                <>
                  <RotateCcw />
                  恢复
                </>
              ) : (
                <ArrowRight />
              )}
            </button>
          ))}
        </div>
        {!results.length && <Empty title={q ? '未找到匹配的内容' : '暂无记录'} />}
        {results.length > 100 && <small>显示前 100 条，请缩小搜索范围。</small>}
      </div>
    </Modal>
  )
}
export function TimerPanel() {
  const { state, live, open, save, now, finishTimer, busy } = useApp()
  const { timer: t, prefs } = state
  const [kind, setKind] = useState<Timer['kind']>('专注')
  const [id, setId] = useState('')
  const [minutes, setMinutes] = useState(prefs.focusMinutes)
  const secs = t ? elapsed(t, now) : 0
  const choices = live.filter((i) => ['task', 'project'].includes(i.kind) && !i.completed)
  const i = choices.find((r) => r.id === id)
  function start() {
    void save({
      timer: {
        title: i?.title || kind,
        related: id,
        project: i?.kind === 'project' ? id : i?.project || '',
        kind,
        start: Date.now(),
        elapsed: 0,
        running: true,
        target: minutes * 60,
      },
    })
  }
  return (
    <Modal compact title="专注计时" onClose={() => open(null)}>
      <div className="dialog-scroll timer-body">
        {t ? (
          <>
            <small>
              {t.kind} · {t.title}
            </small>
            <strong className="digits">{clock(secs)}</strong>
            <p>
              {t.target && secs >= t.target
                ? '已达成目标，继续计时中'
                : t.target
                  ? '目标 ' + t.target / 60 + ' 分钟'
                  : '正计时'}
            </p>
            <div className="actions">
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  save({ timer: { ...t, elapsed: elapsed(t), running: !t.running, start: Date.now() } })
                }
              >
                {t.running ? (
                  <>
                    <Pause />
                    暂停
                  </>
                ) : (
                  <>
                    <Play />
                    继续
                  </>
                )}
              </button>
              <button className="primary" disabled={busy} onClick={finishTimer}>
                <Square />
                结束并记录
              </button>
            </div>
            <button
              className="plain muted"
              disabled={busy}
              onClick={async () => {
                if (confirm('放弃这次计时？') && (await save({ timer: null }, '已放弃', true)))
                  open(null)
              }}
            >
              放弃本次计时
            </button>
          </>
        ) : (
          <>
            <Tabs options={['专注', '学习']} value={kind} onChange={setKind} />
            <label>
              目标时长（分钟，0 为正计时）
              <input
                type="number"
                min="0"
                max="240"
                value={minutes}
                onChange={(e) => setMinutes(+e.target.value)}
              />
            </label>
            <label>
              关联任务或项目
              <Choose
                value={id}
                onChange={setId}
                options={choices.map((r) => [r.id, label(r)])}
                label="关联记录"
                empty="不关联"
              />
            </label>
            <button
              className="primary"
              disabled={busy || !Number.isInteger(minutes) || minutes < 0 || minutes > 240}
              onClick={start}
            >
              <Play />
              开始计时
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
export function LayoutPanel() {
  const {
    state: { prefs },
    preferences,
    open,
  } = useApp()
  const [layout, set] = useState(prefs.layout)
  const [layouts, list] = useState(prefs.layouts)
  const [name, rename] = useState('')
  return (
    <Modal title="自定义首页" onClose={() => open(null)}>
      <div className="dialog-scroll stack">
        {prefs.homeMode === 'light' && (
          <small>这里调整完整首页的组件。应用后会切回完整模式，随时可回到简洁模式。</small>
        )}
        {layout.map((w, n) => (
          <div className="actions" key={w.id}>
            <span className="grow">{widgets[w.id]}</span>
            <IconButton
              label={w.hidden ? '显示' : '隐藏'}
              onClick={() => set(layout.map((r) => (r === w ? { ...r, hidden: !r.hidden } : r)))}
            >
              {w.hidden ? <EyeOff /> : <Eye />}
            </IconButton>
            <IconButton
              label={w.wide ? '标准宽度' : '整行显示'}
              onClick={() => set(layout.map((r) => (r === w ? { ...r, wide: !r.wide } : r)))}
            >
              {w.wide ? <Minimize2 /> : <Maximize2 />}
            </IconButton>
            <Move at={n} size={layout.length} onMove={(to) => set(reorder(layout, n, to))} />
          </div>
        ))}
        <div className="actions">
          <input placeholder="布局名称" value={name} onChange={(e) => rename(e.target.value)} />
          <button
            className="secondary"
            disabled={!name.trim() || layouts.length >= 16}
            onClick={() => {
              list([...layouts.filter((l) => l.name !== name), { name, layout }])
              rename('')
            }}
          >
            <PanelTopOpen />
            存为布局
          </button>
        </div>
        {layouts.map((l) => (
          <div className="actions" key={l.name}>
            <button className="grow left" onClick={() => set(l.layout)}>
              {l.name}
            </button>
            <IconButton label="删除布局" onClick={() => list(layouts.filter((v) => v !== l))}>
              <Trash2 />
            </IconButton>
          </div>
        ))}
      </div>
      <footer className="dialog-foot">
        <button className="secondary" onClick={() => set(widgetList)}>
          恢复默认
        </button>
        <span className="grow" />
        <button
          className="primary"
          onClick={async () => {
            if (await preferences({ layout, layouts, homeMode: 'full' }, '完整布局已保存')) open(null)
          }}
        >
          <Check />
          应用布局
        </button>
      </footer>
    </Modal>
  )
}
