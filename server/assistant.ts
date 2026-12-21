import { execFile } from 'node:child_process'
import { join } from 'node:path'
import {
  AssistantError,
  apiKeySchema,
  chatEndpoint,
  chatSchema,
  keyError,
  parseReply,
  payload,
  sealedSchema,
  sessionProfile,
  sizeError,
  statusMessage,
} from '../shared/assistant.ts'

// Only the operation name is interpolated. Key material and endpoint travel over stdin.
async function windowsKey(op: 'Protect' | 'Unprotect', endpoint: string, value: string) {
  if (process.platform !== 'win32' || !process.env.SystemRoot) throw new AssistantError(keyError)
  const path = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$binding=[Convert]::FromBase64String([Console]::ReadLine())',
    '$data=[Convert]::FromBase64String([Console]::ReadLine())',
    '$result=[Security.Cryptography.ProtectedData]::' +
      op +
      '($data,$binding,[Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Write([Convert]::ToBase64String($result))',
  ].join(';')
  const binding = Buffer.from('MySpaceCommunity/assistant/v1:' + endpoint).toString('base64')
  const data = op === 'Protect' ? Buffer.from(value).toString('base64') : value
  return new Promise<string>((resolve, reject) => {
    const fail = () => reject(new AssistantError(keyError))
    const child = execFile(
      path,
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 10000, maxBuffer: 16384 },
      (error, out) => {
        if (error || !out) return fail()
        const checked =
          op === 'Protect'
            ? sealedSchema.safeParse(out)
            : apiKeySchema.safeParse(Buffer.from(out, 'base64').toString())
        if (!checked.success) return fail()
        resolve(checked.data)
      },
    )
    child.stdin?.on('error', fail)
    child.stdin?.end(binding + '\n' + data + '\n')
  })
}

export async function protectProfile(body: unknown) {
  const profile = sessionProfile.strict().safeParse(body)
  if (!profile.success) throw new AssistantError('请核对地址、模型 ID 和 API Key。')
  const { base, key } = profile.data
  return { sealed: await windowsKey('Protect', chatEndpoint(base), key) }
}

async function readReply(res: Response) {
  if (!res.ok || !res.body) {
    await res.body?.cancel()
    throw new AssistantError(statusMessage(res.status))
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 512 * 1024) {
      await reader.cancel()
      throw new AssistantError(sizeError)
    }
    chunks.push(value)
  }
  return parseReply(Buffer.concat(chunks).toString())
}

export async function chat(body: unknown, disconnect: AbortSignal, send = fetch) {
  const parsed = chatSchema.safeParse(body)
  if (!parsed.success) throw new AssistantError('请检查模型配置或清空对话后重试。')
  const { profile } = parsed.data
  const endpoint = chatEndpoint(profile.base)
  const key = 'key' in profile ? profile.key : await windowsKey('Unprotect', endpoint, profile.sealed)
  const timeout = AbortSignal.timeout(60000)
  const signal = AbortSignal.any([disconnect, timeout])
  try {
    signal.throwIfAborted()
    const res = await send(endpoint, {
      method: 'POST',
      redirect: 'manual',
      cache: 'no-store',
      credentials: 'omit',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload(parsed.data)),
    })
    return await readReply(res)
  } catch (error) {
    if (error instanceof AssistantError) throw error
    throw new AssistantError(statusMessage(timeout.aborted ? 408 : 0))
  }
}
