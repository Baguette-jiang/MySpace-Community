import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
const local = resolve('node_modules/node-win-x64/bin/node.exe')
const exe = existsSync(local) ? local : process.execPath
if (!existsSync(local) && Number(process.versions.node.split('.')[0]) < 24) {
  console.error('请安装项目依赖或使用 Node.js 24+')
  process.exit(1)
}
const child = spawn(exe, process.argv.slice(2), { stdio: 'inherit' })
child.on('error', (e) => {
  console.error(e)
  process.exitCode = 1
})
child.on('exit', (c) => {
  process.exitCode = c ?? 1
})
