import { networkInterfaces } from 'node:os'
import { Socket } from 'node:net'
import { randomBytes, timingSafeEqual, X509Certificate } from 'node:crypto'
import { createServer, type Server } from 'node:https'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { generate } from 'selfsigned'
import QRCode from 'qrcode'
import { z } from 'zod'
import { ClientError, type Workspace } from './store.ts'
import { baseline, planSync } from './merge.ts'
import {
  lanIPv4,
  sameLan,
  limit,
  syncPacket,
  version,
  validBody,
  type Status,
  type Interface,
  type Start,
  type Ticket,
} from '../shared/sync.ts'

const commands = z.discriminatedUnion('op', [
  z.object({ op: z.literal('open'), address: z.string().refine(lanIPv4) }),
  z.object({
    op: z.literal('approve'),
    id: z.string().uuid(),
    rev: z.number().int(),
    decisions: z.record(z.string().uuid(), z.enum(['phone', 'desktop'])),
  }),
  z.object({ op: z.literal('cancel'), id: z.string().uuid() }),
])
type Pending = { plan: ReturnType<typeof planSync>; rev: number; client: string }
type Session = {
  netmask: string
  server: Server
  ws: Workspace
  ticket: Ticket
  status: Status
  timer: NodeJS.Timeout
  pending?: Pending
  response?: string
}
const testMode = process.env.NODE_ENV === 'test' && process.env.MYSPACE_SYNC_TEST === 'loopback'
function adapters(): (Interface & { netmask: string })[] {
  if (testMode) return [{ name: '测试回环', address: '192.168.100.100', netmask: '255.255.255.0' }]
  return Object.entries(networkInterfaces())
    .flatMap(([name, addrs]) =>
      (addrs || [])
        .filter((a) => !a.internal && a.family === 'IPv4' && lanIPv4(a.address))
        .map((a) => ({ name, address: a.address, netmask: a.netmask })),
    )
    .sort((a, b) => Number(/wlan|wi-fi|无线/i.test(b.name)) - Number(/wlan|wi-fi|无线/i.test(a.name)))
}
function sameSecret(a: string | undefined, b: string) {
  return (
    a !== undefined &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  )
}
async function packet(req: IncomingMessage) {
  if (
    req.headers['content-type'] !== 'application/json' ||
    !Number(req.headers['content-length']) ||
    Number(req.headers['content-length']) > limit
  )
    throw Error()
  const chunks: Buffer[] = []
  let length = 0
  for await (const buf of req) {
    length += buf.length
    if (length > limit) throw Error()
    chunks.push(buf)
  }
  return syncPacket.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
}
export class SyncHost {
  private current?: Session
  private opening = false
  private last: Status = { stage: 'idle' }
  private ttl: number
  constructor(ttl = 3 * 60_000) {
    this.ttl = ttl
  }
  status() {
    return {
      ...(this.current?.status || this.last),
      interfaces: adapters().map(({ name, address }) => ({ name, address })),
    }
  }
  cancel(stage: Status['stage'] = 'cancelled') {
    const s = this.current
    if (!s) return
    this.current = undefined
    clearTimeout(s.timer)
    this.last = {
      stage,
      id: s.status.id,
      message:
        stage !== 'complete' && s.response
          ? '电脑已保存，手机尚未确认。重新扫码可核对并补齐。'
          : undefined,
    }
    s.server.close()
    s.server.closeAllConnections()
  }
  private async begin(ws: Workspace, address: string): Promise<Start> {
    if (this.opening || this.current) throw new ClientError('已有同步窗口，请先关闭', 409)
    const adapter = adapters().find((a) => a.address === address)
    if (!adapter) throw new ClientError('该网络已断开，请重新选择')
    this.opening = true
    let server: Server | undefined
    try {
      const key = await generate([{ name: 'commonName', value: 'MySpace temporary sync' }], {
        keyType: 'ec',
        curve: 'P-256',
        algorithm: 'sha256',
        notBeforeDate: new Date(Date.now() - 3600_000),
        notAfterDate: new Date(Date.now() + 3600_000),
        extensions: [
          { name: 'basicConstraints', cA: false },
          { name: 'keyUsage', digitalSignature: true },
          { name: 'extKeyUsage', serverAuth: true },
          { name: 'subjectAltName', altNames: [{ type: 7, ip: address }] },
        ],
      })
      const pin = new X509Certificate(key.cert).fingerprint256.replaceAll(':', '').toLowerCase()
      const id = crypto.randomUUID()
      server = createServer(
        {
          cert: key.cert,
          key: key.private,
          minVersion: 'TLSv1.2',
          handshakeTimeout: 5000,
          requestTimeout: 20000,
          headersTimeout: 7000,
        },
        (req, res) => {
          void this.remote(id, req, res).catch(() => res.destroy())
        },
      )
      server.maxConnections = 6
      server.prependListener('connection', (socket) => {
        const peer = socket instanceof Socket ? socket.remoteAddress || '' : ''
        if (!(testMode ? peer === '127.0.0.1' : sameLan(address, peer, adapter.netmask)))
          socket.destroy()
      })
      server.keepAliveTimeout = 1500
      server.setTimeout(23000)
      const listener = server
      await new Promise<void>((resolve, reject) => {
        listener.once('error', reject)
        listener.listen({ host: testMode ? '127.0.0.1' : address, port: 0, exclusive: true }, () => {
          listener.off('error', reject)
          resolve()
        })
      })
      listener.on('error', () => {
        if (this.current?.server === listener) this.cancel('error')
      })
      const addr = listener.address()
      if (!addr || typeof addr === 'string') throw Error('无法使用选定网卡')
      const expires = Date.now() + this.ttl
      const ticket: Ticket = {
        v: version,
        host: address,
        port: addr.port,
        token: randomBytes(32).toString('hex'),
        pin,
        workspace: ws.syncIdentity(),
        expires,
      }
      const qr = await QRCode.toDataURL(JSON.stringify(ticket), {
        width: 410,
        margin: 4,
        errorCorrectionLevel: 'M',
      })
      const status: Status = { stage: 'waiting', expires, address, id }
      this.current = {
        netmask: adapter.netmask,
        ws,
        ticket,
        server: listener,
        status,
        timer: setTimeout(() => this.cancel('expired'), this.ttl),
      }
      return { ...status, qr }
    } catch {
      server?.close()
      throw new ClientError('无法在选定网卡启动临时同步，请检查连接或更换网卡')
    } finally {
      this.opening = false
    }
  }
  async command(ws: Workspace, raw: unknown) {
    if (ws.space !== 'main') throw new ClientError('演示空间不参与同步', 403)
    const command = commands.parse(raw)
    if (command.op === 'open') return this.begin(ws, command.address)
    const s = this.current
    if (!s || s.ws !== ws || s.status.id !== command.id)
      throw new ClientError('同步会话已结束，请重新扫码', 409)
    if (command.op === 'cancel') {
      this.cancel()
      return this.status()
    }
    if (s.status.stage !== 'review' || !s.pending || s.ticket.expires <= Date.now())
      throw new ClientError('当前没有待确认的同步', 409)
    const state = ws.state()
    if (s.pending.rev !== state.rev || state.rev !== command.rev) {
      this.cancel('error')
      throw new ClientError('电脑记录已有变化，请刷新后重新扫码', 409)
    }
    let writes
    try {
      writes = s.pending.plan.decide(command.decisions)
    } catch (e) {
      throw new ClientError((e as Error).message)
    }
    const preview = new Map(state.items.map((i) => [i.id, i]))
    for (const i of writes) preview.set(i.id, i)
    if (preview.size > 30000 || writes.length > 5000)
      throw new ClientError('单次同步最多写入 5000 条，工作空间最多 30000 条')
    const result = (items: typeof state.items) => ({
      v: version,
      workspace: s.ticket.workspace,
      items,
      base: baseline(items),
    })
    try {
      validBody(result([...preview.values()]), limit - 4096)
    } catch {
      throw new ClientError('记录内容过多，暂时不能同步，电脑未修改。')
    }
    if (writes.length) ws.backup('before')
    const saved = writes.length ? ws.change({ rev: state.rev, items: writes }) : state
    s.response = JSON.stringify(result(saved.items))
    s.status = { ...s.status, stage: 'delivering', summary: undefined }
    return { state: saved, status: s.status }
  }
  private async remote(id: string, req: IncomingMessage, res: ServerResponse) {
    const end = (code: number, body = '{}') => {
      res.writeHead(code, {
        'Content-Type': 'application/json;charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'close',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(body)
    }
    const s = this.current
    const addr = req.socket.remoteAddress || ''
    if (
      !s ||
      s.status.id !== id ||
      s.ticket.expires <= Date.now() ||
      req.method !== 'POST' ||
      req.headers.origin ||
      req.headers.host !== s.ticket.host + ':' + s.ticket.port ||
      !(testMode ? addr === '127.0.0.1' : sameLan(s.ticket.host, addr, s.netmask)) ||
      !sameSecret(req.headers.authorization, 'Bearer ' + s.ticket.token)
    )
      return end(403)
    if (req.url === '/offer') {
      if (s.status.stage !== 'waiting') return end(409)
      try {
        const p = await packet(req)
        if (
          p.workspace !== s.ticket.workspace ||
          this.current !== s ||
          s.status.stage !== 'waiting' ||
          s.ticket.expires <= Date.now()
        )
          return end(409)
        const pc = s.ws.state()
        const plan = planSync(pc.items, p.items, p.base)
        s.pending = { plan, rev: pc.rev, client: p.client }
        s.status = {
          ...s.status,
          stage: 'review',
          code: p.client.slice(0, 6).toUpperCase(),
          summary: plan.summary,
        }
        return end(202)
      } catch {
        return end(400)
      }
    }
    // A second phone with a copy of the QR cannot fetch the first phone's result.
    if (
      !s.pending ||
      !sameSecret(req.headers['x-myspace-client'] as string | undefined, s.pending.client)
    )
      return end(403)
    if (req.url === '/result') return s.response ? end(200, s.response) : end(202)
    if (req.url === '/ack' && s.response) {
      res.once('finish', () => {
        if (this.current === s) this.cancel('complete')
      })
      return end(200)
    }
    if (req.url === '/cancel') {
      res.once('finish', () => {
        if (this.current === s) this.cancel()
      })
      return end(200)
    }
    return end(404)
  }
}
