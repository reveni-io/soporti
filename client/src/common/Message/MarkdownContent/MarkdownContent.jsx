import { createContext, useContext, useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import CodeBlock from '../CodeBlock/CodeBlock.jsx'
import CitationMarker from '../../Citations/CitationMarker/CitationMarker.jsx'
import { wrapMermaidBlocks } from '../wrap-mermaid-blocks.js'
import { useSmoothText } from '../../../hooks/useSmoothText/useSmoothText.js'

const REMARK_PLUGINS = [remarkGfm]
const NO_CITATIONS = []
const TRUSTED_IMAGE_HOSTS = new Set(['figma-alpha-api.s3.us-west-2.amazonaws.com'])
const InsideLinkContext = createContext(false)

export default function MarkdownContent({
  content,
  isStreaming,
  isActive,
  token,
  citations = NO_CITATIONS,
  onSelectCitation,
}) {
  const { text } = useSmoothText(content, isActive)

  const code = useMemo(
    () =>
      function MarkdownCode({ children, className }) {
        return (
          <CodeBlock className={className} isStreaming={isStreaming} token={token}>
            {children}
          </CodeBlock>
        )
      },
    [isStreaming, token]
  )

  const a = useMemo(
    () =>
      function MarkdownLink({ children, href, ...props }) {
        return (
          <>
            <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
              <InsideLinkContext.Provider value={true}>{children}</InsideLinkContext.Provider>
            </a>
            <CitationMarker citations={citations} url={href} onSelect={onSelectCitation} />
          </>
        )
      },
    [citations, onSelectCitation]
  )

  const components = useMemo(() => ({ code, a, img: MarkdownImage }), [code, a])
  const markdown = useMemo(() => wrapMermaidBlocks(text), [text])

  return (
    <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={components}>
      {markdown}
    </ReactMarkdown>
  )
}

function isTrustedImage(src) {
  try {
    const url = new URL(src)

    return url.protocol === 'https:' && TRUSTED_IMAGE_HOSTS.has(url.hostname)
  } catch {
    return false
  }
}

function MarkdownImage({ src, alt }) {
  const isInsideLink = useContext(InsideLinkContext)

  if (isTrustedImage(src)) return <img src={src} alt={alt} />
  if (isInsideLink) return <span>{alt || src}</span>

  return (
    <a href={src} target="_blank" rel="noopener noreferrer">
      {alt || src}
    </a>
  )
}
