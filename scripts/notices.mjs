import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const read = (path) => readFileSync(path, 'utf8').trim()
const license = read('LICENSE')
const { packages } = JSON.parse(read('package-lock.json'))
const notices = [
  '自留地通用版 · MySpace Community\n\n' + license,
  '第三方依赖保留各自许可。下列清单覆盖锁文件中的运行时依赖，部分仅供特定平台使用。Windows 运行时的完整声明见安装目录 Node-LICENSE.txt。',
  'ical.js 2.2.1 (MPL-2.0), unmodified. Source and license: https://registry.npmjs.org/ical.js/-/ical.js-2.2.1.tgz\nhttps://github.com/kewisch/ical.js/tree/v2.2.1',
]
const missing = {
  eastasianwidth: 'Masaki Komagata',
  'remark-math': 'Junyoung Choi',
  'rehype-katex': 'Junyoung Choi',
}
const included = new Set()
for (const [path, pkg] of Object.entries(packages)) {
  if (!path || pkg.dev || path === 'node_modules/node-win-x64') continue
  const name = path.split('node_modules/').pop()
  const id = name + '@' + pkg.version
  if (included.has(id)) continue
  const installed = JSON.parse(read(join(path, 'package.json')))
  if (installed.version !== pkg.version) throw Error('依赖版本与锁文件不符，请运行 npm ci')
  const files = readdirSync(path)
    .filter((f) => /^(licen[cs]e|notice|copying|copyright)/i.test(f))
    .sort()
  let text = files.map((f) => read(join(path, f))).join('\n\n')
  if (!text && name === 'isarray')
    text = read(join(path, 'README.md'))
      .split('Copyright (c)')
      .slice(-1)
      .map((t) => 'Copyright (c)' + t.replaceAll('&lt;', '<').replaceAll('&gt;', '>'))
      .join('')
  if (!text && pkg.license === 'MIT' && Object.hasOwn(missing, name))
    text = license.replace(/^Copyright .*$/m, 'Copyright (c) ' + missing[name])
  if (!text || text.includes('\uFFFD')) throw Error('缺少可读的许可证 ' + id)
  notices.push(id + ' · ' + pkg.license + '\n\n' + text)
  included.add(id)
}
mkdirSync('.local', { recursive: true })
writeFileSync('.local/notices.txt', notices.join('\n\n---------------------------------\n\n') + '\n')
console.log('已整理第三方许可', included.size)
