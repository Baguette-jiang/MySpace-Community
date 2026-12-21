import { kindNames, type Item } from './model.ts'
export function csvString(items: Item[]) {
  const columns = [...new Set(items.flatMap((i) => Object.keys(i.fields)))]
  const rows = [
    [
      'ID',
      '类型',
      '标题',
      '正文',
      '所属领域',
      '项目ID',
      '父记录',
      '日期',
      '时间',
      '结束日',
      '结束时间',
      '计划日',
      '计划时间',
      '重复',
      '标签',
      '关联',
      '状态',
      '优先级',
      '完成时间',
      '创建',
      '更新',
      '归档',
      '删除',
      ...columns,
    ],
    ...items.map((i) => [
      i.id,
      kindNames[i.kind],
      i.title,
      i.body,
      i.area,
      i.project,
      i.parent,
      i.date,
      i.time,
      i.endDate,
      i.endTime,
      i.plan,
      i.planTime,
      i.repeat,
      i.tags.join(' '),
      i.links.join(' '),
      i.status,
      String(i.priority),
      i.completed,
      i.created,
      i.updated,
      i.archived ? '是' : '否',
      i.deleted,
      ...columns.map((k) => i.fields[k] || ''),
    ]),
  ]
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((v) => '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"')
          .join(','),
      )
      .join('\r\n')
  )
}
