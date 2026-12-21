import { test, expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { androidBrowser } from './android-browser.ts'
import { post, ticketFrom } from './test-phone.ts'
import type { Ticket } from '../shared/sync.ts'
import type { State } from '../shared/model.ts'
const shots = '.local/screens/'
mkdirSync(shots, { recursive: true })
test('安卓离线新建，拍照与相机扫码，两端确认及冲突选择', async ({ page: pc, browser }) => {
  test.setTimeout(60000)
  let t: Ticket | undefined
  const errors: string[] = []
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  for (const p of [m, pc]) {
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
  }
  const url = await androidBrowser(m, errors)
  await m.exposeFunction(
    'roundTrip',
    async (
      host: string,
      port: number,
      pin: string,
      token: string,
      client: string,
      op: string,
      body: string,
    ) => {
      if (!t || host !== t.host || port !== t.port || pin !== t.pin || token !== t.token) return '!'
      const res = await post(t, client, op, body)
      return res.status === 200 ? res.body : res.status === 202 ? '' : '!'
    },
  )
  await m.addInitScript(() => {
    const results = new Map<string, string>()
    window.MySpaceNative = {
      integrity: () => true,
      read: (prev) => localStorage.getItem(prev ? 'prev' : 'phone') || '',
      write: (payload, rev, checkpoint) => {
        const before = localStorage.getItem('phone') || ''
        if ((before ? JSON.parse(before).rev : 0) !== rev) return false
        if (checkpoint) localStorage.setItem('prev', before)
        localStorage.setItem('phone', payload)
        return true
      },
      send: (id, ...args) => {
        const invoke = (window as unknown as { roundTrip: (...args: unknown[]) => Promise<string> })
          .roundTrip
        void invoke(...args)
          .catch(() => '!')
          .then((data) => {
            results.set(id, data)
            window.finishExchange!(id)
          })
      },
      take: (id) => {
        const s = results.get(id)
        results.delete(id)
        return s || ''
      },
      saveText: () => {},
    }
  })
  const image = async (p: Page, name: string) => {
    await p.screenshot({ path: shots + name + '.png', animations: 'disabled' })
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    ).toBeLessThanOrEqual(1)
  }
  const save = async (p: Page, title: string) => {
    const d = p.getByRole('dialog')
    await d.getByRole('textbox', { name: '标题' }).fill(title)
    await d.getByRole('button', { name: '保存', exact: true }).click()
    await expect(d).toHaveCount(0)
  }
  const add = async (p: Page, title: string) => {
    await p.getByRole('button', { name: '快速新建' }).click()
    await p.getByRole('dialog').getByRole('button', { name: /任务/ }).click()
    await save(p, title)
  }
  const edit = async (p: Page, title: string) => {
    await p.keyboard.press('Control+k')
    await p.getByRole('dialog').getByRole('textbox').fill('去图书馆还书')
    await p.getByRole('dialog').getByText('去图书馆还书', { exact: true }).first().click()
    await save(p, title)
  }
  async function connect(camera: boolean) {
    await pc.getByRole('button', { name: '手机同步' }).first().click()
    await pc.getByText('生成同步二维码', { exact: true }).click()
    const qr = pc.getByAltText('一次性同步二维码')
    await expect(qr).toBeVisible()
    const src = (await qr.getAttribute('src'))!
    t = ticketFrom(src)
    await m.locator('.phone-nav').getByText('同步').click()
    const input = m.getByLabel('选择二维码图片')
    await expect(input).toBeAttached()
    if (!camera) {
      await image(m, 'phone-sync')
      await image(pc, 'desktop-sync')
      await input.setInputFiles({
        name: 'code.png',
        mimeType: 'image/png',
        buffer: Buffer.from(src.split(',')[1], 'base64'),
      })
    } else {
      await m.evaluate(async (url) => {
        const img = new Image()
        img.src = url
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = img.width
        const ctx = canvas.getContext('2d')!
        navigator.mediaDevices.getUserMedia = async () => {
          const stream = canvas.captureStream(8)
          const id = setInterval(() => {
            if (!stream.active) clearInterval(id)
            else ctx.drawImage(img, 0, 0)
          }, 100)
          return stream
        }
      }, src)
      await m.getByText('扫描电脑二维码', { exact: true }).click()
    }
    await m.getByText('发送并核对配对码', { exact: true }).click()
    const code = await m.locator('.verify strong').innerText()
    await expect(pc.locator('.verify strong')).toHaveText(code)
  }
  const approve = pc.getByText('配对码一致，确认同步', { exact: true })
  const complete = async () => {
    await approve.click()
    await expect(m.getByText('已保存到手机', { exact: true })).toBeVisible()
    await expect(pc.getByText('两端已同步', { exact: true })).toBeVisible()
    for (const p of [m, pc])
      await p.getByRole('dialog').getByRole('button', { name: '完成', exact: true }).click()
  }
  const rows = async (p: Page) =>
    (p === pc
      ? ((await (await pc.request.get('/api/main/state')).json()) as State)
      : ((await m.evaluate(() => JSON.parse(localStorage.getItem('phone')!))) as State)
    ).items.map((i) => i.title)
  try {
    await Promise.all([m.goto(url), pc.goto('/')])
    await expect(m.locator('.phone-nav')).toBeVisible()
    await m.context().setOffline(true)
    await m.getByRole('button', { name: '简洁', exact: true }).click()
    await expect(m.locator('.light-grid')).toBeVisible()
    await m.getByLabel('一句话记录', { exact: true }).fill('明天归还图书')
    await m.getByRole('button', { name: '预填任务' }).click()
    await expect(m.getByRole('dialog').getByLabel('标题')).toHaveValue('归还图书')
    await m.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click()
    await expect(m.getByRole('dialog')).toHaveCount(0)
    await m.getByText('每日复盘', { exact: true }).click()
    await m.getByLabel('复盘笔记').fill('离线写复盘')
    await m.getByText('保存复盘', { exact: true }).click()
    await expect(m.getByRole('dialog')).toHaveCount(0)
    await add(m, '去图书馆还书')
    await m.context().setOffline(false)
    await m.reload()
    await expect(m.locator('.phone-nav i')).toBeVisible()
    await expect(m.getByText('查看今日复盘', { exact: true })).toBeVisible()
    await expect(m.locator('.light-grid')).toBeVisible()
    await image(m, 'phone')
    await add(pc, '整理这周的笔记')
    await connect(false)
    expect(await rows(pc)).not.toContain('去图书馆还书')
    await complete()
    for (const p of [m, pc])
      expect(await rows(p)).toEqual(expect.arrayContaining(['整理这周的笔记', '去图书馆还书']))
    await m.getByRole('button', { name: '切换深色' }).click()
    await image(m, 'phone-dark')
    await edit(pc, '电脑改为周日还书')
    await edit(m, '手机改为周一还书')
    await connect(true)
    await expect(approve).toBeDisabled()
    await image(pc, 'desktop-conflict')
    await pc.getByLabel('保留手机版本').check()
    await complete()
    for (const p of [m, pc]) {
      expect(await rows(p)).toContain('手机改为周一还书')
      expect(await rows(p)).not.toContain('电脑改为周日还书')
    }
    await m.goto(url + '#settings')
    await m.getByText('数据与备份', { exact: true }).click()
    await m.getByRole('button', { name: '检查手机数据' }).click()
    await expect(m.getByText(/手机数据库检查通过/)).toBeVisible()
    m.once('dialog', (d) => d.accept())
    await m.getByText('交换手机当前数据与同步前快照', { exact: true }).click()
    await expect(m.locator('.phone-nav i')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await m.close()
  }
})
