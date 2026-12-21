import { useState, useEffect } from 'react'
import { ShieldCheck, HardDrive, X, Trash2, AlertTriangle, Check, RefreshCw } from 'lucide-react'
import { useApp } from './app'
import { IconButton } from './ui'
import { fileSize, type SystemInfo, type Snapshot } from '../shared/model'
import { bytesOf, cleanupChoices, reminder, type Health } from '../shared/backups'
import { inspectPhone, phone } from './mobile'

const when = (stamp: string) =>
  new Date(stamp).toLocaleString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const size = (bytes: number) =>
  bytes < 1024 ** 3 ? fileSize(bytes) : (bytes / 1024 ** 3).toFixed(1) + ' GB'
export function BackupReminder() {
  const { api, space, go, today } = useApp()
  const key = space + '-later'
  const [text, show] = useState('')
  useEffect(() => {
    if (phone || space !== 'main' || sessionStorage.getItem(key) === today) return
    let active = true
    const refresh = () => {
      if (!document.hidden)
        void api<SystemInfo>('info')
          .then((info) => {
            if (active && sessionStorage.getItem(key) !== today) show(reminder(info, today))
          })
          .catch(() => {
            if (active && sessionStorage.getItem(key) !== today)
              show('无法读取备份目录，请查看备份设置。')
          })
    }
    refresh()
    const timer = setInterval(refresh, 5 * 60_000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [space, today])
  if (!text) return null
  return (
    <aside className="backup-warning" role="status">
      <AlertTriangle />
      <span className="grow">{text}</span>
      <button className="link" onClick={() => go('settings', 'backups')}>
        管理备份
      </button>
      <IconButton
        label="今天不再提醒"
        onClick={() => {
          sessionStorage.setItem(key, today)
          show('')
        }}
      >
        <X />
      </IconButton>
    </aside>
  )
}
export function PhoneCheck() {
  const [result, set] = useState('')
  return (
    <>
      <button
        className="secondary"
        onClick={() => {
          try {
            const r = inspectPhone()
            set(
              '手机数据库检查通过，' +
                r.count +
                ' 条记录，共 ' +
                size(r.size) +
                '。' +
                (r.previous ? '同步前快照可读取。' : '尚无同步前快照。'),
            )
          } catch (e) {
            set(String(e))
          }
        }}
      >
        <ShieldCheck />
        检查手机数据
      </button>
      {result && <p role="status">{result}</p>}
    </>
  )
}
export function BackupStatus({
  info,
  busy,
  lock,
  update,
  reload,
}: {
  info: SystemInfo
  busy: boolean
  lock: (v: boolean) => void
  update: (s: SystemInfo) => void
  reload: () => Promise<void>
}) {
  const { state, api, notice, today } = useApp()
  const [report, set] = useState<Health>()
  const [chosen, choose] = useState<string[]>([])
  const [progress, working] = useState('')
  const list = info.snapshots
  const latest = list[0]
  const options = cleanupChoices(list, today)
  const suggestion = reminder(info, today)
  const selected = options.filter((s) => chosen.includes(s.name))
  useEffect(() => {
    set(undefined)
    choose([])
  }, [state.rev, info])
  async function check() {
    lock(true)
    working('检查')
    try {
      set(await api<Health>('inspect', {}))
    } catch (e) {
      notice(String(e), true)
    } finally {
      working('')
      lock(false)
    }
  }
  async function clean(items: Snapshot[]) {
    if (
      !items.length ||
      !confirm(
        '永久删除已勾选的 ' +
          items.length +
          ' 份旧自动备份，约 ' +
          size(bytesOf(items)) +
          '？这一步无法撤销。手动备份、操作前快照和最近 7 份自动备份均保留。',
      )
    )
      return
    lock(true)
    working('清理')
    try {
      update(await api<SystemInfo>('clean', { names: items.map((s) => s.name) }))
      notice('已清理 ' + items.length + ' 份旧自动备份')
    } catch (e) {
      notice(String(e), true)
      await reload()
    } finally {
      working('')
      lock(false)
    }
  }
  return (
    <section className="card stack backup-overview">
      <div className="section-head">
        <HardDrive />
        <h2>备份与数据健康</h2>
        <span className="grow" />
        <button className="secondary" disabled={busy} onClick={check}>
          <ShieldCheck />
          {progress === '检查' ? '正在检查…' : '检查数据'}
        </button>
      </div>
      <div className="backup-figures">
        <div>
          <small>最近一次备份</small>
          <b>{latest ? when(latest.created) : '尚未备份'}</b>
        </div>
        <div>
          <small>备份共 {list.length} 份</small>
          <b>{size(bytesOf(list))}</b>
        </div>
        <div>
          <small>所在磁盘剩余</small>
          <b>{info.available === null ? '未知' : size(info.available)}</b>
        </div>
      </div>
      {suggestion && (
        <p className="backup-warning">
          <AlertTriangle />
          {suggestion}
        </p>
      )}
      {report ? (
        <div className="inspection" role="status">
          {(['database', 'backup'] as const).map((k) => (
            <div key={k} className={report[k].ok ? '' : 'urgent'}>
              {report[k].ok ? <Check /> : <AlertTriangle />}
              <b>
                {k === 'database' ? '当前数据库' : '最新备份'}
                {report[k].ok ? '检查通过' : '需要检查'}
              </b>
              <span>{report[k].message}</span>
            </div>
          ))}
          <small>
            {when(report.at)}　{report.name}
          </small>
          <small>备份反映创建时的内容，之后有更新可点「立即备份」。</small>
        </div>
      ) : (
        <small>检查当前数据库和最新备份的 SQLite 结构、记录格式、关联与历史版本，只读取数据。</small>
      )}
      <details className="cleanup">
        <summary>
          管理旧自动备份　
          {options.length
            ? options.length + ' 份可清理 · ' + size(bytesOf(options))
            : '暂无可清理的备份'}
        </summary>
        <p>
          仅列出超过 30 天的自动备份。保留最近 7
          份自动备份、全部手动备份与操作前快照。清理前会检查最新自动备份。
        </p>
        {!!options.length && (
          <>
            <div className="old-copies">
              {options.map((s) => (
                <label className="pick-row" key={s.name}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(s.name)}
                    disabled={busy}
                    onChange={(e) =>
                      choose(e.target.checked ? [...chosen, s.name] : chosen.filter((n) => n !== s.name))
                    }
                  />
                  {new Date(s.created).toLocaleString('zh-CN')}
                  <span className="grow" />
                  {size(s.size)}
                </label>
              ))}
            </div>
            <div className="actions wrap">
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  choose(selected.length === options.length ? [] : options.map((s) => s.name))
                }
              >
                {selected.length === options.length ? '取消全选' : '全选可清理项'}
              </button>
              <button
                className="secondary danger"
                disabled={busy || !selected.length}
                onClick={() => clean(selected)}
              >
                <Trash2 />
                清理所选 {size(bytesOf(selected))}
              </button>
            </div>
          </>
        )}
      </details>
    </section>
  )
}
export function BackupUnavailable({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="backup-warning">
      无法读取备份列表，请检查目录或权限。
      <button className="link" onClick={retry}>
        <RefreshCw />
        重试
      </button>
    </div>
  )
}
