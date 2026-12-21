import { z } from 'zod'
import { recordSchema, type Item } from './model.ts'

export const version = 'myspace-community-sync/1' as const
export const limit = 16 * 1024 * 1024
export function lanIPv4(ip: string) {
  const octets = ip.split('.')
  if (octets.length !== 4 || !octets.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255))
    return false
  const [a, b] = octets.map(Number)
  // RFC 1918 private networks and RFC 6598 shared space used on some campus networks.
  return (
    a === 10 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 100 && b >= 64 && b <= 127)
  )
}
export function sameLan(host: string, peer: string, mask: string) {
  if (!lanIPv4(host) || !lanIPv4(peer) || host === peer) return false
  const a = host.split('.').map(Number),
    b = peer.split('.').map(Number),
    m = mask.split('.').map(Number)
  if (m.length !== 4 || m[0] !== 255 || m.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false
  return m.every((octet, i) => (a[i] & octet) === (b[i] & octet))
}
const hex = z.string().regex(/^[0-9a-f]{64}$/)
export const ticketSchema = z
  .object({
    v: z.literal(version),
    host: z.string().refine(lanIPv4),
    port: z.number().int().min(1024).max(65535),
    pin: hex,
    token: hex,
    workspace: z.string().uuid(),
    expires: z.number().int().positive(),
  })
  .strict()
export type Ticket = z.infer<typeof ticketSchema>
export const records = z
  .array(recordSchema)
  .max(30000)
  .refine((rows) => new Set(rows.map((i) => i.id)).size === rows.length, '记录 ID 重复')
export const baseSchema = z.record(z.string().uuid(), hex)
export const syncPacket = z
  .object({
    v: z.literal(version),
    space: z.literal('main'),
    workspace: z.string().uuid(),
    client: hex,
    items: records,
    base: baseSchema,
  })
  .strict()
export type Packet = z.infer<typeof syncPacket>
export type Base = z.infer<typeof baseSchema>
export const resultSchema = z
  .object({
    v: z.literal(version),
    workspace: z.string().uuid(),
    items: records,
    base: baseSchema,
  })
  .strict()
export type Decision = 'desktop' | 'phone'
export type Decisions = Record<string, Decision>
export type Clash = { id: string; desktop: Item | null; phone: Item | null; reason: string }
export type Summary = {
  toPC: number
  toPhone: number
  trashPC: number
  trashPhone: number
  conflicts: Clash[]
  pcCount: number
  phoneCount: number
}
export type Interface = { name: string; address: string }
export type Status = {
  stage: 'idle' | 'waiting' | 'review' | 'delivering' | 'complete' | 'expired' | 'cancelled' | 'error'
  id?: string
  expires?: number
  address?: string
  code?: string
  summary?: Summary
  message?: string
}
export type Start = Status & { qr: string }
export function validBody(value: unknown, max = limit) {
  const json = JSON.stringify(value)
  if (new TextEncoder().encode(json).byteLength > max)
    throw Error('同步内容超过大小限制，请先在电脑上拆分超长记录')
  return json
}
