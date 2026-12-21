import { useEffect, useState } from 'react'
import { Bell, BellRing, CalendarDays, ListChecks, Plus, ChevronRight, Clock3 } from 'lucide-react'
import { z } from 'zod'
import { native } from './mobile'
import { useApp } from './app'
import { fmt, weekday } from '../shared/dates'
import { localDate } from '../shared/model'
import {
  leads,
  nextReminder,
  readReminder,
  reminderModes,
  type ReminderMode,
  type ReminderInput,
} from '../shared/reminders'

const phoneState = z.object({
  enabled: z.boolean(),
  permission: z.boolean(),
  exact: z.boolean(),
  error: z.boolean(),
  both: z.boolean(),
  sound: z.boolean(),
  banner: z.boolean(),
})
function readStatus() {
  try {
    return phoneState.parse(JSON.parse(native?.reminderStatus?.() || ''))
  } catch {
    return null
  }
}
function useStatus() {
  const [status, setStatus] = useState(readStatus)
  useEffect(() => {
    const refresh = () => setStatus(readStatus())
    window.addEventListener('phone-resume', refresh)
    return () => window.removeEventListener('phone-resume', refresh)
  }, [])
  return status
}

function Access({ status, mode }: { status: ReturnType<typeof readStatus>; mode: ReminderMode }) {
  const { notice } = useApp()
  function settings(action: 'allow' | 'settings' | 'exact' | 'channel') {
    try {
      if (!native?.openReminderSettings) throw Error()
      native.openReminderSettings(action, mode)
    } catch {
      notice('请在手机系统设置里查看自留地的权限。', true)
    }
  }
  if (!status)
    return (
      <p className="urgent" role="alert">
        无法读取通知状态，请重新打开应用或检查安装包。
      </p>
    )
  const allowed = status.enabled && status[mode]
  return (
    <div className="alert-access">
      {!allowed && (
        <div className="alert-warning" role="alert">
          {status.enabled ? '此通知类别已关闭。' : '手机通知未开启。'}
          可以保存设置，开启通知后才会收到提醒。
          <div className="actions wrap">
            {status.permission && (
              <button type="button" className="link" onClick={() => settings('allow')}>
                允许通知
              </button>
            )}
            <button
              type="button"
              className="link"
              onClick={() => settings(status.enabled ? 'channel' : 'settings')}
            >
              打开通知设置
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      {!status.exact && (
        <div className="alert-warning">
          未允许精确闹钟，系统可能延迟送达。
          <button type="button" className="link" onClick={() => settings('exact')}>
            设置精确提醒
            <ChevronRight />
          </button>
        </div>
      )}
      {status.error && (
        <p className="urgent" role="alert">
          上次安排提醒失败。请检查权限和本机存储，再重新打开应用。
        </p>
      )}
      {allowed && (
        <div className="alert-controls">
          <small>铃声与横幅受系统通知和勿扰模式影响。</small>
          <button type="button" className="link" onClick={() => settings('channel')}>
            通知设置
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  )
}

function StyleSelect({ value, change }: { value: ReminderMode; change: (s: ReminderMode) => void }) {
  return (
    <label>
      提醒方式
      <select value={value} onChange={(e) => change(e.target.value as ReminderMode)}>
        {Object.entries(reminderModes).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}
function leadLabel(minutes: number, timed: boolean) {
  if (!minutes) return timed ? '开始时' : '当天 09:00'
  if (minutes === 1440) return timed ? '提前 1 天' : '前一天 09:00'
  return '提前 ' + (minutes < 60 ? minutes + ' 分钟' : minutes / 60 + ' 小时')
}

export function ReminderEditor({ item, change }: { item: ReminderInput; change: (s: string) => void }) {
  const { now, notice } = useApp()
  const setting = readReminder(item.fields.androidReminder)
  const status = useStatus()
  const next = setting && nextReminder(item, new Date(now))
  function toggle() {
    if (setting) return change('')
    change('both:0')
    if (status?.permission) {
      try {
        native?.openReminderSettings?.('allow', 'both')
      } catch {
        notice('请在系统设置中允许自留地发送通知。', true)
      }
    }
  }
  return (
    <section className={'full event-reminder' + (setting ? ' on' : '')} aria-label="日程提醒">
      <label className="alert-toggle">
        {setting ? <BellRing /> : <Bell />}
        <b className="grow">手机提醒</b>
        <input
          aria-label="手机提醒"
          role="switch"
          type="checkbox"
          checked={!!setting}
          onChange={toggle}
        />
      </label>
      {setting && (
        <>
          <div className="alert-options">
            <label>
              提醒时间
              <select
                value={setting.minutes}
                onChange={(e) => change(setting.mode + ':' + e.target.value)}
              >
                {leads.map((n) => (
                  <option key={n} value={n}>
                    {leadLabel(n, !!item.time)}
                  </option>
                ))}
              </select>
            </label>
            <StyleSelect value={setting.mode} change={(v) => change(v + ':' + setting.minutes)} />
          </div>
          {!item.time && <small>全天日程以当天上午 9 点为准。</small>}
          <p className={next ? 'alert-time' : 'alert-time urgent'} role="status">
            <Clock3 />
            {next
              ? '下次提醒　' +
                fmt(
                  localDate(next),
                  next.getFullYear() === new Date(now).getFullYear() ? 'M月d日' : 'yyyy年M月d日',
                ) +
                ' ' +
                weekday(localDate(next)) +
                ' ' +
                next.toTimeString().slice(0, 5)
              : !item.date
                ? '请先选择日程日期。'
                : '提醒时间已过，请调整时间。过期提醒不会补发。'}
          </p>
          <Access status={status} mode={setting.mode} />
        </>
      )}
    </section>
  )
}

export function PhoneTools() {
  const { notice } = useApp()
  const status = useStatus()
  const [mode, setMode] = useState<ReminderMode>('both')
  function pin(type: 'tasks' | 'events') {
    try {
      if (!native?.addWidget) throw Error()
      native.addWidget(type)
    } catch {
      notice('请长按桌面空白处，选择小组件里的自留地。', true)
    }
  }
  function test() {
    try {
      if (!native?.testReminder?.(mode)) throw Error()
      notice('已发送测试通知，请查看手机通知栏。')
    } catch {
      notice('测试通知未发出，请检查通知权限和对应类别。', true)
    }
  }
  return (
    <section className="card phone-tools">
      <h2>桌面小组件</h2>
      <small>添加后会在手机桌面显示事项标题和时间，点按可查看详情。</small>
      <div className="pin-options">
        <button onClick={() => pin('tasks')} aria-label="添加待办清单到桌面">
          <ListChecks />
          <b>待办清单</b>
          <small>逾期和近期任务</small>
          <span>
            <Plus />
            添加到桌面
          </span>
        </button>
        <button onClick={() => pin('events')} aria-label="添加近期日程到桌面">
          <CalendarDays />
          <b>近期日程</b>
          <small>进行中和即将开始</small>
          <span>
            <Plus />
            添加到桌面
          </span>
        </button>
      </div>
      <small>也可以长按桌面空白处，在「小组件」中找到「自留地」。</small>
      <h2>日程通知</h2>
      <small>在日程编辑页开启「手机提醒」。这里可以测试通知效果。</small>
      <div className="alert-test">
        <StyleSelect value={mode} change={setMode} />
        <button className="secondary" onClick={test} disabled={!status?.enabled || !status[mode]}>
          <BellRing />
          测试通知
        </button>
      </div>
      <Access status={status} mode={mode} />
    </section>
  )
}
