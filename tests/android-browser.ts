import { expect, type Page } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { unzipSync } from 'fflate'

export async function androidBrowser(m: Page, errors: string[]) {
  // Intercept the Android WebView origin locally. Read packaged bytes when the APK matches this build.
  const url = 'https://appassets.androidplatform.net/index.html'
  const apk =
    'release/MySpace-Community-' +
    JSON.parse(readFileSync('package.json', 'utf8')).version +
    '-android.apk'
  const archive = existsSync(apk) ? unzipSync(readFileSync(apk)) : undefined
  const bundled =
    archive && Buffer.from(archive['assets/index.html']).equals(readFileSync('dist/index.html'))
  if (process.env.MYSPACE_TEST_APK === '1') expect(bundled).toBe(true)
  const csp = readFileSync('android/src/MainActivity.java', 'utf8').match(
    /"Content-Security-Policy","([^"]+)"/,
  )![1]
  await m.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url())
    if (
      origin !== new URL(url).origin ||
      !/^\/(assets\/)?[a-zA-Z0-9_.-]+$/.test(pathname) ||
      pathname.includes('..')
    ) {
      errors.push('unexpected WebView resource')
      return route.abort()
    }
    const mime: Record<string, string> = {
      js: 'application/javascript',
      html: 'text/html',
      css: 'text/css',
      svg: 'image/svg+xml',
      woff2: 'font/woff2',
      woff: 'font/woff',
    }
    const raw = bundled ? archive['assets' + pathname] : readFileSync('dist' + pathname)
    return route.fulfill({
      body: Buffer.from(raw),
      contentType: mime[pathname.split('.').pop()!] || 'application/octet-stream',
      headers: {
        'Content-Security-Policy': csp,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  })
  m.on('request', (r) => {
    if (r.url().includes('/api/')) errors.push('unexpected desktop call')
  })
  return url
}
