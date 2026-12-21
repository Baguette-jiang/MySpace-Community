import { z } from 'zod'
import { readReminder, reminderKind } from './reminders.ts'
export const kindNames = {
  inbox: '收件',
  task: '任务',
  event: '日程',
  project: '项目',
  note: '笔记',
  countdown: '倒计时',
  session: '时间记录',
  thesis: '论文',
  chapter: '章节',
  writing: '写作记录',
  paper: '文献',
  legal: '案例',
  course: '课程',
  job: '岗位',
  exam: '刷题记录',
  essay: '写作素材',
  resume: '履历',
  workspace: '工作空间',
  work: '工作记录',
  entry: '收支',
  account: '账户',
  budget: '预算',
  saving: '储蓄目标',
  journal: '日记',
  habit: '习惯',
  checkin: '打卡',
  collection: '文化收藏',
  wish: '人生清单',
  review: '总结',
} as const
export type Kind = keyof typeof kindNames
export const pages = {
  home: '首页',
  inbox: '收件箱',
  calendar: '日历',
  tasks: '任务',
  projects: '项目',
  academics: '学业',
  career: '就业',
  work: '工作',
  finance: '财务',
  life: '生活',
  library: '知识库',
  review: '年度回顾',
  settings: '设置',
} as const
export type Page = keyof typeof pages
export const modules = Object.keys(pages) as Page[]
export const optionalPages: Partial<Record<Page, string>> = {
  academics: '课程、阅读与论文',
  career: '岗位、备考与履历',
  work: '会议与协作记录',
  finance: '收支、预算与储蓄',
  life: '日记、习惯与收藏',
}
export const navigation = modules
  .filter((id) => id !== 'settings')
  .map((id, i) => ({
    id,
    label: pages[id] as string,
    group: i < 5 ? '工作台' : i < 10 ? '个人领域' : '积累',
    hidden: Object.hasOwn(optionalPages, id),
  }))
export const widgets = {
  focus: '今日聚焦',
  agenda: '今日日程',
  countdown: '重要倒计时',
  stats: '近期概览',
  projects: '活跃项目',
  notes: '最近笔记',
}
export type Widget = keyof typeof widgets
export const widgetList = (Object.keys(widgets) as Widget[]).map((id) => ({
  id,
  hidden: false,
  wide: false,
}))
const id = z.string().uuid()
const text = z.string().max(256)
const date = z.union([z.literal(''), z.iso.date()])
const time = z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)])
const instant = z.union([z.literal(''), z.iso.datetime()])
const layoutSchema = z
  .array(
    z.object({ id: z.enum(Object.keys(widgets) as Widget[]), hidden: z.boolean(), wide: z.boolean() }),
  )
  .max(20)
