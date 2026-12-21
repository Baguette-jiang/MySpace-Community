import { DatabaseSync } from 'node:sqlite'
import {
  mkdirSync,
  existsSync,
  readdirSync,
  lstatSync,
  statfsSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { cleanupChoices, cleanRequest, type Health, type Inspection } from '../shared/backups.ts'
import { inspect } from './inspection.ts'
import { resolve, join } from 'node:path'
import { z } from 'zod'
import {
  defaults,
  changeSchema,
  recordSchema,
  attachmentSchema,
  prefSchema,
  timerSchema,
  localDate,
  nowISO,
  type Item,
  type State,
  type Space,
  type Attachment,
  type Upload,
  type SystemInfo,
} from '../shared/model.ts'
import { sample } from './demo.ts'

export class ClientError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
const maxSize = 25 * 1024 * 1024
const validName = /^(?:auto|manual|before)-\d{4}-\d{2}-\d{2}-\d{13}-[a-f0-9]{8}\.sqlite$/
const metadata = z.object({
  space: z.enum(['main', 'demo']),
  workspace: z.string().uuid().optional(),
  rev: z.number().int().nonnegative(),
  prefs: prefSchema,
  timer: timerSchema.nullable(),
})
const migrations = [
  `
 CREATE TABLE meta(id INTEGER PRIMARY KEY CHECK(id=1),doc TEXT NOT NULL CHECK(json_valid(doc))) STRICT;
 CREATE TABLE records(id TEXT PRIMARY KEY,kind TEXT NOT NULL,doc TEXT NOT NULL CHECK(json_valid(doc))) STRICT;
 CREATE INDEX by_kind ON records(kind);
 CREATE TABLE attachments(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES records(id),name TEXT NOT NULL,type TEXT NOT NULL,bytes BLOB NOT NULL) STRICT;
 CREATE INDEX by_owner ON attachments(owner);
`,
  `
 CREATE TABLE revisions(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES records(id),saved TEXT NOT NULL,doc TEXT NOT NULL CHECK(json_valid(doc))) STRICT;
 CREATE INDEX by_revision_owner ON revisions(owner,saved);
`,
]
function transaction<T>(db: DatabaseSync, work: () => T) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
function version(db: DatabaseSync) {
  return Number(db.prepare('PRAGMA user_version').get()?.user_version)
}
function meta(db: DatabaseSync) {
  return metadata.parse(JSON.parse(String(db.prepare('SELECT doc FROM meta WHERE id=1').get()?.doc)))
}
function decode(doc: unknown): Item {
  return JSON.parse(String(doc), (key, value) =>
    key.endsWith('Cents') && typeof value === 'number' ? String(value) : value,
  )
}
function rows(db: DatabaseSync) {
  return db
    .prepare('SELECT doc FROM records ORDER BY rowid')
    .all()
    .map((r) => decode(r.doc))
}
function put(db: DatabaseSync, items: Item[]) {
  const q = db.prepare(
    'INSERT INTO records(id,kind,doc) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,doc=excluded.doc',
  )
  for (const item of items)
    q.run(
      item.id,
      item.kind,
      JSON.stringify(item, (key, value) =>
        key.endsWith('Cents') && value !== '' ? Number(value) : value,
      ),
    )
}
function saveFile(db: DatabaseSync, f: Omit<Upload, 'bytes'>, buf: Uint8Array) {
  if (buf.length > maxSize) throw new ClientError('单个附件上限为 25 MB')
  if (!db.prepare('SELECT id FROM records WHERE id=?').get(f.owner))
    throw new ClientError('附件缺少关联记录')
  db.prepare('INSERT INTO attachments VALUES(?,?,?,?,?)').run(f.id, f.owner, f.name, f.type, buf)
}
export class Workspace {
  db: DatabaseSync
  space: Space
  file: string
  dir: string
  constructor(
    space: Space,
    root = process.env.MYSPACE_COMMUNITY_DATA || 'community-data',
    backups = process.env.MYSPACE_COMMUNITY_BACKUPS || 'community-backups',
  ) {
    this.space = space
    this.dir = resolve(backups, space)
    this.file = resolve(root, space + '.sqlite')
    mkdirSync(root, { recursive: true })
    mkdirSync(this.dir, { recursive: true })
    this.db = new DatabaseSync(this.file)
    const db = this.db
    db.exec(
      'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF;',
    )
    const old = version(db)
    if (old > migrations.length) throw new Error('数据库版本较新，无法打开')
    // Check the format before migrating a database supplied by the user.
    if (
      old > 0 &&
      !metadata.safeParse(JSON.parse(String(db.prepare('SELECT doc FROM meta WHERE id=1').get()?.doc)))
        .success
    ) {
      db.close()
      throw new ClientError('请使用通用版的数据库，原文件已保留。')
    }
    if (old > 0 && old < migrations.length) this.backup('before')
    transaction(db, () => {
      for (let i = old; i < migrations.length; i++) {
        db.exec(migrations[i])
        db.exec('PRAGMA user_version=' + (i + 1))
      }
      if (old === 0) {
        db.prepare('INSERT INTO meta VALUES(1,?)').run(
          JSON.stringify({
            space,
            rev: 0,
            prefs:
              space === 'demo'
                ? { ...defaults, nav: defaults.nav.map((n) => ({ ...n, hidden: false })) }
                : defaults,
            timer: null,
          }),
        )
        if (space === 'demo')
          put(
            db,
            sample().map((i) => recordSchema.parse(i)),
          )
      }
    })
    if (meta(db).space !== space) throw new Error('当前空间与数据库不匹配')
    this.daily()
  }
  state(): State {
    const { rev, prefs, timer } = meta(this.db)
    return {
      items: rows(this.db),
      rev,
      prefs,
      timer,
      files: this.db
        .prepare('SELECT id,owner,name,type,length(bytes) AS size FROM attachments')
        .all() as Attachment[],
    }
  }
  // The optional sync identity is first allocated when the user opens pairing.
  syncIdentity() {
    if (this.space !== 'main') throw new ClientError('演示空间不参与同步', 403)
    return transaction(this.db, () => {
      const current = meta(this.db)
      if (current.workspace) return current.workspace
      const id = crypto.randomUUID()
      this.db.prepare("UPDATE meta SET doc=json_set(doc,'$.workspace',?) WHERE id=1").run(id)
      return id
    })
  }
  change(raw: unknown) {
    const c = changeSchema.parse(raw)
    this.daily()
    transaction(this.db, () => {
      const m = meta(this.db)
      if (c.rev !== m.rev) throw new ClientError('其他页面已更新数据，请刷新确认后再保存', 409)
      const stamp = nowISO()
      const find = this.db.prepare('SELECT doc FROM records WHERE id=?')
      const archive = this.db.prepare('INSERT INTO revisions VALUES(?,?,?,?)')
      for (const item of c.items || []) {
        if (item.kind === 'entry' && item.status === '转账') {
          for (const key of [item.fields.account, item.fields.to]) {
            const row = find.get(key)
            if (
              !c.items?.some((r) => r.id === key && r.kind === 'account') &&
              (!row || decode(row.doc).kind !== 'account')
            )
              throw new ClientError('找不到转账账户')
          }
        }
        if (
          ![
            'thesis',
            'chapter',
            'writing',
            'paper',
            'legal',
            'note',
            'journal',
            'work',
            'review',
          ].includes(item.kind)
        )
          continue
        const row = find.get(item.id)
        if (!row) continue
        const old = decode(row.doc)
        if (
          old.title !== item.title ||
          old.body !== item.body ||
          JSON.stringify(old.fields) !== JSON.stringify(item.fields)
        ) {
          archive.run(crypto.randomUUID(), old.id, stamp, String(row.doc))
        }
      }
      put(
        this.db,
        (c.items || []).map((i) => ({ ...i, updated: stamp })),
      )
      for (const f of c.files || []) saveFile(this.db, f, Buffer.from(f.bytes, 'base64'))
      this.db.prepare('UPDATE meta SET doc=? WHERE id=1').run(
        JSON.stringify({
          ...m,
          rev: m.rev + 1,
          prefs: c.prefs ?? m.prefs,
          timer: c.timer === undefined ? m.timer : c.timer,
        }),
      )
    })
    return this.state()
  }
  history(owner: string, revision: string | null = null) {
    z.string().uuid().parse(owner)
    if (!revision)
      return this.db
        .prepare(
          "SELECT id,saved,json_extract(doc,'$.title') AS title FROM revisions WHERE owner=? ORDER BY saved DESC",
        )
        .all(owner)
    const row = this.db
      .prepare('SELECT doc FROM revisions WHERE owner=? AND id=?')
      .get(owner, z.string().uuid().parse(revision))
    if (!row) throw new ClientError('找不到历史版本', 404)
    return decode(row.doc)
  }
  fileById(id: string) {
    return this.db.prepare('SELECT * FROM attachments WHERE id=?').get(z.string().uuid().parse(id))
  }
  info(): SystemInfo {
    let available: number | null = null
    try {
      const disk = statfsSync(this.dir)
      available = disk.bavail * disk.bsize
    } catch {}
    return {
      available,
      autoError: this.autoError,
      db: this.file,
      backup: this.dir,
      snapshots: this.snapshotNames()
        .map((name) => {
          const s = lstatSync(join(this.dir, name))
          return { name, size: s.size, created: s.mtime.toISOString() }
        })
        .sort((a, b) => b.created.localeCompare(a.created)),
    }
  }
  lastAuto = ''
  private autoError = ''
  private snapshotNames() {
    return readdirSync(this.dir).filter(
      (f) => validName.test(f) && lstatSync(join(this.dir, f)).isFile(),
    )
  }
  private inspectSnapshot(name: string): Inspection {
    let copy: DatabaseSync | undefined
    try {
      copy = new DatabaseSync(this.snapshot(name), { readOnly: true, allowExtension: false })
      copy.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
      return inspect(copy, this.space, meta, decode, migrations.length)
    } catch {
      return { ok: false, message: '无法打开这份备份，请检查文件及访问权限。' }
    } finally {
      copy?.close()
    }
  }
  health(): Health {
    const database = inspect(this.db, this.space, meta, decode, migrations.length)
    const name = this.info().snapshots[0]?.name || ''
    const backup = name ? this.inspectSnapshot(name) : { ok: false, message: '还没有可检查的备份' }
    return { database, backup, at: nowISO(), name }
  }
  clean(raw: unknown) {
    const { names } = cleanRequest.parse(raw)
    const info = this.info()
    const allowed = new Set(cleanupChoices(info.snapshots).map((s) => s.name))
    if (new Set(names).size !== names.length || names.some((n) => !allowed.has(n)))
      throw new ClientError('备份列表已变化或包含受保护的备份，请刷新后重试。', 409)
    const newest = info.snapshots.find((s) => s.name.startsWith('auto-'))
    if (!newest || !this.inspectSnapshot(newest.name).ok)
      throw new ClientError('最近自动备份未通过检查，已停止清理。')
    for (const n of names) unlinkSync(this.snapshot(n))
    return this.info()
  }
  daily() {
    const today = localDate()
    if (this.lastAuto === today) return
    try {
      if (!this.snapshotNames().some((name) => name.startsWith('auto-' + today))) this.backup('auto')
      this.lastAuto = today
      this.autoError = ''
    } catch {
      this.autoError = '自动备份未完成，请检查可用空间和备份目录权限。'
    }
  }
  backup(mode: 'manual' | 'auto' | 'before' = 'manual') {
    const name = [mode, localDate(), Date.now(), crypto.randomUUID().slice(0, 8)].join('-') + '.sqlite'
    const target = join(this.dir, name)
    const tmp = target + '.part'
    try {
      this.db.prepare('VACUUM INTO ?').run(tmp)
      renameSync(tmp, target)
      return name
    } finally {
      if (existsSync(tmp)) unlinkSync(tmp)
    }
  }
  snapshot(name: string) {
    if (
      typeof name !== 'string' ||
      !validName.test(name) ||
      !existsSync(join(this.dir, name)) ||
      !lstatSync(join(this.dir, name)).isFile()
    )
      throw new ClientError('未找到备份', 404)
    return join(this.dir, name)
  }
  restore(path: string, rev: number) {
    const current = meta(this.db)
    if (rev !== current.rev) throw new ClientError('数据已有变化，请刷新后重试', 409)
    let source: DatabaseSync | undefined
    try {
      source = new DatabaseSync(path, { readOnly: true, allowExtension: false })
      source.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON')
      const sourceVersion = version(source)
      if (
        sourceVersion < 1 ||
        sourceVersion > migrations.length ||
        source.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok'
      )
        throw new ClientError('备份损坏或版本不匹配')
      if (
        source
          .prepare(
            "SELECT name FROM sqlite_schema WHERE type IN ('view','trigger') OR sql LIKE 'CREATE VIRTUAL%'",
          )
          .get()
      )
        throw new ClientError('备份结构无效')
      if (
        !metadata.safeParse(
          JSON.parse(String(source.prepare('SELECT doc FROM meta WHERE id=1').get()?.doc)),
        ).success
      )
        throw new ClientError('这不是有效的通用版备份，当前记录未改变。')
      const m = meta(source)
      if (m.space !== this.space) throw new ClientError('禁止跨空间恢复，请检查正式和演示空间')
      const items = rows(source).map((r) => recordSchema.parse(r))
      const files = source.prepare('SELECT id,owner,name,type,bytes FROM attachments')
      this.backup('before')
      transaction(this.db, () => {
        this.db.exec('DELETE FROM revisions; DELETE FROM attachments; DELETE FROM records;')
        put(this.db, items)
        if (source && sourceVersion >= 2) {
          const insert = this.db.prepare('INSERT INTO revisions VALUES(?,?,?,?)')
          for (const r of source.prepare('SELECT id,owner,saved,doc FROM revisions').iterate()) {
            const prior = recordSchema.parse(decode(r.doc))
            if (prior.id !== r.owner) throw new ClientError('备份中的历史版本无效')
            insert.run(
              z.string().uuid().parse(r.id),
              prior.id,
              z.iso.datetime().parse(r.saved),
              JSON.stringify(prior),
            )
          }
        }
        for (const file of files.iterate()) {
          const f = attachmentSchema.omit({ bytes: true }).parse(file)
          if (!(file.bytes instanceof Uint8Array)) throw new ClientError('附件不完整')
          saveFile(this.db, f, file.bytes)
        }
        this.db
          .prepare('UPDATE meta SET doc=? WHERE id=1')
          .run(
            JSON.stringify({ ...m, workspace: current.workspace ?? m.workspace, rev: current.rev + 1 }),
          )
      })
      return this.state()
    } catch (e) {
      if (e instanceof ClientError) throw e
      throw new ClientError('恢复失败，请检查备份格式与完整性。当前数据未改动。')
    } finally {
      source?.close()
    }
  }
  close() {
    this.db.close()
  }
}
