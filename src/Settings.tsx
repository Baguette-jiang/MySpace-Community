import { useEffect, useState } from 'react'
import { version as buildVersion } from '../package.json'
import {
  Download,
  QrCode,
  HardDrive,
  RotateCcw,
  FileUp,
  Archive,
  Trash2,
  Check,
  Star,
  History,
  Monitor,
  ShieldCheck,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react'
import { Head, Tabs, IconButton, Choose, Move, reorder } from './ui'
import { useApp, saveDownload } from './app'
import {
  type Prefs,
  type SystemInfo,
  type State,
  navigation,
  optionalPages,
  fileSize,
  localDate,
} from '../shared/model'
import { csvString } from '../shared/export'
import { GuideSetting } from './Guide'
import { PhoneTools } from './PhoneTools'
import { BackupStatus, PhoneCheck, BackupUnavailable } from './BackupStatus'
import { phone, phoneInfo, beforeSync } from './mobile'
export function Settings() {
  const { state, open, space, switchSpace, area } = useApp()
  const [tab, choose] = useState(
    area === 'backups' ? '数据与备份' : area === 'modules' ? '导航与领域' : '个人偏好',
  )
  return (
    <>
      <Head
        title="设置"
        sub={
          space === 'demo'
            ? '当前使用独立演示库，所做更改不会写入正式空间。'
            : '自留地通用版 · ' + buildVersion + ' · 本机存储'
        }
      >
        {space === 'main' && (
          <button className="secondary" onClick={() => open('assistantSettings')}>
            <Sparkles />
            AI 设置
          </button>
        )}
        {space === 'main' && (
          <button className="primary" onClick={() => open('sync')}>
            <QrCode />
            {phone ? '与电脑同步' : '手机同步'}
          </button>
        )}
        {!phone && (
          <button className="secondary" onClick={switchSpace}>
            <HardDrive />
            {space === 'demo' ? '返回正式空间' : '进入演示空间'}
          </button>
        )}
      </Head>
      <div className="toolbar">
        <Tabs
          options={['个人偏好', '导航与领域', '数据与备份', '快捷键']}
          value={tab}
          onChange={choose}
        />
      </div>
      {phone && tab === '个人偏好' && <PhoneTools />}
      {tab === '数据与备份' ? (
        phone ? (
          <PhoneData />
        ) : (
          <Backups />
        )
      ) : tab === '快捷键' ? (
        <div className="card">
          {[
            ['全局搜索', 'Ctrl K 或 /'],
            ['一句话记录与快速收件', 'Q 或 Ctrl Shift Space'],
            ['快速记账', 'B'],
            ['新增任务', 'T'],
            ['新增笔记', 'N'],
            ['保存编辑', 'Ctrl Enter'],
            ['关闭弹窗', 'Esc'],
          ].map(([name, key]) => (
            <div className="simple-line between" key={key}>
              {name}
              <kbd>{key}</kbd>
            </div>
          ))}
          <p>快捷键在此页面及应用内其他页面生效。单键快捷方式在输入时停用。</p>
        </div>
      ) : (
        <Preferences key={tab + state.prefs.theme} nav={tab === '导航与领域'} />
      )}
      {tab === '个人偏好' && <GuideSetting />}
      <div className="card shortcuts">
        <button onClick={() => open('recent')}>
          <History />
          最近访问
        </button>
        <button onClick={() => open('favorites')}>
          <Star />
          收藏
        </button>
        <button onClick={() => open('archive')}>
          <Archive />
          归档
        </button>
        <button onClick={() => open('trash')}>
          <Trash2 />
          回收站
        </button>
      </div>
      {tab === '个人偏好' && <Notices />}
    </>
  )
}

function Notices() {
  const [text, setText] = useState('')
  const [failed, fail] = useState(false)
  async function load() {
    fail(false)
    try {
      setText((await import('../.local/notices.txt?raw')).default)
    } catch {
      fail(true)
    }
  }
  return (
    <details
      className="card notices"
      onToggle={(e) => {
        if (e.currentTarget.open && !text) void load()
      }}
    >
      <summary>开源许可与第三方声明</summary>
      {failed ? (
        <p role="alert">
          暂时无法载入。
          <button className="link" onClick={load}>
            重试
          </button>
        </p>
      ) : (
        <pre tabIndex={0} aria-label="许可证正文">
          {text || '正在读取本地许可…'}
        </pre>
      )}
    </details>
  )
}
function PhoneData() {
  const { state, open, notice, synchronized } = useApp()
  const { synced, dirty } = phoneInfo()
  return (
    <div className="card stack">
      <h2>手机本地数据</h2>
      <PhoneCheck />
      <p>
        本机共 {state.items.length} 条记录，{dirty} 条有本地改动。
        {synced ? '上次同步于 ' + new Date(synced).toLocaleString('zh-CN') : '还没有与电脑同步。'}
      </p>
      <button className="primary" onClick={() => open('sync')}>
        <QrCode />
        与电脑同步
      </button>
      <small>
        卸载或清除数据前请先导出记录。JSON 含回收站及私人记录，请妥善保存。手机暂不支持导入
        JSON，整库备份恢复请在电脑操作。
      </small>
      <button
        className="secondary"
        onClick={() =>
          saveDownload(
            '自留地通用版-手机记录-' + localDate() + '.json',
            JSON.stringify(state, null, 2),
            'application/json',
          )
        }
      >
        <Download />
        导出手机记录 JSON
      </button>
      <button
        className="secondary"
        onClick={() => {
          if (!confirm('用上次同步前的手机快照替换本机数据？此后新增的内容将移入快照，电脑不受影响。'))
            return
          try {
            synchronized(beforeSync())
            notice('已交换当前数据与上次手机快照')
          } catch (e) {
            notice(String(e), true)
          }
        }}
      >
        <RotateCcw />
        交换手机当前数据与同步前快照
      </button>
    </div>
  )
}
function Preferences({ nav }: { nav: boolean }) {
  const {
    state: { prefs },
    preferences,
    open,
    notice,
  } = useApp()
  const [start] = useState(prefs)
  const [p, set] = useState(prefs)
  const [customName, name] = useState('')
  const [areas, setAreas] = useState(p.areas.join('，'))
  const patch = (v: Partial<Prefs>) => set({ ...p, ...v })
  const editNav = (n: number, v: Partial<Prefs['nav'][number]>) =>
    patch({ nav: p.nav.map((r, i) => (i === n ? { ...r, ...v } : r)) })
  return (
    <form
      className="card settings stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (p.focusMinutes < 1 || p.focusMinutes > 240) {
          notice('专注时间应在 1 到 240 分钟之间', true)
          return
        }
        const next: Prefs = {
          ...p,
          areas: [
            ...new Set([
              ...areas
                .split(/[,，]/)
                .map((s) => s.trim())
                .filter(Boolean),
              ...p.custom.map((r) => r.area),
            ]),
          ],
        }
        // Send only what this form changed. Other preferences may have been saved while it
        // was open (sidebar, home layout and mode), and the form's copy of them is stale.
        const changed = Object.fromEntries(
          Object.entries(next).filter(
            ([k, v]) => JSON.stringify(v) !== JSON.stringify(start[k as keyof Prefs]),
          ),
        ) as Partial<Prefs>
        void preferences(changed, nav ? '导航已保存' : '偏好已保存')
      }}
    >
      {nav ? (
        <>
          <section className="module-picker" aria-label="可选模块">
            <div className="between wrap">
              <h2>选择常用模块</h2>
              <button type="submit" className="primary">
                <Check />
                保存导航
              </button>
            </div>
            <p>勾选要放在侧栏的模块。隐藏后仍可搜索已有记录。</p>
            <div className="module-options">
              {p.nav.map(
                ({ id, label, hidden }, index) =>
                  optionalPages[id] && (
                    <label key={id}>
                      <input
                        type="checkbox"
                        aria-label={label}
                        checked={!hidden}
                        onChange={(e) => editNav(index, { hidden: !e.target.checked })}
                      />
                      <span>
                        <b>{label}</b>
                        <small>{optionalPages[id]}</small>
                      </span>
                    </label>
                  ),
              )}
            </div>
          </section>
          <h2>领域与分组</h2>
          <label>
            自定义领域，以逗号分隔
            <input value={areas} onChange={(e) => setAreas(e.target.value)} />
          </label>
          <small>移除领域不会删除历史记录。更改下方分组名称和顺序可重组侧栏。</small>
          <h3>我的领域</h3>
          <small>
            将上方任一领域或新领域加入侧栏，集中管理该领域的任务、项目和笔记。归档后记录仍可搜索和回顾。
          </small>
          <div className="actions">
            <input
              placeholder="新领域或现有领域名称"
              maxLength={40}
              value={customName}
              onChange={(e) => name(e.target.value)}
            />
            <button
              className="secondary"
              type="button"
              disabled={!customName.trim() || p.custom.some((r) => r.area === customName.trim())}
              onClick={() => {
                const area = customName.trim()
                patch({ custom: [...p.custom, { label: area, area, hidden: false, archived: false }] })
                name('')
              }}
            >
              添加到侧栏
            </button>
          </div>
          {p.custom.map((r, n) => (
            <div className="actions wrap" key={r.area}>
              <small>{r.area}</small>
              <input
                className="grow"
                required
                maxLength={50}
                aria-label="领域显示名"
                value={r.label}
                onChange={(e) =>
                  patch({ custom: p.custom.map((a) => (a === r ? { ...a, label: e.target.value } : a)) })
                }
              />
              <IconButton
                label={r.hidden ? '显示领域' : '隐藏领域'}
                onClick={() =>
                  patch({ custom: p.custom.map((a) => (a === r ? { ...a, hidden: !a.hidden } : a)) })
                }
              >
                {r.hidden ? <EyeOff /> : <Eye />}
              </IconButton>
              <button
                className="subtle"
                type="button"
                onClick={() =>
                  patch({ custom: p.custom.map((a) => (a === r ? { ...a, archived: !a.archived } : a)) })
                }
              >
                {r.archived ? '取消归档' : '归档'}
              </button>
              <Move
                at={n}
                size={p.custom.length}
                onMove={(to) => patch({ custom: reorder(p.custom, n, to) })}
              />
            </div>
          ))}
          <h3>导航排序</h3>
          {p.nav.map((r, n) => (
            <div className="nav-edit" key={r.id}>
              <input
                aria-label="名称"
                required
                value={r.label}
                onChange={(e) => editNav(n, { label: e.target.value })}
              />
              <input
                aria-label="分组"
                value={r.group}
                onChange={(e) => editNav(n, { group: e.target.value })}
              />
              <IconButton
                label={r.hidden ? '显示' : '隐藏'}
                disabled={r.id === 'home'}
                onClick={() => editNav(n, { hidden: !r.hidden })}
              >
                {r.hidden ? <EyeOff /> : <Eye />}
              </IconButton>
              <Move at={n} size={p.nav.length} onMove={(to) => patch({ nav: reorder(p.nav, n, to) })} />
            </div>
          ))}
          <button type="button" className="link" onClick={() => patch({ nav: navigation })}>
            恢复默认导航
          </button>
        </>
      ) : (
        <>
          <h2>个人偏好</h2>
          <div className="form-grid">
            <label>
              昵称
              <input
                maxLength={32}
                placeholder="怎么称呼你？"
                value={p.nick}
                onChange={(e) => patch({ nick: e.target.value })}
              />
            </label>
            <label className="full">
              首页的一句话
              <input
                value={p.motto}
                maxLength={100}
                placeholder="选填"
                onChange={(e) => patch({ motto: e.target.value })}
              />
            </label>
            <label>
              默认专注时长（分钟）
              <input
                type="number"
                required
                min={1}
                max={240}
                value={p.focusMinutes}
                onChange={(e) => patch({ focusMinutes: +e.target.value })}
              />
            </label>
            <label>
              主题
              <Choose
                label="主题"
                options={[
                  ['light', '浅色'],
                  ['dark', '深色'],
                  ['system', '跟随系统'],
                ]}
                value={p.theme}
                onChange={(v) => patch({ theme: v as Prefs['theme'] })}
              />
            </label>
          </div>
          <label>强调色</label>
          <div className="actions wrap">
            {['#116b72', '#32669c', '#7155a0', '#a45232', '#964862'].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                className="swatch"
                style={{ background: c }}
                onClick={() => patch({ accent: c })}
              >
                {p.accent === c && <Check />}
              </button>
            ))}
            <input
              type="color"
              aria-label="自定义强调色"
              value={p.accent}
              onChange={(e) => patch({ accent: e.target.value })}
            />
          </div>
          <button type="button" className="link" onClick={() => open('layout')}>
            <Monitor />
            调整首页布局
          </button>
        </>
      )}
      <button className="primary fit" type="submit">
        <Check />
        保存设置
      </button>
    </form>
  )
}
function Backups() {
  const { state, space, api, notice, restored } = useApp()
  const [info, set] = useState<SystemInfo>()
  const [unavailable, failed] = useState(false)
  const [busy, lock] = useState(false)
  async function load() {
    failed(false)
    try {
      set(await api<SystemInfo>('info'))
    } catch (e) {
      failed(true)
      notice(String(e), true)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  async function restore(source: string | File) {
    if (
      !confirm(
        '确定以此备份覆盖当前' +
          (space === 'main' ? '正式' : '演示') +
          '空间？恢复前会自动保留当前数据库快照。请使用本空间的自留地通用版备份。',
      )
    )
      return
    lock(true)
    try {
      const data =
        typeof source === 'string'
          ? await api<State>('restore', { name: source, rev: state.rev })
          : await api<State>('upload?rev=' + state.rev, source)
      restored(data)
      await load()
    } catch (e) {
      notice(String(e), true)
    } finally {
      lock(false)
    }
  }
  const prefix = 'MySpace-Community-' + space + '-' + localDate()
  return (
    <div className="stack">
      {unavailable ? (
        <BackupUnavailable retry={load} />
      ) : info ? (
        <BackupStatus info={info} busy={busy} lock={lock} update={set} reload={load} />
      ) : (
        <p>正在读取备份状态…</p>
      )}
      <div className="card stack">
        <div className="section-head">
          <ShieldCheck />
          <h2>完整备份与恢复</h2>
        </div>
        <p>每天首次运行时保存快照，包含附件和回收站。备份未加密，请妥善保管并定期复制到另一块磁盘。</p>
        <small className="break">
          数据库　{info?.db}
          <br />
          备份目录　{info?.backup}
        </small>
        <div className="actions wrap">
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              lock(true)
              try {
                set(await api<SystemInfo>('backup', {}))
                notice('完整备份已创建')
              } catch (e) {
                notice(String(e), true)
              } finally {
                lock(false)
              }
            }}
          >
            <HardDrive />
            {busy ? '处理中…' : '立即备份'}
          </button>
          <label className="secondary file-btn">
            <FileUp />
            从文件恢复
            <input
              type="file"
              disabled={busy}
              accept=".sqlite"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void restore(f)
              }}
            />
          </label>
        </div>
        <div>
          {info?.snapshots.map((s) => (
            <div className="simple-line" key={s.name}>
              <div className="grow">
                {s.name.startsWith('before')
                  ? '操作前快照'
                  : s.name.startsWith('auto')
                    ? '自动备份'
                    : '手动备份'}
                <small>
                  {new Date(s.created).toLocaleString('zh-CN')} · {fileSize(s.size)}
                </small>
              </div>
              <a className="link" href={'/api/' + space + '/backup/' + s.name} download>
                <Download />
                下载
              </a>
              <button className="secondary" disabled={busy} onClick={() => restore(s.name)}>
                <RotateCcw />
                恢复
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="card stack">
        <h2>开放格式导出</h2>
        <p>
          JSON 包含设置、记录与附件索引。CSV 包括全部记录，金额单位为分。文件内容需使用完整备份保留。
        </p>
        <div className="actions wrap">
          <button
            className="secondary"
            onClick={() =>
              saveDownload(prefix + '.json', JSON.stringify(state, null, 2), 'application/json')
            }
          >
            <Download />
            JSON
          </button>
          <button
            className="secondary"
            onClick={() => saveDownload(prefix + '.csv', csvString(state.items), 'text/csv')}
          >
            <Download />
            CSV
          </button>
          <button
            className="secondary"
            onClick={() =>
              saveDownload(
                prefix + '.md',
                state.items
                  .filter((i) => ['note', 'journal', 'review'].includes(i.kind) && !i.deleted)
                  .map((i) => '# ' + i.title + '\n\n' + i.body)
                  .join('\n\n---\n\n'),
              )
            }
          >
            <Download />
            Markdown
          </button>
        </div>
      </div>
    </div>
  )
}
