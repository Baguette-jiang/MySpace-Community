import { specs } from './fields'
import { kindNames, localDate, make, recordSchema, type Item } from '../shared/model'
type TableKind = 'job' | 'paper' | 'legal'
function columns(kind: TableKind): [string, string][] {
  return [
    ['title', kind === 'paper' ? '文献名称' : kind === 'legal' ? '案件名称' : '岗位名称'],
    ['status', '状态'],
    ...specs[kind]!.fields!.map(([k, n]): [string, string] => [k, n]),
    ['body', '备注'],
    ['tags', '标签'],
  ]
}
export async function exportSheet(kind: TableKind, items: Item[]) {
  const write = (await import('write-excel-file')).default
  const cols = columns(kind)
  const data = items.map((i) =>
    cols.map(([k]) => ({
      type: String,
      value:
        k === 'tags'
          ? i.tags.join(' ')
          : k === 'title' || k === 'body' || k === 'status'
            ? i[k]
            : i.fields[k] || '',
    })),
  )
  await write(
    [
      cols.map(([, name]) => ({
        type: String,
        value: name,
        fontWeight: 'bold' as const,
        backgroundColor: '#286e54',
        color: '#ffffff',
      })),
      ...data,
    ],
    {
      columns: cols.map(() => ({ width: 24 })),
      fileName: kindNames[kind] + '-' + localDate() + '.xlsx',
    },
  )
}
export async function readSheet(kind: TableKind, f: File) {
  if (f.size > 5 * 1024 * 1024 || !f.name.toLowerCase().endsWith('.xlsx'))
    throw Error('请选择 5 MB 内的 .xlsx 文件')
  // Inspect the ZIP central directory before handing a workbook to the XML reader.
  const buf = await f.arrayBuffer()
  const view = new DataView(buf)
  let eocd = view.byteLength - 22
  for (; eocd >= 0 && eocd > view.byteLength - 65558; eocd--)
    if (view.getUint32(eocd, true) === 0x06054b50) break
  if (eocd < 0 || view.getUint32(eocd, true) !== 0x06054b50) throw Error('Excel 文件损坏')
  const count = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true),
    size = 0
  if (count > 1500) throw Error('工作簿结构过大')
  for (let n = 0; n < count; n++) {
    if (offset + 46 > eocd || view.getUint32(offset, true) !== 0x02014b50)
      throw Error('Excel 文件结构无效')
    size += view.getUint32(offset + 24, true)
    if (size > 50 * 1024 * 1024) throw Error('工作簿解压后超过 50 MB')
    offset +=
      46 +
      view.getUint16(offset + 28, true) +
      view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true)
  }
  const input = await (await import('read-excel-file')).default(buf)
  if (input.length < 2 || input.length > 2001) throw Error('请导入 1 至 2000 行数据')
  const cols = columns(kind)
  const keys = input[0].map((v) => cols.find(([, name]) => name === String(v).trim())?.[0])
  if (!keys.includes('title')) throw Error('缺少“' + cols[0][1] + '”列，请使用导出模板')
  return input.slice(1).map((row, n) => {
    const data: Record<string, string> = {}
    row.forEach((v, index) => {
      const k = keys[index]
      if (k && v != null) data[k] = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim()
    })
    const { title, status, body, tags, ...fields } = data
    const spec = specs[kind]!
    if (kind === 'job') fields.eligibility = ''
    for (const [k, , type] of spec.fields || []) {
      if (type === 'date' && fields[k] && !/^\d{4}-\d\d-\d\d$/.test(fields[k]))
        throw Error('第 ' + (n + 2) + ' 行日期应为 YYYY-MM-DD')
    }
    const item = make(kind, title, {
      status: spec.status?.includes(status) ? status : spec.status?.[0] || '',
      area: spec.area!,
      body: body || '',
      tags: (tags || '').split(/[,，\s]+/).filter(Boolean),
      fields,
    })
    if (!recordSchema.safeParse(item).success) throw Error('第 ' + (n + 2) + ' 行缺少名称或格式不正确')
    return item
  })
}
