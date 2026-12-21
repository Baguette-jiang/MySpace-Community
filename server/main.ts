import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import {
  existsSync,
  createReadStream,
  statSync,
  mkdirSync,
  unlinkSync,
  createWriteStream,
} from 'node:fs'
import { resolve, extname, join, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ZodError } from 'zod'
import { ClientError, Workspace } from './store.ts'
import { SyncHost } from './sync-host.ts'
import { type Space } from '../shared/model.ts'
import { AssistantError } from '../shared/assistant.ts'
import { chat, protectProfile } from './assistant.ts'

const host = '127.0.0.1'
const port = Number(process.env.MYSPACE_COMMUNITY_PORT || 4329)
const origin = 'http://' + host + ':' + port
const root = resolve('dist')
const spaces = new Map<Space, Workspace>()
const sync = new SyncHost()
const allow = new Set([
  origin,
  'http://localhost:' + port,
  ...(process.env.MYSPACE_DEV === '1' ? ['http://127.0.0.1:5184'] : []),
])
function workspace(key: Space) {
  if (!spaces.has(key)) spaces.set(key, new Workspace(key))
  return spaces.get(key)!
}
const types: Record<string, string> = {
  '.html': 'text/html;charset=utf-8',
  '.js': 'text/javascript;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
}
async function body(req: IncomingMessage, limit = 48 * 1024 * 1024) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new ClientError('仅支持 JSON')
  const chunks: Buffer[] = []
  let size = 0
  for await (const b of req) {
    size += b.length
    if (size > limit) throw new ClientError('内容过大，请分批保存', 413)
    chunks.push(b)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new ClientError('JSON 格式错误')
  }
}
function sendFile(res: ServerResponse, path: string, name = '') {
  if (!existsSync(path) || !statSync(path).isFile()) throw new ClientError('未找到文件', 404)
  res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream')
  if (name) res.setHeader('Content-Disposition', 'attachment; filename="' + name + '"')
  createReadStream(path)
    .on('error', () => res.destroy())
    .pipe(res)
}
async function router(req: IncomingMessage, res: ServerResponse) {
  const json = (v: unknown, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json;charset=utf-8' })
    res.end(JSON.stringify(v))
  }
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'",
  )
  try {
    if (
      ![host + ':' + port, 'localhost:' + port].includes(req.headers.host || '') ||
      (req.headers.origin && !allow.has(req.headers.origin)) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    )
      throw new ClientError('仅限本机同源请求', 403)
    const url = new URL(req.url || '/', origin)
    const path = url.pathname
    if (!path.startsWith('/api/')) {
      const dst = resolve(root, '.' + (path === '/' ? '/index.html' : path))
      if (!dst.startsWith(root + sep) || req.method !== 'GET') throw new ClientError('无效路径', 404)
      return sendFile(res, dst)
    }
    if (path === '/api/health') return json({ app: 'myspace-community', ok: true })
    const [, , space, op, arg] = path.split('/')
    if (space !== 'main' && space !== 'demo') throw new ClientError('无效空间', 404)
    if (op === 'assistant') {
      if (
        space !== 'main' ||
        req.method !== 'POST' ||
        req.headers['x-myspace'] !== '1' ||
        !allow.has(req.headers.origin || '')
      )
        throw new ClientError('仅允许正式空间的本机请求', 403)
      const data = await body(req, 512 * 1024)
      try {
        if (path === '/api/main/assistant/protect') return json(await protectProfile(data))
        if (path !== '/api/main/assistant' || process.env.NODE_ENV === 'test')
          throw new AssistantError('当前环境不发送模型请求。')
        const disconnect = new AbortController()
        res.on('close', () => disconnect.abort())
        return json(await chat(data, disconnect.signal))
      } catch (e) {
        if (!res.destroyed)
          json({ error: e instanceof AssistantError ? e.message : '模型请求失败，请重新配置。' }, 400)
        return
      }
    }
    const ws = workspace(space)
    if (req.method === 'GET') {
      if (space === 'main' && op === 'sync') return json(sync.status())
      if (op === 'state') return json(ws.state())
      if (op === 'history') return json(ws.history(arg, url.searchParams.get('revision')))
      if (op === 'info') return json(ws.info())
      if (op === 'backup') return sendFile(res, ws.snapshot(arg), arg)
      if (op === 'file') {
        const file = ws.fileById(arg)
        if (!file) throw new ClientError('附件不存在', 404)
        if (url.searchParams.has('preview') && /^image\/(jpeg|png|gif|webp)$/.test(String(file.type)))
          res.setHeader('Content-Type', String(file.type))
        else {
          res.setHeader('Content-Type', 'application/octet-stream')
          res.setHeader(
            'Content-Disposition',
            "attachment; filename*=UTF-8''" + encodeURIComponent(String(file.name)),
          )
        }
        return res.end(file.bytes as Uint8Array)
      }
    }
    if (req.method === 'POST') {
      if (req.headers['x-myspace'] !== '1') throw new ClientError('缺少请求标识', 403)
      if (space === 'main' && op === 'sync') return json(await sync.command(ws, await body(req)))
      if (op === 'change') return json(ws.change(await body(req)))
      if (op === 'inspect') return json(ws.health())
      if (op === 'clean') return json(ws.clean(await body(req)))
      if (op === 'backup') {
        ws.backup()
        return json(ws.info())
      }
      if (op === 'restore') {
        const { name, rev } = await body(req)
        return json(ws.restore(ws.snapshot(name), rev))
      }
      if (op === 'upload') {
        const size = Number(req.headers['content-length'])
        if (!size || size > 1024 ** 3 || req.headers['content-type'] !== 'application/octet-stream')
          throw new ClientError('请选择 1 GB 以内的完整备份')
        mkdirSync(ws.dir, { recursive: true })
        const tmp = join(ws.dir, crypto.randomUUID() + '.part')
        try {
          await pipeline(req, createWriteStream(tmp, { flags: 'wx' }))
          return json(ws.restore(tmp, Number(url.searchParams.get('rev'))))
        } finally {
          if (existsSync(tmp)) unlinkSync(tmp)
        }
      }
    }
    throw new ClientError('接口不存在', 404)
  } catch (e) {
    if (e instanceof ClientError) return json({ error: e.message }, e.status)
    if (e instanceof ZodError) return json({ error: '数据无效 · ' + e.issues[0].message }, 400)
    console.error(e instanceof Error ? e.message : '服务器错误')
    return json({ error: '本地存储操作失败，请检查磁盘空间、权限及控制台' }, 500)
  }
}
const server = createServer(router)
server.on('error', (e) => {
  console.error('无法启动本地服务', e.message)
  process.exit(1)
})
server.listen(port, host, () => {
  workspace('main')
  console.log('自留地已启动 ' + origin)
})
const daily = setInterval(() => {
  for (const w of spaces.values())
    try {
      w.daily()
    } catch (e) {
      console.error('自动备份失败', e)
    }
}, 60000)
function close() {
  sync.cancel()
  clearInterval(daily)
  server.close(() => {
    spaces.forEach((w) => w.close())
    process.exit(0)
  })
}
// The Windows launcher owns the service through a dedicated stdin pipe.
if (process.env.MYSPACE_COMMUNITY_PARENT === '1') {
  process.stdin.once('end', close)
  process.stdin.resume()
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
