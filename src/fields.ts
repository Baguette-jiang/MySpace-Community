import { personal } from './lifeFields'
import { professional } from './domainFields'
import { make, localDate, type Kind, type Item } from '../shared/model'
export type Field = [
  key: string,
  label: string,
  control?: 'textarea' | 'date' | 'number' | 'money' | 'url' | 'email' | Kind | readonly string[],
]
export type Spec = {
  area?: string
  dated?: boolean
  status?: string[]
  fields?: Field[]
  body?: string
  placeholder?: string
}
export const specs: Partial<Record<Kind, Spec>> = {
  ...professional,
  ...personal,
  inbox: { placeholder: '写下一个想法、待办或链接' },
  project: {
    status: ['进行中', '暂停', '已完成'],
    fields: [
      ['phase', '当前阶段'],
      ['progress', '手动进度 %（留空自动）', 'number'],
      ['milestones', '里程碑', 'textarea'],
      ['log', '项目日志', 'textarea'],
      ['review', '项目复盘', 'textarea'],
    ],
    body: '项目简介',
  },
  task: {
    status: ['待办', '进行中', '已完成'],
    fields: [
      ['estimate', '预计耗时（分钟）', 'number'],
      ['spent', '手动用时（分钟）', 'number'],
    ],
    body: '任务描述',
  },
  event: { dated: true, status: ['日程', '生日', '纪念日', '会议'] },
  countdown: { placeholder: '例如 生日、旅行或项目交付' },
  note: {
    fields: [
      ['folder', '文件夹'],
      ['template', '存为模板', ['否', '是']],
    ],
    placeholder: '笔记标题',
  },
  session: { dated: true, status: ['专注', '学习'], fields: [['minutes', '时长（分钟）', 'number']] },
}
export function newItem(kind: Kind, props: Partial<Item> = {}) {
  const spec = specs[kind]
  return make(kind, '', {
    area: spec?.area || '',
    status: spec?.status?.[0] || '',
    date: spec?.dated ? localDate() : '',
    ...props,
  })
}
