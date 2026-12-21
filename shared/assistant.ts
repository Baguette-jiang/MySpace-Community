import { z } from 'zod'
import { day, weekday } from './dates.ts'
import { localDate, recordSchema } from './model.ts'

export class AssistantError extends Error {}

export const addressHint = '请填写服务商的 HTTPS 接口地址，不能含账号、密钥、查询参数或片段。'
export function chatEndpoint(base: string) {
  // Keep the provider prefix (including /v1 if supplied) and use the same URL on both platforms.
  if (!/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?(?:\/[a-z0-9._~/-]*)?$/i.test(base))
    throw new AssistantError(addressHint)
  let url: URL
  try {
    url = new URL(base)
  } catch {
    throw new AssistantError(addressHint)
  }
  if (
    !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z][a-z0-9-]*$/.test(url.hostname) ||
    /\.(localhost|local)$/.test(url.hostname) ||
    url.port === '0' ||
    /\/\.{1,2}(?:\/|$)/.test(base) ||
    /\/\/[^/]/.test(url.pathname)
  )
    throw new AssistantError(addressHint)
  const path = url.pathname.replace(/\/+$/, '')
  return url.origin + path + (path.endsWith('/chat/completions') ? '' : '/chat/completions')
}

export const providerSchema = z.object({
  base: z
    .string()
    .trim()
    .max(512)
    .refine((s) => {
      try {
        chatEndpoint(s)
        return true
      } catch {
        return false
      }
    }, addressHint),
  model: z
    .string()
    .trim()
    .regex(/^[^\s]{1,160}$/, '请按服务商说明填写模型 ID，不能含空格。'),
})
export const apiKeySchema = z
  .string()
  .trim()
  .regex(/^[!-~]{1,2048}$/, '请只填写 API Key，不用加 Bearer。')
export const sealedSchema = z.string().regex(/^[A-Za-z0-9+/]{32,8192}={0,2}$/)
export const deviceProfile = providerSchema.extend({ v: z.literal(1), sealed: sealedSchema })
export const sessionProfile = providerSchema.extend({ key: apiKeySchema })
export const profileSchema = z.union([deviceProfile.strict(), sessionProfile.strict()])
export type Profile = z.infer<typeof profileSchema>

const draftSchema = z.object({
  kind: z.enum(['inbox', 'task', 'event', 'note']),
  title: recordSchema.shape.title,
  body: z
    .string()
    .max(4000)
    .nullish()
    .transform((s) => s ?? ''),
  date: recordSchema.shape.date.nullish().transform((s) => s ?? ''),
  time: recordSchema.shape.time.nullish().transform((s) => s ?? ''),
  endDate: recordSchema.shape.endDate.nullish().transform((s) => s ?? ''),
  endTime: recordSchema.shape.endTime.nullish().transform((s) => s ?? ''),
})
export type Draft = z.infer<typeof draftSchema>
export function visibleFields(d: Draft): Draft {
  const scheduled = d.kind === 'event' || d.kind === 'task'
  return {
    kind: d.kind,
    title: d.title.trim(),
    body: d.body,
    date: scheduled ? d.date : '',
    time: scheduled ? d.time : '',
    endDate: d.kind === 'event' ? d.endDate : '',
    endTime: d.kind === 'event' ? d.endTime : '',
  }
}

const answerSchema = z.object({
  reply: z.string().trim().min(1).max(8000),
  drafts: z.array(draftSchema).max(5).default([]),
})
export const resultSchema = answerSchema.extend({ tokens: z.number().int().nonnegative().optional() })
export type Answer = z.infer<typeof resultSchema>

export const inputSchema = z.string().trim().min(1).max(2400)
export const chatSchema = z.object({
  profile: profileSchema,
  input: inputSchema,
  history: z.array(z.object({ input: inputSchema, answer: answerSchema })).max(3),
  today: z.iso.date(),
  clock: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
})
export type ChatRequest = z.infer<typeof chatSchema>
export function localClock(now = new Date()) {
  return { today: localDate(now), clock: now.toTimeString().slice(0, 5) }
}
export function payload({ profile, input, history, today, clock }: ChatRequest) {
  const system = [
    '你是自留地的中文助手。用户当地时间为 ' +
      today +
      ' ' +
      weekday(today) +
      ' ' +
      clock +
      '，明天是 ' +
      day(1, today) +
      '。每周从周一开始。',
    '只返回 JSON 对象，格式 {"reply":"简短回复","drafts":[{"kind":"event","title":"组会","body":"","date":"","time":"","endDate":"","endTime":""}]}。',
    '问答时 drafts 为空数组。想法用 inbox，笔记用 note，要完成的任务用 task，会议等日程用 event。根据用户的记录意图拆分，最多 5 条。修改上一轮时返回完整的新草稿。',
    '标题限 256 字，细节写入 body。日程的起止日期用 YYYY-MM-DD，时间用 HH:mm，任务只用 date 和 time 表示截止时间。未提到或不确定的日期与时间留空，必要时追问。禁止虚构。',
    '你只能对话和拟草稿，不能访问本地资料、修改已有记录、设置提醒或声称已经保存。',
  ].join('\n')
  return {
    model: profile.model,
    messages: [
      { role: 'system', content: system },
      ...history.flatMap(({ input, answer }) => [
        { role: 'user', content: input },
        { role: 'assistant', content: JSON.stringify(answerSchema.parse(answer)) },
      ]),
      { role: 'user', content: input },
    ],
    stream: false,
    max_tokens: 3072,
  }
}

export function statusMessage(status: number) {
  if (status === 401 || status === 403) return '认证失败，请核对 API Key 和模型权限。'
  if (status === 402) return '额度不足，请查看服务商平台的剩余额度。'
  if (status === 429) return '请求过于频繁或额度已用完，请稍后再试或查看接口额度。'
  if (status === 408 || status === 504) return '模型响应超时，请稍后重试。'
  if (status >= 300 && status < 400) return '接口要求跳转，已停止。请填写最终的 HTTPS 地址。'
  if (status >= 400 && status < 500) return '请求未被接受，请核对 Base URL、模型 ID 和接口格式。'
  if (status >= 500) return '模型服务暂时不可用，请稍后重试。'
  return '无法连接模型，请检查网络、模型接口地址和代理设置。'
}
export const keyError = '无法使用本机加密密钥。请重新填写 API Key 或取消勾选记住配置。'
export const sizeError = '模型返回内容过长，请拆成更短的问题。'
export const badReply = '没有收到有效的回复，请核对接口或换个说法。'
export function parseReply(raw: string): Answer {
  let response
  try {
    response = JSON.parse(raw)
  } catch {
    throw new AssistantError(badReply)
  }
  const choice = response?.choices?.[0]
  const content = choice?.message?.content
  if (choice?.finish_reason === 'length') throw new AssistantError(sizeError)
  if (typeof content !== 'string' || !content.trim()) throw new AssistantError(badReply)
  const text = content
    .trim()
    .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
    .trim()
  let parsed: unknown
  if (/^[{\[]/.test(text)) {
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new AssistantError(badReply)
    }
  } else {
    parsed = { reply: text }
  }
  const result = answerSchema.safeParse(parsed)
  if (!result.success) throw new AssistantError('草稿格式、日期或时间有误，请调整描述后再试。')
  const tokens = response?.usage?.total_tokens
  return {
    reply: result.data.reply,
    drafts: result.data.drafts.map(visibleFields),
    ...(Number.isSafeInteger(tokens) && tokens >= 0 ? { tokens } : {}),
  }
}
