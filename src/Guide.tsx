import { useEffect, useState } from 'react'
import { Lightbulb, X } from 'lucide-react'
import { type Page } from '../shared/model'
import { useApp } from './app'
import { IconButton } from './ui'

const help: Record<Page, string> = {
  home: '试着输入「明天下午三点开会」，检查日期和时间后保存。只想看今天的安排，可以切到简洁模式。',
  inbox: '先收下零散想法。打开一条收件，选择「整理为」就能把它变成任务、笔记或日程。',
  calendar: '点日期查看一天的安排。每周例会只需建一次日程，把重复周期设为每周。',
  tasks: '给任务设计划日和截止日。例如今天开始写初稿，下周五提交。勾选后会计入当天复盘。',
  projects: '先建一个项目，再把任务和笔记关联到它。完成关联任务后，项目进度会随之更新。',
  academics: '先添加一篇论文，再建立章节。每次写作后在写作记录里填新增字数，查看累计进度。',
  career: '收藏一份岗位，填上报名截止日期。资格先标为待确认，核实要求后再调整状态。',
  work: '可以用一个工作空间管理一段实习，再把会议纪要、待办和成果放到一起。',
  finance: '先添加常用账户并填写期初余额。自己账户之间的转账请选择转账，避免重复计入支出。',
  life: '先试一个小习惯，例如每周散步三次。设置频率和目标后，完成一次就打一次卡。',
  library: '在笔记正文里用双方括号引用其他笔记，例如 [[阅读清单]]。也可以直接选关联记录。',
  review: '切换周、月、季度或年查看趋势。页面底部可以展开这段时间写过的每日复盘。',
  settings: '先设置称呼和主题。在「导航与领域」里隐藏暂时用不到的页面，不会删除已有记录。',
}

export function useGuide() {
  const { space, page, area } = useApp()
  const key = space + '-guide-' + (page === 'projects' && area ? 'area' : page)
  const [visible, set] = useState('')
  useEffect(() => {
    if (!localStorage.getItem(key) && localStorage.getItem(space + '-guides-off') !== '1') {
      set(key)
      localStorage.setItem(key, 'seen')
    } else set('')
  }, [key, space])
  const text =
    page === 'projects' && area
      ? '这个页面会汇集属于该领域的记录。在编辑器中更改领域即可调整归属。'
      : help[page]
  return { shown: visible === key, toggle: () => set(visible === key ? '' : key), text }
}
export function Guide({ guide }: { guide: ReturnType<typeof useGuide> }) {
  if (!guide.shown) return null
  return (
    <aside className="guide" aria-label="使用提示">
      <Lightbulb />
      <span className="grow">{guide.text}</span>
      <IconButton label="关闭本页提示" onClick={guide.toggle}>
        <X />
      </IconButton>
    </aside>
  )
}
export function GuideSetting() {
  const { space, notice } = useApp()
  const key = space + '-guides-off'
  const [off, set] = useState(() => localStorage.getItem(key) === '1')
  return (
    <label className="guide-check">
      <input
        type="checkbox"
        checked={!off}
        onChange={() => {
          localStorage.setItem(key, off ? '0' : '1')
          set(!off)
          notice(off ? '已开启新页面提示' : '已关闭新页面提示，仍可用问号查看')
        }}
      />
      首次进入模块时显示使用提示，随时可点顶部问号查看
    </label>
  )
}
