import ReactMarkdown from 'react-markdown'
import { phone } from './mobile'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import { useApp } from './app'
export default function Markdown({ text, canLeave }: { text: string; canLeave: () => boolean }) {
  const { items, edit, space } = useApp()
  return (
    <article className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          img: ({ src, alt }) =>
            typeof src === 'string' && src.startsWith('/api/' + space + '/file/') ? (
              phone ? (
                <i>图片保存在电脑 · {alt}</i>
              ) : (
                <img src={src} alt={alt} />
              )
            ) : (
              <i>外部图片已阻止 · {alt}</i>
            ),
          a: ({ href, children }) => {
            if (href?.startsWith('#record-')) {
              const i = items.find((i) => i.id === href.slice(8) && !i.deleted)
              return (
                <button type="button" disabled={!i} onClick={() => i && canLeave() && edit(i)}>
                  {children}
                </button>
              )
            }
            return /^https?:\/\//.test(href || '') ? (
              phone ? (
                <span>
                  {children}（{href}）
                </span>
              ) : (
                <a href={href} target="_blank" rel="noreferrer">
                  {children}
                </a>
              )
            ) : (
              <span>{children}</span>
            )
          },
        }}
      >
        {text.replace(
          /\[\[([^\[\]\n]+)\]\]/g,
          (_, name) =>
            '[' +
            name +
            '](#record-' +
            (items.find((i) => !i.deleted && i.title === name)?.id || '') +
            ')',
        )}
      </ReactMarkdown>
    </article>
  )
}
