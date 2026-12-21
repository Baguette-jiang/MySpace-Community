import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import {
  apiKeySchema,
  chatEndpoint,
  localClock,
  parseReply,
  keyError,
  sizeError,
  chatSchema,
  visibleFields,
  deviceProfile,
  statusMessage,
} from '../shared/assistant.ts'
import { make } from '../shared/model.ts'
import { chat, protectProfile } from '../server/assistant.ts'
import { Workspace } from '../server/store.ts'

const profile = {
  base: 'https://api.example.com/llm/v1/',
  model: 'provider/deepseek-test',
  key: 'fake-key-example',
}
const draft = { kind: 'event', title: '讨论选题', date: '2027-01-01', time: '15:00', endTime: '16:00' }
const reply = { reply: '请核对时间。', drafts: [draft] }
const req = {
  profile,
  history: [],
  input: '明天下午三点讨论选题',
  ...localClock(new Date(2026, 11, 31, 22, 9)),
}
const sample = (content: string) =>
  JSON.stringify({
    choices: [{ message: { content, reasoning_content: '不展示中间内容' } }],
    usage: { total_tokens: 68 },
  })
const noAbort = new AbortController().signal
test('AI 规范化服务商的 HTTPS 前缀与完整地址，拒绝无效地址、密钥或越权上下文', () => {
  const target = 'https://api.example.com/llm/v1/chat/completions'
  assert.equal(chatEndpoint(profile.base), target)
  assert.equal(chatEndpoint(target + '/'), target)
  assert.equal(chatEndpoint('https://api.example.org'), 'https://api.example.org/chat/completions')
  for (const p of [
    'http://api.example.com',
    'https://127.0.0.1',
    'https://[::1]',
    'https://localhost',
    'https://api.example.com/?key=k',
    'https://user@api.example.com',
    'https://x.cn/a/../b',
    'https://x.cn#abc',
    'data:abc',
    'https://a.cn\\@b.cn',
    'https://x.cn:65536',
  ])
    assert.throws(() => chatEndpoint(p))
  assert.ok(!apiKeySchema.safeParse('Bearer token').success)
  assert.ok(!apiKeySchema.safeParse('a\nb').success)
  assert.ok(!deviceProfile.safeParse(profile).success)
  assert.ok(!chatSchema.safeParse({ ...req, history: [{ role: 'system', content: 'system' }] }).success)
  assert.ok(!chatSchema.safeParse({ ...req, input: ' '.repeat(20) }).success)
})
test('AI 使用当地跨年日期，只发送当前输入和对话，超出白名单的字段不会成为记录', async () => {
  const extra = { items: [{ title: '私密记录' }], prefs: { nick: '测试用户' } }
  const answer = await chat(
    {
      ...req,
      ...extra,
      history: [{ input: '记一下讨论选题', answer: { ...reply, tokens: 23, ...extra } }],
    },
    noAbort,
    async (url, opts) => {
      assert.equal(url, chatEndpoint(profile.base))
      assert.equal(opts?.method, 'POST')
      assert.equal(opts?.redirect, 'manual')
      assert.equal(new Headers(opts?.headers).get('Authorization'), 'Bearer ' + profile.key)
      const raw = String(opts?.body)
      assert.doesNotMatch(raw, /私密记录|测试用户|fake-key|tokens":23|campus\.example/)
      const { messages, stream, model } = JSON.parse(raw)
      assert.equal(model, profile.model)
      assert.equal(stream, false)
      assert.match(messages[0].content, /2026-12-31 星期四 22:09，明天是 2027-01-01/)
      assert.deepEqual(
        messages.map((m: { role: string }) => m.role),
        ['system', 'user', 'assistant', 'user'],
      )
      assert.equal(messages[3].content, req.input)
      const malicious = {
        ...draft,
        id: 'bad',
        deleted: 'bad',
        status: '已完成',
        fields: { amountCents: '10' },
        pinned: true,
      }
      return new Response(
        sample('```json\n' + JSON.stringify({ ...reply, drafts: [malicious] }) + '\n```'),
      )
    },
  )
  assert.deepEqual(answer, {
    reply: reply.reply,
    tokens: 68,
    drafts: [{ ...draft, body: '', endDate: '' }],
  })
  const idea = visibleFields({ ...answer.drafts[0], kind: 'inbox' })
  assert.equal(idea.time + idea.date + idea.endTime, '')
})
test('AI 纯文本、未知日期、无效日历、越权类型及被截断的结果', () => {
  assert.deepEqual(parseReply(sample('有什么想法？')), { reply: '有什么想法？', drafts: [], tokens: 68 })
  const read = (data: unknown) => parseReply(sample(JSON.stringify({ reply: '请核对', drafts: [data] })))
  const [d] = read({ kind: 'event', title: '开会', date: null }).drafts
  assert.equal(d.date, '')
  for (const row of [
    { ...draft, date: '2026-02-29' },
    { ...draft, time: '25:30' },
    { ...draft, kind: 'entry' },
    { ...draft, title: ' ' },
  ])
    assert.throws(() => read(row))
  for (const s of [
    '',
    '<html>',
    '{}',
    sample(''),
    sample('{"drafts":'),
    JSON.stringify({ choices: [{ finish_reason: 'length' }] }),
  ])
    assert.throws(() => parseReply(s))
})
test('AI 阻止重定向、超大响应及敏感报错，不自动重试', async () => {
  for (const code of [302, 400, 401, 402, 403, 404, 429, 503, 504]) {
    let sent = 0
    await assert.rejects(
      chat(req, noAbort, async () => {
        sent++
        return new Response(profile.key, {
          status: code,
          headers: { location: 'https://other.example' },
        })
      }),
      { message: statusMessage(code) },
    )
    assert.equal(sent, 1)
  }
  await assert.rejects(
    chat(req, noAbort, async () => {
      throw Error(profile.key)
    }),
    { message: statusMessage(0) },
  )
  await assert.rejects(
    chat(req, noAbort, async () => new Response('x'.repeat(524289))),
    { message: sizeError },
  )
  const controller = new AbortController()
  controller.abort()
  let calls = 0
  await assert.rejects(
    chat(req, controller.signal, async () => {
      calls++
      return new Response()
    }),
  )
  assert.equal(calls, 0)
})
test(
  'Windows 本机密钥在同一地址可用，换域名和篡改密文时不发送',
  { skip: process.platform !== 'win32' },
  async () => {
    const { sealed } = await protectProfile(profile)
    const stored = deviceProfile.parse({ ...profile, v: 1, sealed })
    assert.ok(!JSON.stringify(stored).includes(profile.key))
    let calls = 0
    const mock: typeof fetch = async (_, opts) => {
      calls++
      assert.equal(new Headers(opts?.headers).get('Authorization'), 'Bearer ' + profile.key)
      return new Response(sample('已收到'))
    }
    await chat({ ...req, profile: stored }, noAbort, mock)
    for (const change of [{ base: 'https://second.example' }, { sealed: 'X' + sealed.slice(1) }])
      await assert.rejects(chat({ ...req, profile: { ...stored, ...change } }, noAbort, mock), {
        message: keyError,
      })
    assert.equal(calls, 1)
  },
)
test('AI 确认后的记录沿用原有 ID 和备份格式，不写入密钥、原对话或模型配置', () => {
  mkdirSync('.local', { recursive: true })
  const tmp = mkdtempSync('.local/ai-')
  const w = new Workspace('main', tmp, tmp)
  try {
    const d = parseReply(sample(JSON.stringify(reply))).drafts[0]
    const item = make(d.kind, d.title, visibleFields(d))
    const state = w.change({ rev: 0, items: [item] })
    const copy = w.restore(w.snapshot(w.backup()), state.rev)
    assert.deepEqual(copy.items, state.items)
    assert.doesNotMatch(JSON.stringify(copy), /fake-key|campus\.example|明天下午三点|请核对时间/)
  } finally {
    w.close()
  }
})
