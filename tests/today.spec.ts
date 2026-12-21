import { test, expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { make, type Item, type State } from '../shared/model.ts'
import { day } from '../shared/dates.ts'
const dir = '.local/screens'
mkdirSync(dir, { recursive: true })
const errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.addInitScript(() => sessionStorage.setItem('space', 'demo'))
  await page.goto('/')
  await expect(page.locator('.home')).toBeVisible()
})
test.afterEach(() => expect(errors).toEqual([]))
const state = async (p: Page): Promise<State> => (await p.request.get('/api/demo/state')).json()
async function shot(p: Page, name: string) {
  await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(
    1,
  )
}
test('首页模式独立、初次提示、深浅主题与手机宽度', async ({ page: p }) => {
  await expect(p.getByLabel('使用提示', { exact: true })).toBeVisible()
  await p.getByRole('button', { name: '关闭本页提示' }).click()
  const initial = (await state(p)).prefs.layout
  await p.getByRole('button', { name: '简洁', exact: true }).click()
  await expect(p.getByText('临近截止', { exact: true })).toBeVisible()
  await expect(p.getByText('整理周末出行清单', { exact: true })).toHaveCount(1)
  await expect(p.getByText('近期概览', { exact: true })).toHaveCount(0)
  await p.reload()
  await expect(p.getByLabel('使用提示', { exact: true })).toHaveCount(0)
  await expect(p.getByRole('button', { name: '简洁', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await shot(p, 'light-desk')
  await p.getByRole('button', { name: '切换深色' }).click()
  await expect(p.locator('html')).toHaveAttribute('data-theme', 'dark')
  await shot(p, 'light-dark')
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 844 })
    await shot(p, 'light-' + width)
  }
  await p.getByRole('button', { name: '本页使用提示' }).click()
  await expect(p.getByLabel('使用提示', { exact: true })).toBeVisible()
  await p.setViewportSize({ width: 1440, height: 940 })
  await p.getByRole('button', { name: '切换浅色' }).click()
  await p.getByRole('button', { name: '完整', exact: true }).click()
  await expect(p.getByText('近期概览', { exact: true })).toBeVisible()
  expect((await state(p)).prefs.layout).toEqual(initial)
})
test('一句话预填后可取消、修改或保存原文，Q 支持待办', async ({ page: p }) => {
  const input = p.getByRole('textbox', { name: '一句话记录' })
  const dlg = p.getByRole('dialog')
  const save = async () => {
    await dlg.getByRole('button', { name: '保存', exact: true }).click()
    await expect(dlg).toHaveCount(0)
  }
  const n = (await state(p)).items.length
  await input.fill('明天下午三点开会')
  await expect(p.getByText(/15:00 · 开会/)).toBeVisible()
  await shot(p, 'quick-preview')
  await input.press('Enter')
  await expect(dlg.getByLabel('标题')).toHaveValue('开会')
  await expect(dlg.locator('input[type=time]').first()).toHaveValue('15:00')
  await expect(dlg.locator('input[type=date]').first()).toHaveValue(day(1))
  await p.keyboard.press('Escape')
  await expect(dlg).toHaveCount(0)
  await expect(input).toHaveValue('明天下午三点开会')
  expect((await state(p)).items.length).toBe(n)
  await input.fill('午饭花了18元')
  await p.getByRole('button', { name: '预填收支' }).click()
  const amount = dlg.getByLabel('金额（元）')
  await expect(amount).toHaveValue('18')
  await amount.fill('18.25')
  await save()
  const bill = (await state(p)).items.find((i) => i.title === '午饭' && i.fields.amountCents === '1825')
  expect(bill?.fields.category).toBe('餐饮')
  await p.locator('main h1').first().click()
  await p.keyboard.press('q')
  await dlg.getByText('明天归还图书', { exact: true }).click()
  await dlg.getByRole('button', { name: '预填任务' }).click()
  await expect(dlg.getByLabel('标题')).toHaveValue('归还图书')
  await save()
  await input.fill('明天上午十点开会')
  await p.getByText('按原文收件', { exact: true }).click()
  await expect(input).toHaveValue('')
  expect(
    (await state(p)).items.some((i) => i.title === '明天上午十点开会' && i.kind === 'inbox'),
  ).toBeTruthy()
})
test('每日复盘、独立改期、明日聚焦、再编辑及浏览历史', async ({ page: p }) => {
  const input = p.getByRole('textbox', { name: '一句话记录' })
  const dlg = p.getByRole('dialog')
  await input.fill('今天提交复盘用内容')
  await input.press('Enter')
  await dlg.getByRole('button', { name: '保存', exact: true }).click()
  await expect(dlg).toHaveCount(0)
  await p.getByRole('button', { name: '每日复盘', exact: true }).click()
  await dlg.getByLabel('复盘笔记').fill('今天写完了提纲，明天补文献。')
  await dlg.getByRole('checkbox', { name: /提交复盘用内容/ }).check()
  await dlg.getByLabel('查找或新建明日任务').fill('整理明日文献卡')
  await dlg.getByRole('button', { name: '新建', exact: true }).click()
  await shot(p, 'day-review')
  await dlg.getByRole('button', { name: '保存复盘' }).click()
  await expect(dlg).toHaveCount(0)
  await p.reload()
  let rows = (await state(p)).items
  const moved = rows.find((i) => i.title === '提交复盘用内容')!
  expect(moved.plan).toBe(day(1))
  expect(moved.date).toBe(day())
  expect(rows.filter((i) => i.title === '整理明日文献卡' && i.focusDay === day(1))).toHaveLength(1)
  await p.getByText('查看今日复盘', { exact: true }).click()
  await expect(dlg.getByLabel('复盘笔记')).toHaveValue('今天写完了提纲，明天补文献。')
  await p.setViewportSize({ width: 390, height: 844 })
  await shot(p, 'review-small')
  await dlg.getByLabel('复盘笔记').fill('复盘更新验证')
  await dlg.getByText('更新复盘', { exact: true }).click()
  await expect(dlg).toHaveCount(0)
  rows = (await state(p)).items
  expect(rows.filter((i) => i.title === '整理明日文献卡')).toHaveLength(1)
  expect(rows.filter((i) => i.fields.period === '日' && i.date === day())).toHaveLength(1)
  await p.goto('/#review')
  const section = p.locator('.daily-history')
  await section.locator('summary').first().click()
  await expect(section.getByText('复盘更新验证')).toBeVisible()
  await expect(section.getByText('整理明日文献卡', { exact: false })).toBeVisible()
})
test('备份详情、数据库与备份只读检查和手动更新', async ({ page: p }) => {
  await p.goto('/#settings/backups')
  await expect(p.getByRole('heading', { name: '备份与数据健康' })).toBeVisible()
  const rev = (await state(p)).rev
  await p.getByRole('button', { name: '检查数据' }).click()
  await expect(p.getByText('当前数据库检查通过')).toBeVisible()
  await expect(p.getByText('最新备份检查通过')).toBeVisible()
  expect((await state(p)).rev).toBe(rev)
  await p.locator('.cleanup summary').click()
  await expect(p.getByText(/仅列出超过/)).toBeVisible()
  await shot(p, 'data-health')
  await p.getByRole('button', { name: '立即备份' }).click()
  await expect(p.getByText('完整备份已创建')).toBeVisible()
  await expect(p.getByText('当前数据库检查通过')).toHaveCount(0)
  await p.setViewportSize({ width: 320, height: 780 })
  await shot(p, 'backup-small')
})
test('保存设置只提交表单内的改动，不撤销同时调整的侧栏和首页布局', async ({ page: p }) => {
  const dlg = p.getByRole('dialog')
  const original = (await state(p)).prefs
  await p.goto('/#settings')
  await p.getByLabel('昵称').fill('偏好验证')
  await p.getByTitle('收起侧栏').click()
  await expect(p.getByTitle('展开侧栏')).toBeVisible()
  await p.getByRole('button', { name: '调整首页布局' }).click()
  await dlg.getByTitle('隐藏', { exact: true }).first().click()
  await dlg.getByText('应用布局').click()
  await expect(dlg).toHaveCount(0)
  const layout = (await state(p)).prefs.layout
  expect(layout).not.toEqual(original.layout)
  await p.getByRole('button', { name: '保存设置' }).click()
  await expect(p.getByText('偏好已保存')).toBeVisible()
  const saved = (await state(p)).prefs
  expect(saved.nick).toBe('偏好验证')
  expect(saved.collapsed).toBe(true)
  expect(saved.layout).toEqual(layout)
  await expect(p.getByTitle('展开侧栏')).toBeVisible()
  const restore = await p.request.post('/api/demo/change', {
    data: { rev: (await state(p)).rev, prefs: original },
    headers: { 'x-myspace': '1' },
  })
  expect(restore.ok()).toBe(true)
})
test('首页拖动排序只在今天列表按位置调整今日聚焦，保留明日聚焦', async ({ page: p }) => {
  const [today, tomorrow] = [day(), day(1)]
  const focused = make('task', '逾期且今日聚焦', { date: day(-1), focusDay: today, rank: -20 })
  const behind = make('task', '逾期未聚焦', { date: day(-1), rank: -19 })
  const planned = make('task', '已选为明日聚焦', { date: today, focusDay: tomorrow, rank: -10 })
  const plain = make('task', '今天到期未聚焦', { date: today, rank: -9 })
  const write = async (items: Item[]) => {
    const res = await p.request.post('/api/demo/change', {
      data: { rev: (await state(p)).rev, items },
      headers: { 'x-myspace': '1' },
    })
    expect(res.ok()).toBe(true)
  }
  const current = async () => new Map((await state(p)).items.map((i) => [i.id, i]))
  const before = async (a: Item, b: Item) => {
    const rows = await current()
    return rows.get(a.id)!.rank < rows.get(b.id)!.rank
  }
  await write([focused, behind, planned, plain])
  await p.reload()
  const list = p.locator('.focus-list')
  await list
    .getByText(plain.title, { exact: true })
    .dragTo(list.getByText(planned.title, { exact: true }))
  await expect.poll(() => before(plain, planned)).toBe(true)
  let rows = await current()
  expect(rows.get(planned.id)!.focusDay).toBe(tomorrow)
  expect(rows.get(focused.id)!.focusDay).toBe(today)
  await p.locator('.focus-tabs button', { hasText: '已逾期' }).click()
  await list
    .getByText(behind.title, { exact: true })
    .dragTo(list.getByText(focused.title, { exact: true }))
  await expect.poll(() => before(behind, focused)).toBe(true)
  rows = await current()
  expect(rows.get(focused.id)!.focusDay).toBe(today)
  expect(rows.get(behind.id)!.focusDay).toBe('')
  const stamp = new Date().toISOString()
  await write([focused, behind, planned, plain].map((i) => ({ ...rows.get(i.id)!, deleted: stamp })))
})
