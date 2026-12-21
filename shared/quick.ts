import { day, interval } from './dates.ts'
import { parseMoney, yuan } from './finance.ts'
import { localDate, type Item } from './model.ts'
import { z } from 'zod'

export type QuickResult = {
  kind: 'event' | 'task' | 'entry' | 'inbox'
  props: Partial<Item> & { title: string }
  hint: string
}

function numberCN(token: string) {
  if (/^\d+$/.test(token)) return Number(token)
  const s = token.replaceAll('两', '二').replaceAll('〇', '零')
  const digit = (c: string) => '零一二三四五六七八九'.indexOf(c)
  const pieces = s.split('十')
  if (pieces.length === 2 && pieces.every((p) => p.length <= 1))
    return (pieces[0] ? digit(pieces[0]) : 1) * 10 + (pieces[1] ? digit(pieces[1]) : 0)
  if (pieces.length !== 1 || s.length > 2) return NaN
  return Number([...s].map(digit).join(''))
}
const pad = (n: number) => String(n).padStart(2, '0')
const dates =
  /大后天|后天|明天|今天|昨天|前天|[今明昨](?=晚|早)|(?:下|本|这)?(?:星期|周)[一二三四五六日天]|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]?|\d{4}-\d{1,2}-\d{1,2}/g
const clocks =
  /(凌晨|早上?|上午|中午|下午|傍晚|晚上?)?\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})(?:[:：](\d{1,2})|[点时](半|一刻|三刻|(?:\d{1,2}|[零〇一二两三四五六七八九十]{1,3})分?)?钟?)(?!\d|分钟)/g
function parseDate(text: string, today: string) {
  const matched = text.match(dates) || []
  if (matched.length > 1) return null
  const token = matched[0]
  if (!token) return { date: '', text }
  let date = ''
  const offsets: Record<string, number> = {
    前天: -2,
    昨天: -1,
    昨: -1,
    今天: 0,
    今: 0,
    明天: 1,
    明: 1,
    后天: 2,
    大后天: 3,
  }
  if (token in offsets) date = day(offsets[token], today)
  else if (/星期|周/.test(token)) {
    const n = '一二三四五六日'.indexOf(token.slice(-1).replace('天', '日'))
    date = day(n + (token.startsWith('下') ? 7 : 0), interval(today, '周').start)
    if (date < today && !/^[本这下]/.test(token)) date = day(7, date)
  } else {
    const parts = token.match(/\d+/g)!
    const year = parts.length === 3 ? parts.shift() : today.slice(0, 4)
    date = year + '-' + pad(+parts[0]) + '-' + pad(+parts[1])
    if (!z.iso.date().safeParse(date).success) return null
  }
  return { date, text: text.replace(token, '').trim() }
}
function parseClock(text: string) {
  const matches = [...text.matchAll(clocks)]
  if (!matches.length) return { time: '', text, nextDay: false }
  if (matches.length > 1) return null
  const [token, period, raw, minutes, zh] = matches[0]
  let h = numberCN(raw)
  const minute = minutes
    ? Number(minutes)
    : zh === '半'
      ? 30
      : zh === '一刻'
        ? 15
        : zh === '三刻'
          ? 45
          : zh
            ? numberCN(zh.replace('分', ''))
            : 0
  if (!Number.isInteger(h) || !Number.isInteger(minute) || h > 23 || minute > 59 || (period && h > 12))
    return null
  // 晚上12点 (or 晚上0点) is the midnight that ends the evening, i.e. 00:00 of the next day.
  const midnight = /^晚/.test(period) && (h === 12 || h === 0)
  if (midnight) h = 0
  else if (/下午|傍晚|晚/.test(period) && h < 12) h += 12
  if (period === '中午' && h >= 1 && h <= 5) h += 12
  if (period === '凌晨' && h === 12) h = 0
  return {
    time: pad(h) + ':' + pad(minute),
    text: text.replace(token, '').trim(),
    nextDay: midnight,
  }
}
const categories: [RegExp, string][] = [
  [/早餐|早饭|午饭|午餐|晚饭|晚餐|夜宵|外卖|咖啡|餐饮|奶茶|吃饭/, '餐饮'],
  [/地铁|打车|滴滴|公交|火车|高铁|车票|交通/, '交通'],
  [/教材|学费|资料费|书费|买书/, '学习'],
  [/超市|日用|洗衣/, '日用'],
  [/工资|薪水/, '工资'],
  [/奖学金/, '奖学金'],
]
const amount =
  /(?:花了?|支付了?|消费了?|付了?|收入|支出|收到|退款|退回|赚了?|[¥￥])?\s*(\d+(?:\.\d+)?|[零一二两三四五六七八九十]{1,3})\s*(元钱?|块钱?)/
