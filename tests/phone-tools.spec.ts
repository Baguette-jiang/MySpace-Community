import { test, expect, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { androidBrowser } from './android-browser.ts'
import { day } from '../shared/dates.ts'
import type { State } from '../shared/model.ts'

const shots = '.local/screens/'
mkdirSync(shots, { recursive: true })
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const data = async (p: Page) =>
  p.evaluate(() => JSON.parse(localStorage.getItem('demo-device')!) as State)
const target = async (p: Page, value: string) =>
  p.evaluate((v) => {
    sessionStorage.setItem('target', v)
    window.dispatchEvent(new Event('phone-resume'))
  }, value)
async function shot(p: Page, name: string) {
  await p.screenshot({ path: shots + name + '.png', animations: 'disabled' })
  expect(
    await p.evaluate(() =>
      Math.max(
        ...[
          document.documentElement,
          ...document.querySelectorAll('.dialog-scroll,.event-reminder,.phone-tools,.alert-options'),
        ].map((e) => e.scrollWidth - e.clientWidth),
      ),
    ),
  ).toBeLessThanOrEqual(1)
}
async function loadPhone(m: Page, errors: string[]) {
  const url = await androidBrowser(m, errors)
  m.on('pageerror', (e) => errors.push(e.message))
  await m.addInitScript(() => {
    const get = (k: string) => sessionStorage.getItem(k) || ''
    const put = (k: string, v: string) => sessionStorage.setItem(k, v)
    window.MySpaceNative = {
      read: () => localStorage.getItem('demo-device') || '',
      write: (s, rev) => {
        const before = localStorage.getItem('demo-device')
        if ((before ? JSON.parse(before).rev : 0) !== rev) return false
        localStorage.setItem('demo-device', s)
        return true
      },
      takeTarget: () => {
        const s = get('target')
        put('target', '')
        return s
      },
      reminderStatus: () =>
        JSON.stringify({
          enabled: get('notifications') === 'yes',
          permission: !get('notifications'),
          exact: !!get('exact'),
          error: false,
          both: true,
          sound: true,
          banner: !get('silentBlocked'),
        }),
      openReminderSettings: (action, mode) => {
        put('opened', action + ' ' + mode)
        if (action === 'settings') put('notifications', 'yes')
        if (action === 'exact') put('exact', 'yes')
        if (action === 'channel') put('silentBlocked', '')
        window.dispatchEvent(new Event('phone-resume'))
      },
      testReminder: (mode) => {
        put('testNotice', mode)
        return true
      },
      addWidget: (type) => put('pin', type),
      take: () => '',
      send: () => {},
      saveText: () => {},
    }
  })
  await m.goto(url)
  await expect(m.locator('.phone-nav')).toBeVisible()
}

test('手机日程可设置、改期、关闭提醒，权限不足可跳转，重复与全天预览可用', async ({ browser }) => {
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors: string[] = []
  try {
    await loadPhone(m, errors)
    const dialog = m.getByRole('dialog')
    const toggle = dialog.getByRole('switch', { name: '手机提醒' })
    const read = (s: string) => m.evaluate((k) => sessionStorage.getItem(k), s)
    await button(m, '快速新建').click()
    await button(m, '日程').last().click()
    await dialog.getByLabel('标题').fill('讨论论文选题')
    await dialog.getByLabel('日期', { exact: true }).fill(day(1))
    await dialog.getByLabel('开始时间（留空全天）').fill('14:00')
    await expect(toggle).not.toBeChecked()
    await toggle.focus()
    await m.keyboard.press('Space')
    await expect(toggle).toBeChecked()
    expect(await read('opened')).toBe('allow both')
    await expect(dialog.getByText(/手机通知未开启/)).toBeVisible()
    await dialog.getByLabel('提醒时间').selectOption('15')
    await dialog.getByLabel('提醒方式').selectOption('sound')
    await expect(dialog.getByRole('status')).toContainText('13:45')
    await dialog.locator('.event-reminder').scrollIntoViewIfNeeded()
    await shot(m, 'phone-alert-access')
    await button(m, '打开通知设置').click()
    await button(m, '设置精确提醒').click()
    expect(await read('opened')).toBe('exact sound')
    await dialog.getByLabel('重复', { exact: true }).selectOption('weekly')
    await dialog.locator('.event-reminder').scrollIntoViewIfNeeded()
    await shot(m, 'phone-alert')
    await button(m, '保存').click()
    await expect(dialog).toHaveCount(0)
    const [item] = (await data(m)).items
    expect(item.fields.androidReminder).toBe('sound:15')
    await m.evaluate((id) => sessionStorage.setItem('target', id), item.id)
    await m.reload()
    await expect(dialog.getByLabel('标题')).toHaveValue(item.title)
    await expect(toggle).toBeChecked()
    await dialog.getByLabel('日期', { exact: true }).fill(day(2))
    await dialog.getByLabel('开始时间（留空全天）').fill('')
    await dialog.getByLabel('提醒时间').selectOption('1440')
    await dialog.getByLabel('提醒方式').selectOption('banner')
    await expect(dialog.getByRole('status')).toContainText('09:00')
    await m.keyboard.press('Control+Enter')
    await expect(dialog).toHaveCount(0)
    expect((await data(m)).items[0]).toMatchObject({
      id: item.id,
      date: day(2),
      fields: { androidReminder: 'banner:1440' },
    })
    await button(m, '切换深色').click()
    await m.evaluate(() => sessionStorage.setItem('silentBlocked', '1'))
    await m.setViewportSize({ width: 320, height: 760 })
    await target(m, item.id)
    await expect(dialog.getByText(/此通知类别已关闭/)).toBeVisible()
    await dialog.locator('.event-reminder').scrollIntoViewIfNeeded()
    await shot(m, 'phone-alert-dark')
    await button(m, '打开通知设置').click()
    expect(await read('opened')).toBe('channel banner')
    await toggle.click()
    await button(m, '保存').click()
    await expect(dialog).toHaveCount(0)
    expect((await data(m)).items[0].fields.androidReminder).toBeUndefined()
    await button(m, '撤销').click()
    await expect(m.getByText('已撤销', { exact: true })).toBeVisible()
    expect((await data(m)).items[0].fields.androidReminder).toBe('banner:1440')
    expect(errors).toEqual([])
  } finally {
    await m.close()
  }
})

test('手机桌面组件添加、通知测试、冷启动与已有编辑器的跳转', async ({ browser }) => {
  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors: string[] = []
  try {
    await loadPhone(m, errors)
    await button(m, '选择常用模块').click()
    const life = m.getByRole('checkbox', { name: '生活', exact: true })
    await life.focus()
    await m.keyboard.press('Space')
    await expect(life).toBeChecked()
    await shot(m, 'modules-phone')
    await button(m, '保存导航').click()
    await expect(m.getByText('导航已保存', { exact: true })).toBeVisible()
    await m.reload()
    await expect(life).toBeChecked()
    await button(m, '切换深色').click()
    await m.setViewportSize({ width: 320, height: 740 })
    await shot(m, 'modules-dark')
    await button(m, '切换浅色').click()
    await m.setViewportSize({ width: 390, height: 844 })
    await m.evaluate(() => {
      location.hash = 'home'
    })
    await expect(m.locator('.home')).toBeVisible()
    const dialog = m.getByRole('dialog')
    const read = (s: string) => m.evaluate((k) => sessionStorage.getItem(k), s)
    await button(m, '快速新建').click()
    await dialog.getByRole('button', { name: /任务/ }).click()
    await dialog.getByLabel('标题').fill('归还图书')
    await button(m, '保存').click()
    await expect(dialog).toHaveCount(0)
    const [item] = (await data(m)).items
    await m.evaluate(() => {
      location.hash = 'settings'
    })
    await expect(button(m, '测试通知')).toBeDisabled()
    await button(m, '打开通知设置').click()
    await button(m, '设置精确提醒').click()
    await m.locator('.notices summary').click()
    await expect(m.getByLabel('许可证正文')).toContainText('2026 MySpace Community contributors')
    await expect(m.getByLabel('许可证正文')).toContainText('ical.js 2.2.1')
    await m.locator('.notices summary').click()
    await button(m, '测试通知').click()
    expect(await read('testNotice')).toBe('both')
    await button(m, '添加待办清单到桌面').click()
    expect(await read('pin')).toBe('tasks')
    await button(m, '添加近期日程到桌面').click()
    expect(await read('pin')).toBe('events')
    await m.locator('.phone-tools').scrollIntoViewIfNeeded()
    await shot(m, 'phone-widgets')
    await button(m, '切换深色').click()
    await m.setViewportSize({ width: 320, height: 740 })
    await m.locator('.phone-tools').scrollIntoViewIfNeeded()
    await shot(m, 'phone-widgets-dark')
    await target(m, 'tasks')
    await expect(m).toHaveURL(/#tasks$/)
    await target(m, item.id)
    await expect(dialog.getByLabel('标题')).toHaveValue('归还图书')
    await dialog.getByLabel('标题').fill('归还图书和资料')
    await target(m, 'calendar')
    await expect(dialog.getByLabel('标题')).toHaveValue('归还图书和资料')
    await button(m, '保存').click()
    await expect(m).toHaveURL(/#calendar$/)
    expect((await data(m)).items[0].title).toBe('归还图书和资料')
    expect(errors).toEqual([])
  } finally {
    await m.close()
  }
})
