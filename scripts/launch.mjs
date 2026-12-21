import { spawn } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
const port = Number(process.env.MYSPACE_COMMUNITY_PORT || 4329)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('MYSPACE_COMMUNITY_PORT 端口无效')
const url = 'http://127.0.0.1:' + port
async function ready() {
  try {
    const res = await fetch(url + '/api/health', {
      redirect: 'error',
      signal: AbortSignal.timeout(1000),
    })
    return res.ok && (await res.json()).app === 'myspace-community'
  } catch {
    return false
  }
}
if (!(await ready())) {
  await import('../server/main.ts')
  for (let n = 0; n < 50 && !(await ready()); n++) await wait(200)
}
if (!(await ready())) throw Error('启动失败，请检查端口和数据目录权限')
console.log('自留地通用版 · 源码运行 · 浏览器访问 ' + url + '   保留此窗口，按 Ctrl+C 关闭服务。')
if (process.platform === 'win32' && process.env.MYSPACE_NO_BROWSER !== '1') {
  const child = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true })
  child.on('error', () => console.warn('请手动访问 ' + url))
  child.unref()
}
