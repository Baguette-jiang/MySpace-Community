import { test, expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { day } from '../shared/dates.ts'
import type { State } from '../shared/model.ts'
import { androidBrowser } from './android-browser.ts'

const dir = '.local/screens/'
mkdirSync(dir, { recursive: true })
const base = 'https://api.example.com/v1'
const model = 'DeepSeek-Demo'
const key = 'test-secret-only'
const message = '明天下午三点讨论论文，记个想法，整理每月的旅行照片'
const idea = {
  kind: 'inbox',
  title: '整理每月的旅行照片',
  body: '每月挑选一组旅行照片。',
  date: '',
  time: '',
  endDate: '',
  endTime: '',
}
const meeting = { ...idea, kind: 'event', title: '讨论论文', date: day(1), time: '15:00', body: '' }
const response = {
  reply: '整理成了一条日程和一个想法，请核对时间。',
  drafts: [meeting, idea],
  tokens: 186,
}

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const input = (p: Page) => p.getByLabel('发给 AI 的消息')
const read = async (p: Page): Promise<State> => (await p.request.get('/api/main/state')).json()
async function shot(p: Page, name: string) {
  await p.screenshot({ path: dir + name + '.png', animations: 'disabled' })
  const over = await p.evaluate(() =>
    Math.max(
      ...[
        document.documentElement,
        ...document.querySelectorAll('dialog,.ai-scroll,.ai-config,.ai-compose,.ai-card,.ai-fields'),
      ].map((el) => el.scrollWidth - el.clientWidth),
    ),
  )
  expect(over).toBeLessThanOrEqual(1)
}
async function setup(p: Page, store = false) {
  await btn(p, 'AI 助手').click()
  await p.getByLabel(/接口地址 · Base URL/).fill(base)
  await p.getByLabel('模型 ID').fill(model)
  await p.getByLabel('密钥 · API Key').fill(key)
  if (store) await p.getByLabel('在此设备记住配置').check()
  await btn(p, '进入对话').click()
  await expect(input(p)).toBeVisible()
}
test('首页 AI 对话在确认前零写入，多轮修改、筛选、撤销与配置隔离', async ({ page: p }) => {
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  const calls: unknown[] = []
  await p.route('**/api/main/assistant', async (route) => {
    calls.push(route.request().postDataJSON())
    await route.fulfill({
      json:
        calls.length === 1
          ? response
          : {
              ...response,
              reply: '已将草稿时间改到四点。',
              drafts: [{ ...meeting, time: '16:00' }, idea],
            },
    })
  })
  await p.goto('/')
  const before = await read(p)
  await expect(btn(p, 'AI 助手')).toBeVisible()
  await shot(p, 'assistant-home')
  await btn(p, 'AI 助手').click()
  await shot(p, 'assistant-settings')
  await p.getByLabel(/Base URL/).fill('http://127.0.0.1')
  await btn(p, '进入对话').click()
  await expect(p.getByRole('alert')).toContainText('HTTPS')
  await p.keyboard.press('Escape')
  await setup(p)
  expect(calls).toHaveLength(0)
  await shot(p, 'assistant-welcome')
  await p.getByText('明天下午三点到四点，讨论下月计划', { exact: true }).click()
  await expect(input(p)).toHaveValue(/讨论下月计划/)
  await input(p).fill(message)
  await p.locator('.ai-preview summary').click()
  await expect(p.locator('.ai-preview')).toContainText(message)
  await expect(p.locator('.ai-preview')).not.toContainText(key)
  await p.locator('.ai-preview summary').click()
  await input(p).press('Control+Enter')
  await expect(btn(p, '确认保存 2 条')).toBeVisible()
  await expect(p.getByText('上轮 186 tokens')).toBeVisible()
  await shot(p, 'assistant')
  expect((await read(p)).rev).toBe(before.rev)
  expect(calls[0]).toMatchObject({ input: message, profile: { model, base, key }, history: [] })
  expect(Object.keys(calls[0] as object).sort()).toEqual([
    'clock',
    'history',
    'input',
    'profile',
    'today',
  ])
  await input(p).fill('改到下午四点')
  await btn(p, '联网发送').click()
  await expect(p.locator('.ai-when')).toContainText('16:00')
  expect(calls[1]).toMatchObject({ history: [{ input: message, answer: { reply: response.reply } }] })
  await btn(p, '移除草稿 ' + idea.title).click()
  await btn(p, '修改').click()
  const d = p.getByRole('dialog')
  await d.getByLabel('标题').fill('讨论论文的研究范围')
  await d.getByLabel('结束时间（可选）').fill('15:00')
  await expect(btn(p, '确认保存 1 条')).toBeDisabled()
  await d.getByLabel('结束时间（可选）').fill('17:00')
  await btn(p, '确认保存 1 条').click()
  await expect(d).toHaveCount(0)
  const added = (await read(p)).items.filter((row) => !before.items.some((x) => x.id === row.id))
  expect(added).toMatchObject([
    { title: '讨论论文的研究范围', kind: 'event', time: '16:00', endTime: '17:00', date: day(1) },
  ])
  await btn(p, '撤销').click()
  await expect(p.getByText('已撤销', { exact: true })).toBeVisible()
  expect((await read(p)).items.find((i) => i.id === added[0].id)?.deleted).toBeTruthy()
  await btn(p, 'AI 助手').click()
  await expect(input(p)).toHaveValue('')
  await expect(p.locator('.ai-turn')).toHaveCount(0)
  await p.keyboard.press('Escape')
  const storage = await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  expect(storage).not.toContain(key)
  expect(storage).not.toContain(message)
  await p.reload()
  await btn(p, 'AI 助手').click()
  await expect(p.getByLabel('密钥 · API Key')).toHaveValue('')
  await p.keyboard.press('Escape')
  await p.evaluate(() => sessionStorage.setItem('space', 'demo'))
  await p.reload()
  await expect(p.locator('.home')).toBeVisible()
  await expect(btn(p, 'AI 助手')).toHaveCount(0)
  await p.goto('/#settings')
  await expect(btn(p, 'AI 设置')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('AI 请求失败后保留原文，可离线保存，接口只允许正式空间同源请求', async ({ page: p }) => {
  await p.goto('/')
  const origin = new URL(p.url()).origin
  const post = (path: string, from: string, flag = '1') =>
    p.request.post('/api/' + path, {
      data: {},
      headers: { origin: from, 'x-myspace': flag },
    })
  expect((await post('demo/assistant', origin)).status()).toBe(403)
  expect((await post('main/assistant', 'https://other.example')).status()).toBe(403)
  expect((await post('main/assistant/protect', origin, '')).status()).toBe(403)
  expect((await post('main/assistant', origin)).status()).toBe(400)
  const before = await read(p)
  await p.route('**/api/main/assistant', (route) =>
    route.fulfill({
      status: 400,
      json: { error: '请求过于频繁或额度已用完，请稍后再试或查看接口额度。' },
    }),
  )
  await setup(p)
  const value = '保存断网时的想法'
  await input(p).fill(value)
  await btn(p, '联网发送').click()
  await expect(p.getByRole('alert')).toContainText('额度')
  await expect(input(p)).toHaveValue(value)
  expect((await read(p)).rev).toBe(before.rev)
  await btn(p, '原文收件').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  expect((await read(p)).items.some((i) => i.kind === 'inbox' && i.title === value)).toBeTruthy()
})

test('本机加密配置可以重载、切换模型与清除，修改地址需重新输入密钥', async ({ page: p }) => {
  test.skip(process.platform !== 'win32', '仅 Windows 使用 DPAPI')
  await p.goto('/')
  await setup(p, true)
  const stored = await p.evaluate(() => localStorage.getItem('main-assistant-v1'))
  expect(stored).not.toContain(key)
  expect(JSON.parse(stored!).sealed.length).toBeGreaterThan(32)
  await p.reload()
  await btn(p, 'AI 助手').click()
  await expect(input(p)).toBeVisible()
  await btn(p, 'AI 设置').click()
  await p.getByLabel(/Base URL/).fill('https://other.example')
  await btn(p, '进入对话').click()
  await expect(p.getByRole('alert')).toContainText('重新填写')
  await p.getByLabel(/Base URL/).fill(base)
  await p.getByLabel('模型 ID').fill('another-model')
  await btn(p, '进入对话').click()
  await expect(p.locator('.ai-bar')).toContainText('another-model')
  await p.keyboard.press('Escape')
  await p.goto('/#settings')
  await p.setViewportSize({ width: 320, height: 750 })
  await expect(btn(p, 'AI 设置')).toBeVisible()
  await shot(p, 'assistant-settings-narrow')
  await btn(p, 'AI 设置').click()
  await p.getByLabel('在此设备记住配置').uncheck()
  await btn(p, '进入对话').click()
  await btn(p, '新对话').waitFor()
  await p.getByRole('dialog').getByRole('button', { name: 'AI 设置' }).click()
  await expect(p.getByLabel('在此设备记住配置')).not.toBeChecked()
  p.once('dialog', (d) => d.accept())
  await btn(p, '清除配置').click()
  await expect(p.getByRole('dialog')).toHaveCount(0)
  expect(await p.evaluate(() => localStorage.getItem('main-assistant-v1'))).toBeNull()
})
test('安卓安装包的助手通过独立原生桥工作，深色窄屏可核对和保存，不依赖电脑', async ({ browser }) => {
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors: string[] = []
  m.on('pageerror', (e) => errors.push(e.message))
  const url = await androidBrowser(m, errors)
  const calls: { endpoint: string; sealed: boolean; body: string }[] = []
  await m.exposeFunction('recordRequest', (data: (typeof calls)[number]) => calls.push(data))
  await m.addInitScript(
    ({ reply, key, base }) => {
      const results = new Map<string, string>()
      const sealedKey = 'X'.repeat(90)
      const complete = (id: string, s: string) => {
        results.set(id, s)
        setTimeout(() => window.finishExchange!(id), 5)
      }
      window.MySpaceNative = {
        read: () => localStorage.getItem('test-phone') || '',
        write: (value) => {
          localStorage.setItem('test-phone', value)
          return true
        },
        send: () => {
          throw Error('Unexpected sync')
        },
        reminderStatus: () =>
          JSON.stringify({
            enabled: true,
            exact: true,
            permission: false,
            error: false,
            both: true,
            channel: true,
            sound: true,
            banner: true,
          }),
        saveText: () => {},
        take: (id) => {
          const s = results.get(id)
          results.delete(id)
          return s || ''
        },
        protectAI: (id, endpoint, raw) => {
          complete(id, endpoint === base + '/chat/completions' && raw === key ? sealedKey : '!key')
        },
        chatAI: (id, endpoint, value, sealed, body) => {
          if (!sealed || value !== sealedKey) return complete(id, '!key')
          const spy = (window as unknown as { recordRequest: (v: unknown) => Promise<number> })
            .recordRequest
          void spy({ endpoint, sealed, body }).then((n) => {
            if (n === 1) return complete(id, '!429')
            const data =
              n === 2
                ? reply
                : {
                    reply: '请补充日期。',
                    drafts: [{ kind: 'event', title: '和朋友打球', time: '10:00' }],
                  }
            complete(
              id,
              JSON.stringify({
                choices: [{ message: { content: JSON.stringify(data) } }],
                usage: { total_tokens: 186 },
              }),
            )
          })
        },
      }
    },
    { reply: response, key, base },
  )
  const rows = async () =>
    m.evaluate(() => (JSON.parse(localStorage.getItem('test-phone')!) as State).items)
  try {
    await m.goto(url)
    await btn(m, '简洁').click()
    await expect(m.locator('.light-grid')).toBeVisible()
    await shot(m, 'assistant-phone-home')
    await btn(m, 'AI 助手').click()
    await shot(m, 'assistant-phone-config')
    await btn(m, '关闭').click()
    await setup(m, true)
    expect(calls).toHaveLength(0)
    await m.reload()
    await btn(m, '切换深色').click()
    await expect(m.locator('html')).toHaveAttribute('data-theme', 'dark')
    await btn(m, 'AI 助手').click()
    await input(m).fill(message)
    await btn(m, '联网发送').click()
    await expect(m.getByRole('alert')).toContainText('额度')
    await expect(input(m)).toHaveValue(message)
    await btn(m, '联网发送').click()
    await expect(btn(m, '确认保存 2 条')).toBeVisible()
    await shot(m, 'assistant-phone')
    expect(await rows()).toHaveLength(0)
    await m.getByLabel('附上最近 1 轮').uncheck()
    await input(m).fill('上午十点和朋友打球')
    await btn(m, '联网发送').click()
    await expect(m.getByText('请补充日程日期，或改为想法。')).toBeVisible()
    expect(calls).toHaveLength(3)
    expect(calls[2].endpoint).toBe(base + '/chat/completions')
    expect(calls[2].body).not.toContain(message)
    expect(calls[2].body).not.toContain(key)
    expect(JSON.parse(calls[2].body).messages).toHaveLength(2)
    await expect(btn(m, '确认保存 1 条')).toBeDisabled()
    await m.setViewportSize({ width: 320, height: 700 })
    await m.getByLabel('日程日期').fill(day(2))
    const reminder = m.getByRole('switch', { name: '手机提醒' })
    await expect(reminder).not.toBeChecked()
    await reminder.click()
    await m.getByLabel('提醒时间').selectOption('30')
    await m.locator('.event-reminder').scrollIntoViewIfNeeded()
    await expect(m.locator('.alert-time')).toContainText('09:30')
    await shot(m, 'assistant-narrow')
    await btn(m, '确认保存 1 条').click()
    await expect(m.getByRole('dialog')).toHaveCount(0)
    expect((await rows())[0].fields.androidReminder).toBe('both:30')
    expect(await rows()).toMatchObject([
      { title: '和朋友打球', kind: 'event', date: day(2), time: '10:00' },
    ])
    expect(await m.evaluate(() => JSON.stringify(localStorage))).not.toContain(key)
    expect(errors).toEqual([])
  } finally {
    await m.close()
  }
})

test('纯文字回复可以转成笔记，停止发送和关闭弹窗均不自动写入', async ({ page: p }) => {
  await p.goto('/')
  const before = await read(p)
  let received!: () => void, resume!: () => void
  const alive = new Promise<void>((resolve) => {
    received = resolve
  })
  const release = new Promise<void>((resolve) => {
    resume = resolve
  })
  let count = 0
  await p.route('**/api/main/assistant', async (route) => {
    if (++count === 1) {
      received()
      await release
    }
    await route.fulfill({ json: { reply: '从本月照片中挑三张。', drafts: [] } })
  })
  await setup(p)
  await input(p).fill('旅行回顾怎么写')
  await btn(p, '联网发送').click()
  await alive
  await btn(p, '停止等待').click()
  resume()
  await expect(p.getByRole('alert')).toContainText('停止')
  await expect(input(p)).toHaveValue('旅行回顾怎么写')
  await btn(p, '联网发送').click()
  await btn(p, '将回复整理为笔记草稿').click()
  await expect(p.getByRole('region', { name: '笔记草稿' })).toContainText('从本月照片中挑三张')
  p.once('dialog', (d) => d.accept())
  await p.keyboard.press('Escape')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  expect((await read(p)).rev).toBe(before.rev)
})
