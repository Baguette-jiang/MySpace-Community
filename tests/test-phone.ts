import { createRequire } from 'node:module'
import { request } from 'node:https'
import { connect, checkServerIdentity } from 'node:tls'
import { X509Certificate } from 'node:crypto'
import jsQR from 'jsqr'
import { ticketSchema, type Ticket } from '../shared/sync.ts'

export function ticketFrom(url: string) {
  const { PNG } = createRequire(import.meta.url)('pngjs')
  const image = PNG.sync.read(Buffer.from(url.split(',')[1], 'base64'))
  const data = jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data
  if (!data) throw Error('QR decode failed')
  return ticketSchema.parse(JSON.parse(data))
}
const loopback = '127.0.0.1'
export async function post(t: Ticket, client: string, action: string, body = '{}') {
  if (t.host !== '192.168.100.100') throw Error('Only the simulated network is allowed')
  // Discover the public leaf on loopback without sending HTTP data. All requests below use a pinned trust anchor and IP SAN.
  const ca = await new Promise<string>((resolve, reject) => {
    const socket = connect({ host: loopback, port: t.port, rejectUnauthorized: false }, () => {
      const leaf = new X509Certificate(socket.getPeerCertificate().raw)
      socket.end()
      if (leaf.fingerprint256.replaceAll(':', '').toLowerCase() !== t.pin)
        return reject(Error('Pin mismatch'))
      resolve(leaf.toString())
    })
    socket.setTimeout(4000, () => socket.destroy(Error('test timeout')))
    socket.on('error', reject)
  })
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      {
        host: loopback,
        port: t.port,
        ca,
        agent: false,
        checkServerIdentity: (_, cert) => checkServerIdentity(t.host, cert),
        method: 'POST',
        path: '/' + action,
        headers: {
          host: t.host + ':' + t.port,
          authorization: 'Bearer ' + t.token,
          'x-myspace-client': client,
          'content-length': Buffer.byteLength(body),
          'content-type': 'application/json',
        },
      },
      (res) => {
        let value = ''
        res.setEncoding('utf8')
        res.on('data', (s) => (value += s))
        res.on('end', () => resolve({ status: res.statusCode!, body: value }))
      },
    )
    req.on('error', reject)
    req.setTimeout(5000, () => req.destroy(Error('test timeout')))
    req.end(body)
  })
}
