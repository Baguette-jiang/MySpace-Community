import { make, localDate, nowISO, type Item } from '../shared/model.ts'
import { day } from '../shared/dates.ts'

// Fictional examples, generated only when opening a new demo database.
export function sample() {
  const today = localDate()
  const trip = make('project', '周末去看海', {
    area: '生活',
    status: '进行中',
    date: day(5),
    body: '两天一夜，轻装出发。',
  })
  const book = make('project', '社区读书会', { area: '工作', status: '进行中', date: day(12) })
  const study = make('project', '学一点摄影', { area: '学业', status: '进行中' })
  const tasks: [string, Item, string, string][] = [
    ['整理周末出行清单', trip, '09:30', today],
    ['确认分享会场地', book, '14:00', today],
    ['挑出三张街拍照片', study, '20:00', today],
    ['补充行程预算', trip, '', day(-1)],
    ['整理下次分享的提纲', book, '', day(2)],
    ['订好往返车票', trip, '', today],
    ['归还借来的相机', study, '', day(4)],
  ]
  return [
    trip,
    book,
    study,
    ...tasks.map(([title, p, time, date], n) =>
      make('task', title, {
        area: p.area,
        project: p.id,
        time,
        date,
        priority: [3, 2, 1, 2, 1, 0, 2][n],
        rank: n,
        focusDay: n < 3 ? today : '',
        status: n === 5 ? '已完成' : '待办',
        completed: n === 5 ? nowISO() : '',
      }),
    ),
    make('event', '去公园散步', { area: '生活', date: today, time: '08:00', endTime: '08:40' }),
    make('event', '读书会筹备会', {
      area: '工作',
      date: today,
      time: '15:00',
      endTime: '16:00',
      project: book.id,
    }),
    make('event', '摄影课 · 城市夜景', {
      area: '学业',
      date: today,
      time: '19:30',
      endTime: '21:00',
      project: study.id,
    }),
    make('countdown', '海边旅行', { area: '生活', date: day(5) }),
    make('countdown', '夏日摄影展', { area: '学业', date: day(32) }),
    make('inbox', '找一家安静的书店'),
    make('inbox', '试试用老照片做明信片'),
    make('note', '海边行李清单', {
      area: '生活',
      project: trip.id,
      body: '- 折叠伞和薄外套\n- 水杯、相机和备用电池',
      tags: ['出行'],
    }),
    make('note', '下次读书会', {
      area: '工作',
      project: book.id,
      body: '每人带一本喜欢的书，读一段最喜欢的文字。',
    }),
    make('session', '学习构图', {
      date: today,
      area: '学业',
      status: '学习',
      fields: { seconds: '2400' },
      project: study.id,
    }),
    make('session', '梳理行程', {
      date: today,
      area: '生活',
      status: '专注',
      fields: { seconds: '1500' },
      project: trip.id,
    }),
    make('wish', '沿海岸线骑行', { area: '生活' }),
    make('saving', '旅行基金', { fields: { amountCents: '300000', savedCents: '75000' } }),
    make('entry', '午餐', {
      date: today,
      status: '支出',
      fields: { amountCents: '1850', category: '餐饮' },
    }),
  ]
}
