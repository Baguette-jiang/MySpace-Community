import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, LockKeyhole, Sparkles, Trash2 } from 'lucide-react'
import { useApp } from './app'
import { Modal } from './ui'
import { phone } from './mobile'
import { apiKeySchema, chatEndpoint, keyError, providerSchema, type Profile } from '../shared/assistant'
import { applyProfile, forgetProfile, remembered } from './assistantClient'

export function AssistantConfig({
  profile,
  apply,
  close,
  hasConversation,
}: {
  profile?: Profile
  hasConversation: boolean
  apply: (value?: Profile) => void
  close: () => void
}) {
  const { api, open } = useApp()
  const [base, setBase] = useState(profile?.base || '')
  const [model, setModel] = useState(profile?.model || '')
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(remembered(profile))
  const [error, fail] = useState('')
  const [saving, setSaving] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const provider = providerSchema.safeParse({ base, model })
  const same =
    profile && provider.success && chatEndpoint(provider.data.base) === chatEndpoint(profile.base)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    if (!provider.success) return fail(provider.error.issues[0].message)
    const unchanged = !key && same && profile
    const raw = apiKeySchema.safeParse(key)
    if (!unchanged && !raw.success)
      return fail(
        profile && !same
          ? '接口地址已更改，请为新地址重新填写 API Key。'
          : '请填写 API Key，不要加 Bearer 或空格。',
      )
    if (raw.success && (base.includes(raw.data) || model.includes(raw.data)))
      return fail('请只在密钥栏里填写 API Key。')
    const config: Profile = unchanged
      ? { ...unchanged, ...provider.data }
      : { ...provider.data, key: key.trim() }
    if (
      hasConversation &&
      (!same || config.model !== profile?.model) &&
      !confirm('更换模型或接口会清空当前对话和草稿，保留输入框文字。继续？')
    )
      return
    setSaving(true)
    fail('')
    const controller = new AbortController()
    pending.current = controller
    try {
      const saved = await applyProfile(api, config, remember, controller.signal)
      if (!controller.signal.aborted) apply(saved)
    } catch {
      if (!controller.signal.aborted) fail(keyError)
    } finally {
      setSaving(false)
    }
  }
  function forget() {
    if (!confirm('清除这台设备的 AI 配置和当前对话？已保存的记录会保留。')) return
    try {
      forgetProfile()
      apply(undefined)
    } catch {
      fail('未能清除配置，请检查本地存储权限。')
    }
  }

  return (
    <Modal title="AI 助手 · 连接模型" onClose={close}>
      <form className="dialog-scroll ai-config" autoComplete="off" noValidate onSubmit={submit}>
        <div className="ai-intro">
          <span className="ai-mark">
            <Sparkles />
          </span>
          <div>
            <h3>连接自己的模型服务</h3>
            <p>使用兼容 Chat Completions 的接口。自行填写以下三项。离线记录无需配置。</p>
          </div>
        </div>
        <label>
          接口地址 · Base URL
          <input
            data-focus
            type="url"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            maxLength={512}
            placeholder="https://api.example.com/v1"
            value={base}
            onChange={(e) => setBase(e.target.value)}
          />
        </label>
        <small className="ai-endpoint">
          {provider.success
            ? '请求地址　' + chatEndpoint(provider.data.base)
            : '保留服务商给的路径，也可以填写以 /chat/completions 结尾的完整地址。'}
        </small>
        <label>
          模型 ID
          <input
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            maxLength={160}
            placeholder="复制服务商模型列表里的准确名称"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </label>
        <label>
          密钥 · API Key
          <input
            type="password"
            autoComplete="new-password"
            maxLength={2048}
            placeholder={same ? '已配置，留空继续使用' : '只粘贴密钥，不加 Bearer'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <div>
          <label className="ai-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            在此设备记住配置
          </label>
          <small>
            {remember
              ? '密钥用 ' +
                (phone ? 'Android Keystore' : 'Windows 当前用户凭据') +
                ' 加密保护，接口和模型名保存在本机。'
              : '仅本次打开有效，刷新或重启后需要重新填写。'}
          </small>
        </div>
        <div className="ai-notice">
          <LockKeyhole />
          点击联网发送后，你的消息和所选上下文才会发往该地址。密钥不随记录同步或备份。
        </div>
        {error && (
          <p className="urgent" role="alert">
            {error}
          </p>
        )}
        <div className="ai-actions">
          {profile ? (
            <button type="button" className="link danger" disabled={saving} onClick={forget}>
              <Trash2 />
              清除配置
            </button>
          ) : (
            <button type="button" className="link" onClick={() => open('capture')}>
              先离线记录
            </button>
          )}
          <span className="grow" />
          <button type="submit" className="primary" disabled={saving}>
            {saving ? '正在配置…' : '进入对话'}
            <ArrowRight />
          </button>
        </div>
      </form>
    </Modal>
  )
}
