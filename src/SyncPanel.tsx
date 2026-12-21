import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import {
  MonitorSmartphone,
  ShieldCheck,
  Wifi,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Clock3,
} from 'lucide-react'
import { Modal, Choose } from './ui'
import { useApp } from './app'
import { type State, kindNames, type Item } from '../shared/model'
import { type Decisions, type Interface, type Start, type Status } from '../shared/sync'
import { phone } from './mobile'
const Scan = lazy(() => import('./Scan'))

export function SyncPanel() {
  const { open, space } = useApp()
  if (space !== 'main') return null
  return (
    <Modal title={phone ? '与电脑同步' : '手机同步'} onClose={() => open(null)}>
      <div className="dialog-scroll stack sync-panel">
        <small>试验功能 · 仅限两台通用版设备。请先备份，再连接同一可信网络。</small>
        {phone ? (
          <Suspense fallback={<p>正在准备扫码…</p>}>
            <Scan />
          </Suspense>
        ) : (
          <Desktop />
        )}
      </div>
    </Modal>
  )
}
type Info = Status & { interfaces: Interface[] }
function Desktop() {
  const { api, state, open, synchronized } = useApp()
  const [info, set] = useState<Info>()
  const [address, choose] = useState('')
  const [qr, image] = useState('')
  const [err, fail] = useState('')
  const [busy, lock] = useState(false)
  const [decisions, pick] = useState<Decisions>({})
  const [now, tick] = useState(Date.now())
  const ref = useRef('')
  const ended = useRef(false)
  const mounted = useRef(true)
  const generation = useRef(0)
  async function refresh() {
    const n = generation.current
    try {
      const s = await api<Info>('sync')
      if (n !== generation.current || !mounted.current) return
      if (s.id === ref.current && !['waiting', 'review', 'delivering'].includes(s.stage))
        ended.current = true
      set(s)
      if (s.stage !== 'waiting') image('')
    } catch (e) {
      fail(String(e))
    }
  }
  useEffect(() => {
    mounted.current = true
    void refresh()
    const close = () => {
      if (ended.current) return
      const id = ref.current
      if (id)
        void fetch('/api/main/sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-myspace': '1' },
          keepalive: true,
          body: JSON.stringify({ op: 'cancel', id }),
        }).catch(() => {})
    }
    window.addEventListener('pagehide', close)
    return () => {
      mounted.current = false
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [])
  const stage = info?.stage
  const active = stage === 'waiting' || stage === 'review' || stage === 'delivering'
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => {
      tick(Date.now())
      void refresh()
    }, 1100)
    return () => clearInterval(id)
  }, [active])
  const host =
    info?.interfaces.find((a) => a.address === address)?.address || info?.interfaces[0]?.address || ''
  async function action(op: 'open' | 'approve' | 'cancel') {
    lock(true)
    fail('')
    generation.current++
    try {
      if (op === 'open') {
        const s = await api<Start>('sync', { op, address: host })
        if (!mounted.current) {
          await api('sync', { op: 'cancel', id: s.id })
          return
        }
        ref.current = s.id!
        ended.current = false
        set({ ...s, interfaces: info!.interfaces })
        image(s.qr)
        pick({})
        tick(Date.now())
      } else if (op === 'approve') {
        const result = await api<{ state: State; status: Status }>('sync', {
          op,
          id: info?.id,
          decisions,
          rev: state.rev,
        })
        synchronized(result.state)
        set({ ...result.status, interfaces: info!.interfaces })
      } else {
        await api('sync', { op, id: info?.id })
        ref.current = ''
        await refresh()
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : '操作失败')
      await refresh()
    } finally {
      lock(false)
    }
  }
  const seconds = Math.max(0, Math.ceil(((info?.expires || 0) - now) / 1000))
  const summary = info?.summary
  return (
    <>
      {!info && !err && <p>正在检查本机网络…</p>}
      {err && (
        <p className="urgent" role="alert">
          {err}
        </p>
      )}
      {info && !active && (
        <>
          {stage === 'complete' && ref.current === info.id ? (
            <div className="sync-hero success">
              <CheckCircle2 />
              <h2>两端已同步</h2>
              <p>手机已保存记录，临时连接已关闭。</p>
              <button className="primary" onClick={() => open(null)}>
                完成
              </button>
            </div>
          ) : (
            <>
              {['expired', 'error', 'cancelled'].includes(stage || '') && (
                <p className="callout">{info.message || '上次连接已结束，可重新生成二维码。'}</p>
              )}
              <div className="sync-hero">
                <MonitorSmartphone />
                <h2>回到同一网络，再同步</h2>
                <p>打开安卓端「自留地通用版」，从底部的「同步」扫描电脑二维码。</p>
              </div>
              {host ? (
                <label>
                  电脑所在的局域网
                  <Choose
                    label="同步网卡"
                    value={host}
                    onChange={choose}
                    options={info.interfaces.map((i) => [i.address, i.name + ' · ' + i.address])}
                  />
                </label>
              ) : (
                <div className="callout">
                  未找到可用的内网地址，请连接 Wi-Fi 或有线局域网。
                  <button onClick={refresh}>重新检查</button>
                </div>
              )}
              {host.startsWith('100.') && (
                <small>
                  此网卡使用共享地址。请选择与手机连接同一网络的网卡。如果网络限制设备互访，可以让电脑连接手机热点后重试。
                </small>
              )}
              <div className="sync-notice">
                <ShieldCheck />
                <span>
                  仅在选定的网卡临时开放 3
                  分钟。确认后同步正式空间的全部记录，包括财务、履历与回收站。附件、偏好、运行中计时和历史版本留在各自设备。
                </span>
              </div>
              <button className="primary" disabled={busy || !host} onClick={() => action('open')}>
                <Wifi />
                {busy ? '正在准备…' : '生成同步二维码'}
              </button>
            </>
          )}
        </>
      )}
      {active && (
        <>
          <div className="between">
            <small>
              <Wifi /> {info?.address}
            </small>
            <small>
              <Clock3 /> 剩余 {seconds} 秒
            </small>
          </div>
          {stage === 'waiting' && (
            <div className="sync-hero">
              {qr ? (
                <>
                  <img className="pair-qr" src={qr} alt="一次性同步二维码" />
                  <h3>用安卓端的「同步」扫码</h3>
                  <p>只在自己的手机上扫描，请勿分享二维码。</p>
                </>
              ) : (
                <p>已有临时连接。请返回原窗口，或关闭后重新生成。</p>
              )}
            </div>
          )}
          {stage === 'review' && summary && (
            <>
              <div className="verify">
                <small>核对手机上显示的配对码</small>
                <strong>{info?.code}</strong>
                <p>仅在两边相同且手机属于你时确认。</p>
              </div>
              <div className="sync-counts">
                <div>
                  电脑接收<b>{summary.toPC}</b>
                </div>
                <div>
                  手机接收<b>{summary.toPhone}</b>
                </div>
                <div>
                  需选择<b>{summary.conflicts.length}</b>
                </div>
              </div>
              <small>
                电脑共 {summary.pcCount} 条，手机共 {summary.phoneCount} 条。电脑写入前自动保留完整快照。
              </small>
              {!!(summary.trashPC + summary.trashPhone) && (
                <div className="callout">
                  本次会将电脑上的 {summary.trashPC} 条、手机上的 {summary.trashPhone}{' '}
                  条记录移至回收站。可在「设置 → 回收站」恢复。
                </div>
              )}
              {summary.conflicts.map((c) => (
                <div className="conflict" key={c.id}>
                  <h3>
                    <AlertTriangle />
                    {c.reason}
                  </h3>
                  {(['desktop', 'phone'] as const).map((source) => {
                    const i = c[source]
                    return (
                      <div key={source}>
                        <label>
                          <input
                            type="radio"
                            name={c.id}
                            disabled={!i}
                            checked={decisions[c.id] === source}
                            onChange={() => pick({ ...decisions, [c.id]: source })}
                          />
                          {source === 'desktop' ? '保留电脑版本' : '保留手机版本'}
                        </label>
                        {i ? <Version item={i} /> : <small>无此记录</small>}
                      </div>
                    )
                  })}
                </div>
              ))}
              <button
                className="primary"
                disabled={busy || summary.conflicts.some((c) => !decisions[c.id])}
                onClick={() => action('approve')}
              >
                配对码一致，确认同步
              </button>
            </>
          )}
          {stage === 'delivering' && (
            <div className="sync-hero">
              <RefreshCw className="spin" />
              <h3>电脑已保存，等待手机确认</h3>
              <p>请让手机端保持在同步页面。</p>
            </div>
          )}
          <button className="secondary" disabled={busy} onClick={() => action('cancel')}>
            关闭临时连接
          </button>
        </>
      )}
    </>
  )
}
function Version({ item: i }: { item: Item }) {
  return (
    <details>
      <summary>
        {kindNames[i.kind]} · {i.title} {i.deleted ? '（已删除）' : i.completed ? '（已完成）' : ''}
      </summary>
      <small>修改于 {new Date(i.updated).toLocaleString('zh-CN')}</small>
      <pre>{i.body}</pre>
      <details>
        <summary>全部字段</summary>
        <pre>{JSON.stringify(i, null, 2)}</pre>
      </details>
    </details>
  )
}
