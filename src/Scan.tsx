import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { ScanLine, Camera, Image, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { ticketSchema, type Ticket } from '../shared/sync'
import { useApp } from './app'
import { offer, phoneInfo, request, applyResult } from './mobile'

function decode(source: CanvasImageSource, w: number, h: number) {
  if (!w || !h) return
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 1120 / Math.max(w, h))
  canvas.width = w * ratio
  canvas.height = h * ratio
  if (!canvas.width || !canvas.height) return
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' })?.data
}
function clientKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}
export default function Scan() {
  const { state, synchronized, open } = useApp()
  const { synced, dirty, workspace } = phoneInfo()
  const [ticket, setTicket] = useState<Ticket>()
  const [camera, showCamera] = useState(false)
  const [error, fail] = useState('')
  const [code, showCode] = useState('')
  const [done, finish] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const alive = useRef(true)
  const attempt = useRef(0)
  const active = useRef<{ t: Ticket; client: string } | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const interval = useRef<number | undefined>(undefined)
  function stop() {
    attempt.current++
    window.clearInterval(interval.current)
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    if (video.current) video.current.srcObject = null
    if (alive.current) showCamera(false)
  }
  function cancel() {
    const conn = active.current
    active.current = null
    if (conn) void request(conn.t, conn.client, 'cancel').catch(() => {})
  }
  useEffect(() => {
    alive.current = true
    function hide() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      alive.current = false
      stop()
      cancel()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  function scanned(value: string) {
    stop()
    let data: unknown
    try {
      data = JSON.parse(value)
    } catch {}
    const parsed = ticketSchema.safeParse(data)
    if (!parsed.success) {
      fail('请扫描电脑「手机同步」里刚生成的二维码。')
      return
    }
    const t = parsed.data
    if (t.expires <= Date.now()) {
      fail('二维码已过期。请在电脑重新生成，并检查两端时间。')
      return
    }
    if (workspace && workspace !== t.workspace) {
      fail('与之前的电脑空间不一致，已停止同步。请检查电脑是否打开了原来的数据。')
      return
    }
    setTicket(t)
    fail('')
  }
  async function start() {
    stop()
    fail('')
    showCamera(true)
    const id = attempt.current
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      })
      if (attempt.current !== id || !alive.current || !video.current) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      stream.current = media
      const v = video.current
      v.srcObject = media
      await v.play()
      if (attempt.current !== id) return
      interval.current = window.setInterval(() => {
        if (v.readyState < 2) return
        const data = decode(v, v.videoWidth, v.videoHeight)
        if (data) scanned(data)
      }, 240)
    } catch {
      if (id === attempt.current) {
        stop()
        fail('未能打开相机。请允许相机权限，或选择一张二维码照片。')
      }
    }
  }
  async function readPhoto(file: File) {
    stop()
    fail('')
    try {
      if (file.size > 12 * 1024 * 1024) throw Error()
      const bitmap = await createImageBitmap(file)
      let value
      try {
        value = decode(bitmap, bitmap.width, bitmap.height)
      } finally {
        bitmap.close()
      }
      if (!value) throw Error()
      if (alive.current) scanned(value)
    } catch {
      fail('未识别到二维码，请选取完整、清晰的二维码图片。')
    }
  }
  async function send() {
    if (active.current || !ticket) return
    if (ticket.expires <= Date.now()) {
      setTicket(undefined)
      fail('二维码已过期，请重新扫码。')
      return
    }
    const client = clientKey(),
      conn = { t: ticket, client }
    const rev = state.rev
    try {
      const body = offer(ticket, client)
      active.current = conn
      showCode(client.slice(0, 6).toUpperCase())
      await request(ticket, client, 'offer', body)
      while (active.current === conn) {
        await new Promise((resolve) => setTimeout(resolve, 1000))
        if (active.current !== conn) return
        const result = await request(ticket, client, 'result')
        if (active.current !== conn) return
        if (!result) continue
        const next = applyResult(ticket, rev, result)
        active.current = null
        synchronized(next)
        try {
          await request(ticket, client, 'ack')
          finish('共 ' + next.items.length + ' 条记录已保存在手机，可以离线使用。')
        } catch {
          finish('记录已保存在手机。电脑未收到回执，关闭临时连接后可再次扫码核对。')
        }
        return
      }
    } catch (e) {
      if (!alive.current) return
      cancel()
      setTicket(undefined)
      showCode('')
      fail(e instanceof Error ? e.message : '同步未完成，请重新扫码')
    }
  }
  if (done)
    return (
      <div className="sync-hero">
        <CheckCircle2 />
        <h2>已保存到手机</h2>
        <p>{done}</p>
        <button className="primary" onClick={() => open(null)}>
          完成
        </button>
      </div>
    )
  if (code)
    return (
      <>
        <div className="verify">
          <small>请对照电脑上的配对码</small>
          <strong>{code}</strong>
          <p>一致时，在电脑确认同步。请保持这个页面打开。</p>
        </div>
        <button className="secondary" onClick={() => open(null)}>
          关闭
        </button>
      </>
    )
  if (ticket)
    return (
      <>
        <div className="sync-hero">
          <ShieldCheck />
          <h2>确认是自己的电脑</h2>
          <p>{ticket.host} · 仅本次连接</p>
        </div>
        <div className="sync-notice">
          <ShieldCheck />
          <span>
            将发送手机全部 {state.items.length}{' '}
            条记录，包括财务、履历和回收站。电脑确认后合并，手机保留同步前快照。请只使用自己电脑上刚生成的二维码。
          </span>
        </div>
        <button className="primary" onClick={send}>
          发送并核对配对码
        </button>
        <button className="secondary" onClick={() => setTicket(undefined)}>
          重新扫码
        </button>
      </>
    )
  return (
    <>
      <div className="sync-hero" hidden={camera}>
        <ScanLine />
        <h2>{dirty ? dirty + ' 条记录有本地改动' : '手机记录已保存在本机'}</h2>
        <p>{synced ? '上次同步 · ' + new Date(synced).toLocaleString('zh-CN') : '尚未与电脑同步'}</p>
      </div>
      <video ref={video} muted playsInline hidden={!camera} aria-label="扫描电脑二维码" />
      {error && (
        <div className="callout urgent" role="alert">
          {error}
        </div>
      )}
      <p>
        {camera
          ? '将电脑上的二维码完整放入画面中。'
          : '让手机和电脑连上同一局域网。在电脑中打开「设置 → 手机同步」，点击「生成同步二维码」。'}
      </p>
      {camera ? (
        <button className="secondary" onClick={stop}>
          停止扫码
        </button>
      ) : (
        <>
          <button className="primary" onClick={start}>
            <Camera />
            扫描电脑二维码
          </button>
          <label className="secondary choose-qr">
            <Image />
            从图片识别二维码
            <input
              aria-label="选择二维码图片"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (f) void readPhoto(f)
              }}
            />
          </label>
          <small>电脑关机时仍可记录。附件、偏好、历史版本与进行中的计时不参与同步。</small>
        </>
      )}
    </>
  )
}
