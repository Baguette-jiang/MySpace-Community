import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { recordSchema, attachmentSchema, type Space } from '../shared/model.ts'
import type { Inspection } from '../shared/backups.ts'

export function inspect(
  db: DatabaseSync,
  space: Space,
  readMeta: (d: DatabaseSync) => { space: Space },
  decode: (doc: unknown) => unknown,
  maxVersion: number,
): Inspection {
  try {
    const v = Number(db.prepare('PRAGMA user_version').get()?.user_version)
    if (v < 1 || v > maxVersion) return { ok: false, message: '数据库版本不受支持' }
    if (
      db
        .prepare(
          "SELECT 1 FROM sqlite_schema WHERE type IN ('view','trigger') OR sql LIKE 'CREATE VIRTUAL%'",
        )
        .get()
    )
      return { ok: false, message: '数据库结构异常' }
    if (
      db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' ||
      db.prepare('PRAGMA foreign_key_check').get()
    )
      return { ok: false, message: 'SQLite 结构或关联检查未通过' }
    if (readMeta(db).space !== space) return { ok: false, message: '备份所属空间不一致' }
    let count = 0,
      files = 0,
      history = 0
    const ids = new Set<string>()
    for (const r of db.prepare('SELECT id,kind,doc FROM records').iterate()) {
      const item = recordSchema.parse(decode(r.doc))
      if (item.id !== r.id || item.kind !== r.kind || ids.has(item.id)) throw Error()
      count++
      ids.add(item.id)
    }
    const file = attachmentSchema.omit({ bytes: true })
    for (const f of db
      .prepare(
        'SELECT id,owner,name,type,typeof(bytes) AS storage,length(bytes) AS size FROM attachments',
      )
      .iterate()) {
      const data = file.parse(f)
      if (!ids.has(data.owner) || f.storage !== 'blob' || Number(f.size) > 25 * 1024 * 1024)
        throw Error()
      files++
    }
    if (v >= 2)
      for (const r of db.prepare('SELECT id,owner,saved,doc FROM revisions').iterate()) {
        z.string().uuid().parse(r.id)
        z.iso.datetime().parse(r.saved)
        const old = recordSchema.parse(decode(r.doc))
        if (old.id !== r.owner || !ids.has(old.id)) throw Error()
        history++
      }
    return { ok: true, message: count + ' 条记录 · ' + files + ' 个附件 · ' + history + ' 条历史版本' }
  } catch {
    return { ok: false, message: '无法完整读取或校验数据，请保留现有文件并检查其他备份。' }
  }
}