const trimTitle = (s: string) => s.replace(/^[\s，。,:：、]+|[\s，。,:：、]+$/g, '').trim()
export function interpret(input: string, today = localDate()): QuickResult {
  const raw = input.trim()
  const inbox = (hint = '原文保存到收件箱'): QuickResult => ({
    kind: 'inbox',
    props: { title: raw },
    hint,
  })
  if (!raw || /https?:\/\//i.test(raw)) return inbox()
  const date = parseDate(raw, today)
  if (!date) return inbox('日期不明确，保留原文')
  const dateOf = date.date || today
  const text = date.text
  if (!date.date && /一点(点|想法|建议|灵感)|一时间|一时半会/.test(text)) return inbox()
  const money = text.match(amount)
  if (money) {
    const rest = text.replace(money[0], '')
    if (
      amount.test(rest) ||
      /[.-]$/.test(text.slice(0, money.index!)) ||
      /[百千万亿]/.test(text.slice(0, money.index!)) ||
      /转账|预算|计划|预计|还剩|不超过|元[零一二三四五六七八九\d]+[角分]/.test(text)
    )
      return inbox('金额或用途不明确，保留原文')
    const status = /退款|退回/.test(text)
      ? '退款'
      : /收入|收到|赚了|工资|奖学金/.test(text)
        ? '收入'
        : '支出'
    let cents = ''
    try {
      cents = parseMoney(/^\d/.test(money[1]) ? money[1] : String(numberCN(money[1])))
    } catch {
      return inbox('请核对金额')
    }
    if (!cents || +cents <= 0) return inbox('请核对金额')
    const category = categories.find(([re]) => re.test(text))?.[1] || '其他'
    const title =
      trimTitle(
        rest
          .replace(/^(?:记账|支出|收入|退款|收到)\s*[:：]?/, '')
          .replace(/(?:花了?|支付了?|付了?|消费了?)$/, ''),
      ) || status
    return {
      kind: 'entry',
      props: { date: dateOf, status, title, fields: { category, amountCents: cents } },
      hint: dateOf + ' · ' + status + ' ' + yuan(+cents) + ' · ' + category,
    }
  }
  const clock = parseClock(text)
  if (!clock) return inbox('时间不明确，保留原文')
  const isTask = /^(任务|待办|提醒我|记得)|截止|之前|交作业|交论文|提交/.test(clock.text)
  const meeting = /开会|会议|组会|例会/.test(clock.text)
  const isEvent =
    !isTask &&
    (!!clock.time ||
      /^日程/.test(text) ||
      (!!date.date && (meeting || /上课|面试|考试|约见|吃饭/.test(text))))
  if (!isEvent && !isTask && !date.date) return inbox()
  const title = trimTitle(clock.text.replace(/^(日程|任务|待办|提醒我|记得)\s*[:：]?/, ''))
  if (!title) return inbox()
  const base = isEvent || clock.time ? dateOf : date.date
  const d = clock.nextDay ? day(1, base) : base
  const hint = [d || '日期待定', clock.time, title].filter(Boolean).join(' · ')
  if (isEvent)
    return {
      kind: 'event',
      props: { date: d, time: clock.time, title, status: meeting ? '会议' : '日程' },
      hint,
    }
  return { kind: 'task', props: { date: d, time: clock.time, title }, hint }
}
