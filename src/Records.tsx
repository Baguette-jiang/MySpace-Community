import { useState, lazy, Suspense, type ReactNode } from 'react'
import { phone } from './mobile'
import { Star, Download, FileUp, Plus, ArrowRight } from 'lucide-react'
import { useApp } from './app'
import { Head, Tabs, Add, SimpleLine, Choose, Empty, IconButton } from './ui'
import { Filter } from './Core'
import { specs } from './fields'
import { kindNames, byDate, recent, type Item, type Kind } from '../shared/model'
import { csvString } from '../shared/export'
import { saveDownload } from './app'
import { day } from '../shared/dates'
import type { Point } from './Chart'
const Chart = lazy(() => import('./Chart'))
export function Trend({ points, label }: { points: Point[]; label: string }) {
  return (
    <div className="card">
      <h3>{label}</h3>
      <Suspense fallback={<p>加载图表…</p>}>
        <Chart points={points} label={label} />
      </Suspense>
    </div>
  )
}
export function pointsFor(rows: Item[], value: (r: Item) => number, n = 14, end?: string) {
  return Array.from({ length: n }, (_, i) => {
    const d = day(i - n + 1, end)
    return {
      name: d.slice(5),
      value: rows.filter((r) => r.date === d).reduce((s, r) => s + value(r), 0),
    }
  })
}
export function Metrics({ values }: { values: [string, ReactNode][] }) {
  return (
    <div className="metrics">
      {values.map(([k, v]) => (
        <div key={k}>
          <small>{k}</small>
          <strong>{v}</strong>
        </div>
      ))}
    </div>
  )
}
export function Heatmap({
  values,
  end,
  label,
}: {
  values: Map<string, number>
  end: string
  label: string
}) {
  return (
    <div className="card">
      <div className="section-head">
        <h3>{label}</h3>
        <span className="grow" />
        <small>近 26 周</small>
      </div>
      <div className="heat">
        {Array.from({ length: 182 }, (_, n) => {
          const d = day(n - 181, end),
            v = values.get(d) || 0
          return (
            <span
              key={d}
              title={d + ' · ' + v}
              className={v ? 'filled' : ''}
              style={v ? { opacity: Math.min(1, 0.35 + v / 90) } : undefined}
            />
          )
        })}
      </div>
      <div className="between">
        <small>{day(-181, end)}</small>
        <small>{end}</small>
      </div>
    </div>
  )
}
export function DomainHead({
  title,
  sub,
  tabs,
  tab,
  change,
  children,
}: {
  title: string
  sub: string
  tabs: readonly string[]
  tab: string
  change: (s: string) => void
  children?: ReactNode
}) {
  return (
    <>
      <Head title={title} sub={sub}>
        {children}
      </Head>
      <div className="domain-tabs">
        {tabs.length > 0 && <Tabs options={tabs} value={tab} onChange={change} />}{' '}
      </div>
    </>
  )
}
export function Records({
  kind,
  rows,
  props,
  sub,
  children,
  actions,
  extra,
}: {
  kind: Kind
  rows?: Item[]
  props?: Partial<Item>
  sub?: (i: Item) => string
  children?: ReactNode
  actions?: (i: Item) => ReactNode
  extra?: ReactNode
}) {
  const { live, notice, save, edit } = useApp()
  const [q, set] = useState(''),
    [status, filter] = useState(''),
    [order, sort] = useState('最近编辑'),
    [category, group] = useState('')
  const [fav, setFav] = useState(false)
  const [compared, pick] = useState<string[]>([])
  const spec = specs[kind]
  const sheet = kind === 'job' || kind === 'paper' || kind === 'legal' ? kind : null
  const all = rows || live.filter((i) => i.kind === kind)
  const cat = spec?.fields?.find(([, , t]) => Array.isArray(t))
  const list = all
    .filter(
      (i) =>
        (!status || status === i.status) &&
        (!fav || i.favorite) &&
        (!category || !cat || i.fields[cat[0]] === category) &&
        [i.title, i.body, i.tags.join(' '), ...Object.values(i.fields)]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        (order === '最近编辑'
          ? recent(a, b)
          : order === '按日期'
            ? byDate(a, b)
            : order === '按招录人数'
              ? Number(b.fields.places || 0) - Number(a.fields.places || 0)
              : a.title.localeCompare(b.title, 'zh-CN')),
    )
  const compare = all.filter((i) => compared.includes(i.id))
  const options = cat?.[2]
  return (
    <section className="card records">
      <div className="section-head wrap">
        <h2>{kindNames[kind]}</h2>
        <span className="counter">{list.length}</span>
        <span className="grow" />
        {extra}
        {sheet && !phone && (
          <>
            <label className="secondary file-btn">
              <FileUp />
              导入
              <input
                type="file"
                accept=".xlsx"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    const added = await (await import('./Excel')).readSheet(sheet, f)
                    if (
                      confirm(
                        '新增 ' +
                          added.length +
                          ' 条记录？同名记录将保留。' +
                          (kind === 'job' ? '岗位资格需重新人工核实。' : ''),
                      )
                    )
                      void save({ items: added }, '导入完成', true)
                  } catch (e) {
                    notice(String(e), true)
                  }
                }}
              />
            </label>
            <button
              className="secondary"
              onClick={async () => {
                try {
                  await (await import('./Excel')).exportSheet(sheet, list)
                } catch (e) {
                  notice(String(e), true)
                }
              }}
            >
              <Download />
              {list.length ? '导出 Excel' : 'Excel 模板'}
            </button>
          </>
        )}
        {(!sheet || phone) && list.length > 0 && (
          <IconButton
            label="导出 CSV"
            onClick={() => saveDownload(kindNames[kind] + '.csv', csvString(list), 'text/csv')}
          >
            <Download />
          </IconButton>
        )}
        <Add kind={kind} props={props} />
      </div>
      {children}
      {all.length > 0 && (
        <div className="toolbar">
          <Filter q={q} set={set} />
          {spec?.status && (
            <Choose
              value={status}
              options={spec.status}
              onChange={filter}
              label="状态筛选"
              empty="全部状态"
            />
          )}
          {typeof options === 'object' && (
            <Choose
              value={category}
              options={options}
              onChange={group}
              label="分类筛选"
              empty={cat?.[1]}
            />
          )}
          <Choose
            label="排序"
            value={order}
            options={
              kind === 'job' ? ['最近编辑', '按标题', '按招录人数'] : ['最近编辑', '按日期', '按标题']
            }
            onChange={sort}
          />
          <IconButton label="仅收藏" className={fav ? 'marked' : ''} onClick={() => setFav(!fav)}>
            <Star fill={fav ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
      )}
      {kind === 'job' && all.length > 0 && (
        <p className="hint">勾选 2 到 4 个岗位对比。资格结论请对照原公告人工确认。</p>
      )}
      {kind === 'job' && compare.length >= 2 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>条件</th>
                {compare.map((r) => (
                  <th key={r.id}>{r.title}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {spec?.fields?.map(([k, n]) => (
                <tr key={k}>
                  <td>{n}</td>
                  {compare.map((r) => (
                    <td key={r.id}>{r.fields[k] || (k === 'eligibility' ? '待确认' : '—')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.map((i) => (
        <div className="record-row" key={i.id}>
          {kind === 'job' && (
            <input
              type="checkbox"
              checked={compared.includes(i.id)}
              aria-label={'对比 ' + i.title}
              disabled={compared.length >= 4 && !compared.includes(i.id)}
              onChange={() =>
                pick(
                  compared.includes(i.id) ? compared.filter((id) => id !== i.id) : [...compared, i.id],
                )
              }
            />
          )}
          <SimpleLine
            item={i}
            sub={
              sub?.(i) ||
              [
                i.status,
                i.date,
                ...(spec?.fields || [])
                  .filter(([k, , type]) => i.fields[k] && (!type || typeof type === 'object'))
                  .map(([k]) => i.fields[k])
                  .slice(0, 2),
              ]
                .filter(Boolean)
                .join(' · ')
            }
            action={
              <>
                {actions?.(i)}
                <IconButton
                  label={i.favorite ? '取消收藏' : '收藏'}
                  className={i.favorite ? 'marked' : ''}
                  onClick={() =>
                    save(
                      { items: [{ ...i, favorite: !i.favorite }] },
                      i.favorite ? '已取消收藏' : '已收藏',
                      true,
                    )
                  }
                >
                  <Star fill={i.favorite ? 'currentColor' : 'none'} />
                </IconButton>
                <IconButton label="编辑记录" onClick={() => edit(i)}>
                  <ArrowRight />
                </IconButton>
              </>
            }
          />
        </div>
      ))}
      {!list.length && (
        <Empty
          title={all.length ? '没有符合条件的记录' : '还没有' + kindNames[kind]}
          hint={all.length ? '试试其他筛选条件。' : '使用上方新建按钮添加第一条记录。'}
        />
      )}
    </section>
  )
}
export function LinkedAdd({ item, kind }: { item: Item; kind: Kind }) {
  const { create } = useApp()
  return (
    <button
      className="subtle"
      onClick={() =>
        create(kind, { area: item.area, project: item.project, links: [item.id], title: item.title })
      }
    >
      <Plus />
      {kindNames[kind]}
    </button>
  )
}
