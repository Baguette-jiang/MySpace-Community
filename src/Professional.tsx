import { useState } from 'react'
import { Archive, Plus, ChevronRight } from 'lucide-react'
import { useApp } from './app'
import { DomainHead, Records, Metrics, Trend, pointsFor, LinkedAdd } from './Records'
import { Add, Bar, Choose, Empty, IconButton, SimpleLine, TaskLine } from './ui'
import { kindNames, byRank, type Item, type Kind, localDate } from '../shared/model'
import { directions, spaces, subjects } from './domainFields'
const percent = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0)
function add(rows: Item[], key: string) {
  return rows.reduce((s, i) => s + (+i.fields[key] || 0), 0)
}
export function Academics() {
  const [tab, set] = useState('论文工作区')
  const { live } = useApp()
  const kinds: Record<string, Kind> = {
    文献: 'paper',
    案例: 'legal',
    课程: 'course',
    写作记录: 'writing',
  }
  const kind = kinds[tab]
  return (
    <div className="stack">
      <DomainHead
        title="学业"
        sub="论文、阅读与课程"
        tabs={['论文工作区', ...Object.keys(kinds)]}
        tab={tab}
        change={set}
      >
        <Add kind="task" props={{ area: '学业' }} />
      </DomainHead>
      {kind ? (
        <Records
          key={kind}
          kind={kind}
          sub={(i) =>
            kind === 'writing'
              ? i.date + ' · ' + (i.fields.words || 0) + ' 字'
              : kind === 'paper'
                ? [i.fields.author, i.fields.year, i.fields.publisher, i.status]
                    .filter(Boolean)
                    .join(' · ')
                : ''
          }
        />
      ) : (
        <Thesis />
      )}
      <Related
        rows={live.filter((i) => i.area === '学业' && ['task', 'note', 'event'].includes(i.kind))}
        title="学业任务与笔记"
      />
    </div>
  )
}
function Thesis() {
  const { live, edit, create } = useApp()
  const [id, select] = useState('')
  const theses = live.filter((i) => i.kind === 'thesis').sort(byRank)
  const thesis = theses.find((i) => i.id === id) || theses[0]
  if (!thesis)
    return (
      <div className="card">
        <Empty title="建立论文工作区" hint="设置研究问题和目标篇幅，再分章节跟踪进度。">
          <Add kind="thesis" props={{ fields: { target: '60000' } }} />
        </Empty>
      </div>
    )
  const chapters = live
    .filter((i) => i.kind === 'chapter' && i.fields.thesis === thesis.id)
    .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }))
  const writing = live.filter((i) => i.kind === 'writing' && i.fields.thesis === thesis.id)
  const words = (i: Item) =>
    i.fields.words
      ? Number(i.fields.words)
      : add(
          writing.filter((r) => r.fields.chapter === i.id),
          'words',
        )
  const total =
    chapters.reduce((s, i) => s + words(i), 0) +
    add(
      writing.filter((i) => !chapters.some((c) => c.id === i.fields.chapter)),
      'words',
    )
  const target = Number(thesis.fields.target) || 0
  const props = { area: thesis.area, project: thesis.project, fields: { thesis: thesis.id } }
  function chapterRows(above = '', depth = 0): React.ReactNode {
    if (depth > 25) return null
    return chapters
      .filter((i) => (above ? i.fields.above === above : !chapters.some((c) => c.id === i.fields.above)))
      .map((i) => (
        <div key={i.id}>
          <div className="simple-line" style={{ paddingLeft: Math.min(5, depth) * 15 }}>
            <button className="grow left ellipsis" onClick={() => edit(i)}>
              {i.title}
              <small>
                {i.status} · {words(i)} / {i.fields.target || '—'} 字
              </small>
              <Bar value={percent(words(i), +i.fields.target)} />
            </button>
            <IconButton
              label="新增子章节"
              onClick={() => create('chapter', { ...props, fields: { ...props.fields, above: i.id } })}
            >
              <Plus />
            </IconButton>
            <button
              className="subtle"
              onClick={() =>
                create('writing', {
                  ...props,
                  title: i.title + ' · 写作',
                  fields: { ...props.fields, chapter: i.id },
                })
              }
            >
              记字数
            </button>
          </div>
          {chapterRows(i.id, depth + 1)}
        </div>
      ))
  }
  return (
    <>
      <div className="card stack">
        <div className="actions wrap thesis-tools">
          <Choose
            label="选择论文"
            value={thesis.id}
            options={theses.map((r) => [r.id, r.title])}
            onChange={select}
          />
          <span className="grow" />
          <Add kind="thesis" />
          <Add kind="task" label="论文任务" props={{ ...props, links: [thesis.id] }} />
          <Add kind="writing" props={props} />
        </div>
        <button className="left long-title" onClick={() => edit(thesis)}>
          <h2>{thesis.title}</h2>
          <ChevronRight />
        </button>
        {thesis.fields.topic && <p>{thesis.fields.topic}</p>}
        <Metrics
          values={[
            ['已写字数', total.toLocaleString()],
            ['目标字数', target.toLocaleString()],
            ['完成比例', percent(total, target) + '%'],
            ['提交节点', thesis.fields.deadline || '待定'],
          ]}
        />
        <Bar value={percent(total, target)} />
      </div>
      <Trend label="近 14 天新增字数" points={pointsFor(writing, (r) => +r.fields.words || 0)} />
      <div className="card">
        <div className="section-head">
          <h2>章节大纲</h2>
          <span className="grow" />
          <Add kind="chapter" props={props} />
        </div>
        {chapterRows()}
        {!chapters.length && <Empty title="尚未添加章节" />}
      </div>
    </>
  )
}
function Related({ rows, title }: { rows: Item[]; title: string }) {
  return rows.length ? (
    <div className="card">
      <h3>{title}</h3>
      {rows.map((i) =>
        i.kind === 'task' ? <TaskLine key={i.id} item={i} /> : <SimpleLine key={i.id} item={i} />,
      )}
    </div>
  ) : null
}
export function Career() {
  const { live, create } = useApp()
  const [tab, set] = useState('岗位库')
  const rows = live.filter((i) => i.kind === 'exam')
  const [direction, select] = useState('')
  const accuracy = (v: Item[]) => percent(add(v, 'correct'), add(v, 'total'))
  const quiz = rows.filter((i) => !!i.date).sort((a, b) => a.date.localeCompare(b.date))
  return (
    <div className="stack">
      <DomainHead
        title="就业"
        sub="岗位比较、备考记录与个人履历"
        tabs={['岗位库', '刷题', '写作素材', '个人履历']}
        tab={tab}
        change={set}
      >
        <Add kind="task" props={{ area: '就业' }} />
      </DomainHead>
      {tab === '岗位库' ? (
        <>
          <div className="card">
            <div className="section-head">
              <h3>求职方向</h3>
            </div>
            <div className="actions wrap">
              {directions.map((d) => (
                <button
                  key={d}
                  className={'subtle ' + (d === direction ? 'accent' : '')}
                  onClick={() => select(direction === d ? '' : d)}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
          <Records
            key={direction}
            kind="job"
            rows={live.filter(
              (i) => i.kind === 'job' && (!direction || i.fields.direction === direction),
            )}
            props={{ fields: { direction } }}
            sub={(i) =>
              [i.fields.company, i.fields.city, i.status, '资格' + (i.fields.eligibility || '待确认')]
                .filter(Boolean)
                .join(' · ')
            }
            actions={(i) => (
              <IconButton
                label="创建报名任务"
                onClick={() =>
                  create('task', {
                    title: '报名 · ' + i.title,
                    area: i.area,
                    date: i.fields.deadline || '',
                    links: [i.id],
                  })
                }
              >
                <Plus />
              </IconButton>
            )}
          />
        </>
      ) : tab === '刷题' ? (
        <>
          <Metrics
            values={[
              ['总题量', add(rows, 'total')],
              ['正确率', add(rows, 'total') ? accuracy(rows) + '%' : '—'],
              [
                '平均每题',
                add(rows, 'total')
                  ? ((60 * add(rows, 'minutes')) / add(rows, 'total')).toFixed(1) + ' 秒'
                  : '—',
              ],
              ['练习次数', rows.length],
            ]}
          />
          {quiz.length > 0 && (
            <Trend
              label="最近 20 次练习正确率（%）"
              points={quiz
                .filter((i) => +i.fields.total > 0)
                .slice(-20)
                .map((i) => ({ name: i.date.slice(5), value: accuracy([i]) }))}
            />
          )}
          {quiz.some((i) => !!i.fields.score) && (
            <Trend
              label="套卷成绩趋势"
              points={quiz
                .filter((i) => i.fields.score && Number.isFinite(+i.fields.score))
                .slice(-20)
                .map((i) => ({ name: i.date.slice(5), value: +i.fields.score }))}
            />
          )}
          <div className="card stack">
            {subjects.map((s) => {
              const part = rows.filter((i) => i.fields.subject === s)
              return (
                <div className="actions" key={s}>
                  <span>{s}</span>
                  <div className="grow">
                    <Bar value={accuracy(part)} />
                  </div>
                  <small>{add(part, 'total') ? accuracy(part) + '%' : '—'}</small>
                  <Add kind="exam" small props={{ title: s + '练习', fields: { subject: s } }} />
                </div>
              )
            })}
          </div>
          <Records
            kind="exam"
            sub={(i) =>
              [
                i.date,
                i.fields.subject,
                add([i], 'total') ? accuracy([i]) + '%' : '',
                i.fields.score ? i.fields.score + ' 分' : '',
              ]
                .filter(Boolean)
                .join(' · ')
            }
          />
        </>
      ) : (
        <Records key={tab} kind={tab === '写作素材' ? 'essay' : 'resume'} />
      )}
    </div>
  )
}
export function Work() {
  const { live, open, edit, create } = useApp()
  const [id, select] = useState('')
  const all = live.filter((i) => i.kind === 'workspace')
  const w = all.find((i) => i.id === id) || all[0]
  const linked = live.filter((i) => w && (i.fields.workspace === w.id || i.links.includes(w.id)))
  const props = { area: '工作', links: w ? [w.id] : [], fields: { workspace: w?.id || '' } }
  return (
    <div className="stack">
      <DomainHead
        title="工作"
        sub="独立归档每段工作，历史记录仍可通过搜索找到。"
        tabs={[...new Set(all.map((i) => i.title))]}
        tab={w?.title || ''}
        change={(s) => select(all.find((i) => i.title === s)?.id || '')}
      >
        <button className="secondary" onClick={() => open('archive')}>
          <Archive />
          已归档
        </button>
        <Add kind="workspace" />
      </DomainHead>
      {w && (
        <>
          <div className="card">
            <div className="section-head wrap">
              <button onClick={() => edit(w)}>
                <h2>{w.title}</h2>
                <ChevronRight />
              </button>
              <span className="grow" />
              <Add kind="task" props={props} />
              <Add kind="event" props={props} />
            </div>
            <p>{w.body || '在这里记录工作安排和阶段成果。'}</p>
          </div>
          <Related title="任务与会议" rows={linked.filter((i) => ['task', 'event'].includes(i.kind))} />
          <Records
            key={w.id}
            kind="work"
            rows={linked.filter((i) => i.kind === 'work')}
            props={props}
            actions={(i) =>
              i.status === '文档模板' ? (
                <button
                  className="subtle"
                  onClick={() => create('work', { ...props, body: i.body, date: localDate() })}
                >
                  套用
                </button>
              ) : (
                <LinkedAdd item={i} kind="resume" />
              )
            }
          />
        </>
      )}
      <div className="card stack">
        <h3>从常用工作空间开始</h3>
        <div className="actions wrap">
          {spaces
            .filter((s) => !all.some((i) => i.title === s))
            .map((s) => (
              <button className="secondary" key={s} onClick={() => create('workspace', { title: s })}>
                <Plus />
                {s}
              </button>
            ))}
          <button className="secondary" onClick={() => create('workspace')}>
            <Plus />
            其他{kindNames.workspace}
          </button>
        </div>
      </div>
    </div>
  )
}