export const prefSchema = z.object({
  edition: z.literal('community'),
  homeMode: z.enum(['full', 'light']).default('full'),
  nick: text,
  motto: text,
  theme: z.enum(['light', 'dark', 'system']),
  accent: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  areas: z.array(text.min(1)).max(100),
  custom: z
    .array(
      z.object({ area: text.min(1), label: text.min(1), archived: z.boolean(), hidden: z.boolean() }),
    )
    .max(100)
    .default([]),
  nav: z
    .array(z.object({ id: z.enum(modules), label: text.min(1), group: text, hidden: z.boolean() }))
    .max(40),
  layout: layoutSchema,
  layouts: z.array(z.object({ name: text.min(1), layout: layoutSchema })).max(16),
  collapsed: z.boolean(),
  focusMinutes: z.number().int().min(1).max(240),
})
export type Prefs = z.infer<typeof prefSchema>
export const defaults: Prefs = {
  edition: 'community',
  homeMode: 'full',
  nick: '',
  motto: '',
  theme: 'light',
  accent: '#116b72',
  areas: ['学业', '就业', '工作', '财务', '生活'],
  nav: navigation,
  custom: [],
  layout: widgetList,
  layouts: [],
  collapsed: false,
  focusMinutes: 25,
}
export const timerSchema = z.object({
  title: text,
  kind: z.enum(['专注', '学习']),
  start: z.number().int().nonnegative(),
  target: z.number().int().min(0).max(14400),
  elapsed: z.number().int().nonnegative(),
  running: z.boolean(),
  related: z.union([id, z.literal('')]),
  project: z.union([id, z.literal('')]),
})
export type Timer = z.infer<typeof timerSchema>
export const recordSchema = z
  .object({
    id,
    kind: z.enum(Object.keys(kindNames) as Kind[]),
    title: text.trim().min(1, '请输入标题'),
    body: z.string().max(1000000),
    area: text,
    project: z.union([id, z.literal('')]),
    parent: z.union([id, z.literal('')]),
    links: z.array(id).max(1000),
    tags: z.array(text).max(100),
    status: text,
    priority: z.number().int().min(0).max(3),
    date,
    time,
    endDate: date,
    endTime: time,
    plan: date,
    planTime: time,
    repeat: z.enum(['', 'daily', 'weekly', 'monthly', 'yearly']),
    rank: z.number().finite(),
    focusDay: date,
    pinned: z.boolean(),
    favorite: z.boolean(),
    archived: z.boolean(),
    deleted: instant,
    created: instant,
    updated: instant,
    completed: instant,
    fields: z.record(
      z
        .string()
        .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/)
        .refine((k) => !['constructor', 'prototype'].includes(k)),
      z.string().max(200000),
    ),
  })
  .superRefine((v, c) => {
    const fail = (message: string) => c.addIssue({ code: 'custom', message })
    if (v.fields.androidReminder && (!reminderKind(v.kind) || !readReminder(v.fields.androidReminder)))
      fail('日程提醒格式无效，请重新选择提醒时间和方式')
    if (v.endDate && v.date && v.endDate < v.date) fail('结束日期不能早于开始日期')
    if (v.time && v.endTime && (!v.endDate || v.endDate === v.date) && v.endTime < v.time)
      fail('结束时间不能早于开始时间')
    if (v.project === v.id || v.parent === v.id || v.links.includes(v.id)) fail('不能引用自己')
    if (
      ['entry', 'budget', 'account', 'writing', 'session', 'journal', 'habit', 'checkin'].includes(
        v.kind,
      ) &&
      !v.date
    )
      fail('请填写日期')
    if (v.kind === 'entry' && !['收入', '支出', '退款', '转账'].includes(v.status)) fail('收支类型无效')
    for (const k of [
      'until',
      'seriesStart',
      'deadline',
      'from',
      'toDate',
      'decision',
      'begin',
      'exam',
      'finished',
      'purchase',
    ]) {
      if (v.fields[k] && !date.safeParse(v.fields[k]).success) fail('无效日期，请使用 YYYY-MM-DD')
    }
    if (v.repeat && v.fields.until && v.date && v.fields.until < v.date) fail('重复截止不能早于起始日')
    for (const k of [
      'minutes',
      'seconds',
      'words',
      'progress',
      'rating',
      'goal',
      'estimate',
      'spent',
      'total',
      'correct',
      'places',
      'ms',
    ]) {
      const value = v.fields[k]
      if (value && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1e12))
        fail('数值超出有效范围')
    }
    if (+v.fields.progress > 100 || +v.fields.rating > 10) fail('进度或评分超出范围')
    if (v.kind === 'exam' && +v.fields.correct > Number(v.fields.total || 0))
      fail('正确数不能超过总题量')
    if (v.kind === 'project' && v.date && v.plan && v.date < v.plan) fail('目标日期不能早于开始日期')
    if (
      v.kind === 'entry' &&
      v.status === '转账' &&
      (!v.fields.account || !v.fields.to || v.fields.account === v.fields.to)
    )
      fail('请选择两个不同的转账账户')
    for (const [key, val] of Object.entries(v.fields)) {
      if (key.endsWith('Cents') && val && (!/^-?\d+$/.test(val) || !Number.isSafeInteger(Number(val))))
        fail('金额应以整数分保存')
    }
    if (['entry', 'saving', 'budget'].includes(v.kind) && !(Number(v.fields.amountCents) > 0))
      fail('请输入大于零的金额')
  })
