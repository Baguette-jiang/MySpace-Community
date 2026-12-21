import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  CalendarDays,
  CircleStop,
  Inbox,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  MessageSquarePlus,
  Settings2,
  Sparkles,
} from 'lucide-react'
import {
  chatEndpoint,
  localClock,
  payload,
  type Answer,
  type Draft,
  type Profile,
} from '../shared/assistant'
import { type Item, make } from '../shared/model'
import { useApp } from './app'
import { IconButton, Modal } from './ui'
import { AssistantConfig } from './AssistantConfig'
import { AssistantDrafts } from './AssistantDrafts'
import { ask, loadProfile } from './assistantClient'

const examples = [
  { icon: CalendarDays, text: '明天下午三点到四点，讨论下月计划' },
  { icon: Lightbulb, text: '记个想法，把旅行照片做成每月合集' },
  { icon: ListChecks, text: '周五前归还图书，周六上午十点去图书馆' },
]
type Turn = { input: string; answer: Answer }

export function Assistant({ settings }: { settings: boolean }) {
  const { api, save, busy, open } = useApp()
  const [profile, setProfile] = useState<Profile | undefined>(loadProfile)
  const [config, configure] = useState(settings || !profile)
  const [back, allowBack] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [include, setInclude] = useState(true)
  const [text, write] = useState('')
  const [error, fail] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [sending, setSending] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const request = useRef<AbortController | null>(null)
  const history = include ? turns.slice(-3) : []
  const latest = turns.at(-1)
  const tokens = latest?.answer.tokens
  const changed = latest && JSON.stringify(drafts) !== JSON.stringify(latest.answer.drafts)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!config && scroll.current) {
      const last = scroll.current.querySelector<HTMLElement>('.ai-turn:last-of-type')
      scroll.current.scrollTop = last?.offsetTop || 0
    }
  }, [turns, config])

  function close() {
    if (busy) return
    if (text.trim() || drafts.length) {
      if (!confirm('关闭会清空对话和未保存的内容，确定关闭？')) return
    }
    open(null)
  }
  function reset() {
    if ((text.trim() || drafts.length) && !confirm('清空当前对话和未保存的草稿？')) return
    setTurns([])
    setDrafts([])
    fail('')
    write('')
    setInclude(true)
    input.current?.focus()
  }
  function apply(value?: Profile) {
    if (!value) return open(null)
    if (
      profile &&
      (chatEndpoint(profile.base) !== chatEndpoint(value.base) || value.model !== profile.model)
    ) {
      // An existing conversation must never follow the user to a different provider.
      setTurns([])
      setDrafts([])
      setInclude(true)
    }
    setProfile(value)
    configure(false)
    fail('')
  }
  async function send() {
    if (request.current || busy || !profile || !text.trim()) return
    if (
      changed &&
      drafts.length &&
      !confirm('再次发送会替换你修改过的草稿，仅发送原对话，不包含手动修改。继续？')
    )
      return
    const message = text.trim()
    const controller = new AbortController()
    request.current = controller
    setSending(true)
    fail('')
    try {
      const answer = await ask(
        api,
        { profile, input: message, history, ...localClock() },
        controller.signal,
      )
      if (controller.signal.aborted) return
      setTurns([...turns, { input: message, answer }])
      setDrafts(answer.drafts)
      write('')
    } catch (e) {
      if (!controller.signal.aborted)
        fail(
          e instanceof Error && e.name === 'Error' ? e.message : '本机请求失败，请检查应用连接后重试。',
        )
    } finally {
      if (request.current === controller) {
        setSending(false)
        request.current = null
      }
    }
  }
  function cancel() {
    request.current?.abort()
    fail('已停止等待。已发送的请求仍可能计入额度。')
  }
  async function commit(items: Item[], original = false) {
    if (busy || sending || !items.length) return
    if (!original && text.trim() && !confirm('只保存已核对的草稿，并放弃输入框里的文字？')) return
    if (
      await save(
        { items },
        items.length === 1 && items[0].kind === 'inbox'
          ? '已收入收件箱'
          : '已保存 ' + items.length + ' 条记录',
        true,
      )
    )
      open(null)
  }
  function receive() {
    const value = text.trim()
    if (!value || (drafts.length && !confirm('仅保存输入框原文到收件箱，并放弃未保存的草稿？'))) return
    void commit(
      [
        make('inbox', value.slice(0, 100).split('\n')[0], {
          body: value.length > 100 || value.includes('\n') ? value : '',
        }),
      ],
      true,
    )
  }

  if (config || !profile)
    return (
      <AssistantConfig
        profile={profile}
        hasConversation={!!latest}
        apply={apply}
        close={back ? () => configure(false) : close}
      />
    )

  const endpoint = chatEndpoint(profile.base)
  const disabled = busy || sending
  return (
    <Modal title="AI 助手" onClose={close}>
      <div className="ai-bar">
        <Sparkles />
        <div className="grow">
          <b>{profile.model}</b>
          <small>{new URL(endpoint).host}</small>
        </div>
        <IconButton label="新对话" disabled={disabled} onClick={reset}>
          <MessageSquarePlus />
        </IconButton>
        <IconButton
          label="AI 设置"
          disabled={disabled}
          onClick={() => {
            allowBack(true)
            configure(true)
          }}
        >
          <Settings2 />
        </IconButton>
      </div>
      <div ref={scroll} className="dialog-scroll ai-scroll">
        {!latest && !sending && (
          <div className="ai-welcome">
            <h2>今天想记点什么？</h2>
            <p>说说想法，或者一次安排几件事。草稿可以修改，确认后才保存。</p>
            {examples.map(({ icon: Icon, text: example }) => (
              <button
                key={example}
                disabled={busy}
                onClick={() => {
                  write(example)
                  fail('')
                  input.current?.focus()
                }}
              >
                <Icon />
                {example}
              </button>
            ))}
          </div>
        )}
        {turns.map(({ input, answer }, index) => (
          <article key={index} className="ai-turn">
            <p className="ai-message">{input}</p>
            <p className="ai-response">
              <Sparkles />
              {answer.reply}
            </p>
            {index !== turns.length - 1 && answer.drafts.length > 0 && (
              <small>上一轮草稿 · {answer.drafts.map((d) => d.title).join('、')}</small>
            )}
          </article>
        ))}
        {drafts.length > 0 && (
          <AssistantDrafts
            key={turns.length}
            drafts={drafts}
            update={setDrafts}
            disabled={disabled}
            commit={commit}
          />
        )}
        {latest && !drafts.length && latest.answer.drafts.length > 0 && (
          <button className="link" disabled={disabled} onClick={() => setDrafts(latest.answer.drafts)}>
            恢复这轮草稿
          </button>
        )}
        {latest &&
          !drafts.length &&
          !latest.answer.drafts.length &&
          latest.answer.reply.length <= 4000 && (
            <button
              className="link"
              disabled={disabled}
              onClick={() =>
                setDrafts([
                  {
                    kind: 'note',
                    title: latest.input.slice(0, 50),
                    body: latest.answer.reply,
                    date: '',
                    time: '',
                    endDate: '',
                    endTime: '',
                  },
                ])
              }
            >
              将回复整理为笔记草稿
            </button>
          )}
        {sending && (
          <p className="ai-loading" role="status">
            <LoaderCircle className="spin" />
            正在等模型回复…
          </p>
        )}
        <div role="status" className="ai-sr">
          {!sending && latest ? latest.answer.reply + '，' + drafts.length + ' 条待确认草稿' : ''}
        </div>
      </div>
      <div className="ai-compose">
        {error && (
          <p className="urgent" role="alert">
            {error}
          </p>
        )}
        <div className="ai-actions ai-hint">
          {latest ? (
            <label className="ai-check">
              <input
                type="checkbox"
                checked={include}
                disabled={disabled}
                onChange={(e) => setInclude(e.target.checked)}
              />
              附上最近 {Math.min(3, turns.length)} 轮
            </label>
          ) : (
            <small>不读取已有记录，关闭即清空对话</small>
          )}
          <span className="grow" />
          {tokens !== undefined && <small>上轮 {tokens} tokens</small>}
        </div>
        <textarea
          data-focus
          ref={input}
          rows={2}
          aria-label="发给 AI 的消息"
          autoComplete="off"
          maxLength={2400}
          readOnly={disabled}
          value={text}
          onChange={(e) => {
            write(e.target.value)
            fail('')
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send()
            }
          }}
          placeholder={
            drafts.length ? '继续补充，例如「改到下午四点」' : '输入消息，或选上面的一句试试…'
          }
        />
        <details className="ai-preview">
          <summary>查看发送内容</summary>
          <small>
            只发给 {endpoint}
            。包含本地时间和整理说明，不含手动修改。可能消耗接口额度，关闭后清空本机对话。
          </small>
          <pre>
            {payload({ profile, input: text.trim(), history, ...localClock() })
              .messages.map((m) => m.content)
              .join('\n\n')}
          </pre>
        </details>
        <div className="ai-actions">
          {text.trim() && !sending ? (
            <button className="link" disabled={busy} onClick={receive}>
              <Inbox />
              原文收件
            </button>
          ) : (
            <small>
              {sending
                ? '请稍候'
                : matchMedia('(pointer:coarse)').matches
                  ? '关闭后清空对话'
                  : 'Ctrl + Enter 发送'}
            </small>
          )}
          <span className="grow" />
          {sending ? (
            <button className="secondary" onClick={cancel}>
              <CircleStop />
              停止等待
            </button>
          ) : (
            <button className="primary" onClick={send} disabled={!text.trim() || busy}>
              <ArrowUp />
              联网发送
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
