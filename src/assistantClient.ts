import {
  AssistantError,
  chatEndpoint,
  chatSchema,
  deviceProfile,
  keyError,
  parseReply,
  payload,
  resultSchema,
  type ChatRequest,
  type Profile,
} from '../shared/assistant'
import type { Controller } from './app'
import { assistantCall, phone } from './mobile'

const storageKey = 'main-assistant-v1'
let temporary: Profile | undefined

export function remembered(profile?: Profile) {
  return !!profile && 'sealed' in profile && profile !== temporary
}

export function loadProfile() {
  if (temporary) return temporary
  try {
    const result = deviceProfile
      .strict()
      .safeParse(JSON.parse(localStorage.getItem(storageKey) || 'null'))
    return result.success ? result.data : undefined
  } catch {
    return undefined
  }
}

export function forgetProfile() {
  temporary = undefined
  localStorage.removeItem(storageKey)
}

export async function applyProfile(
  api: Controller['api'],
  config: Profile,
  remember: boolean,
  signal: AbortSignal,
) {
  if (!remember) {
    forgetProfile()
    temporary = config
    return config
  }
  const { base, model } = config
  const sealed =
    'sealed' in config
      ? config.sealed
      : phone
        ? await assistantCall(
            (bridge, id) => bridge.protectAI!(id, chatEndpoint(base), config.key),
            signal,
          )
        : (await api<{ sealed: string }>('assistant/protect', config, signal)).sealed
  signal.throwIfAborted()
  const stored = deviceProfile.safeParse({ v: 1, base, model, sealed })
  if (!stored.success) throw new AssistantError(keyError)
  localStorage.setItem(storageKey, JSON.stringify(stored.data))
  temporary = undefined
  return stored.data
}

export async function ask(api: Controller['api'], req: ChatRequest, signal: AbortSignal) {
  const data = chatSchema.parse(req)
  if (!phone) return resultSchema.parse(await api('assistant', data, signal))
  const p = data.profile
  const raw = await assistantCall(
    (bridge, id) =>
      bridge.chatAI!(
        id,
        chatEndpoint(p.base),
        'sealed' in p ? p.sealed : p.key,
        'sealed' in p,
        JSON.stringify(payload(data)),
      ),
    signal,
  )
  return parseReply(raw)
}