export type Item = z.infer<typeof recordSchema>
export const attachmentSchema = z.object({
  id,
  owner: id,
  name: text.min(1).regex(/^[^\\/:*?"<>|\x00-\x1f]+$/),
  type: text,
  bytes: z.string().max(35000000).base64(),
})
export type Upload = z.infer<typeof attachmentSchema>
export type Attachment = Omit<Upload, 'bytes'> & { size: number }
export const changeSchema = z
  .object({
    rev: z.number().int().nonnegative(),
    items: z.array(recordSchema).max(5000).optional(),
    prefs: prefSchema.optional(),
    timer: timerSchema.nullable().optional(),
    files: z.array(attachmentSchema).max(20).optional(),
  })
  .strict()
export type Changes = Omit<z.infer<typeof changeSchema>, 'rev'>
export type State = {
  rev: number
  items: Item[]
  prefs: Prefs
  timer: Timer | null
  files: Attachment[]
}
export type Space = 'main' | 'demo'
export type Snapshot = { name: string; size: number; created: string }
export type SystemInfo = {
  snapshots: Snapshot[]
  db: string
  backup: string
  available: number | null
  autoError: string
}
export function localDate(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const nowISO = () => new Date().toISOString()
export function make(kind: Kind, title = '', props: Partial<Item> = {}): Item {
  const stamp = nowISO()
  return {
    id: crypto.randomUUID(),
    kind,
    title,
    body: '',
    area: '',
    project: '',
    parent: '',
    links: [],
    tags: [],
    status: '',
    priority: 0,
    date: '',
    time: '',
    endDate: '',
    endTime: '',
    plan: '',
    planTime: '',
    repeat: '',
    rank: Date.now(),
    focusDay: '',
    pinned: false,
    favorite: false,
    archived: false,
    deleted: '',
    created: stamp,
    updated: stamp,
    completed: '',
    fields: {},
    ...props,
  }
}
export const repeats = { '': '不重复', daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' }
export const priorities = ['无优先级', '低', '中', '高']
export const onCalendar = (i: Item) =>
  ['event', 'task', 'countdown', 'exam', 'writing', 'journal'].includes(i.kind)
export const isLinked = (a: Item, b: Item) =>
  [a.parent, a.project, ...a.links, ...Object.values(a.fields)].includes(b.id) ||
  a.body.includes('[[' + b.title + ']]')
export const active = (i: Item) => !i.archived && !i.deleted
export const byRank = (a: Item, b: Item) =>
  Number(b.pinned) - Number(a.pinned) || a.rank - b.rank || a.created.localeCompare(b.created)
export const recent = (a: Item, b: Item) => b.updated.localeCompare(a.updated)
export const byDate = (a: Item, b: Item) =>
  ((a.date || '9999') + a.time).localeCompare((b.date || '9999') + b.time) || byRank(a, b)
export function fileSize(n: number) {
  return n < 1024
    ? n + ' B'
    : n < 1048576
      ? (n / 1024).toFixed(1) + ' KB'
      : (n / 1048576).toFixed(1) + ' MB'
}
export function elapsed(timer: Timer, now = Date.now()) {
  return timer.elapsed + (timer.running ? Math.max(0, Math.floor((now - timer.start) / 1000)) : 0)
}
export function duration(seconds: number) {
  const mins = Math.floor(seconds / 60)
  return mins >= 60
    ? Math.floor(mins / 60) + ' 小时 ' + (mins % 60) + ' 分'
    : mins > 0
      ? mins + ' 分钟'
      : seconds + ' 秒'
}
export function clock(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
export const secondsOf = (i: Item) =>
  Number(i.fields.seconds) || Math.round((Number(i.fields.minutes) || 0) * 60)
