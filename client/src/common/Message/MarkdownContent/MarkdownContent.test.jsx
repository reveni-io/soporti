import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MarkdownContent from './MarkdownContent.jsx'

describe('MarkdownContent', () => {
  it('holds back text appended while it is the active part until the stream ends', () => {
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})

    const { rerender } = render(<MarkdownContent content="Hello" isStreaming isActive token="tok" />)
    rerender(<MarkdownContent content="Hello world" isStreaming isActive token="tok" />)

    expect(screen.getByText('Hello')).toBeInTheDocument()

    rerender(<MarkdownContent content="Hello world" isStreaming={false} isActive={false} token="tok" />)

    expect(screen.getByText('Hello world')).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('renders markdown as html', () => {
    render(<MarkdownContent content={'# Title\n\nSome **bold** text.'} isStreaming={false} />)

    expect(screen.getByRole('heading', { name: 'Title' })).toBeInTheDocument()
    expect(screen.getByText('bold')).toBeInTheDocument()
  })

  it('renders github-flavoured tables', () => {
    render(<MarkdownContent content={'| a | b |\n| - | - |\n| 1 | 2 |'} isStreaming={false} />)

    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'a' })).toBeInTheDocument()
  })

  it('opens links in a new tab safely', () => {
    render(<MarkdownContent content="[docs](https://example.com)" isStreaming={false} />)

    const link = screen.getByRole('link', { name: 'docs' })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('shows an image from an untrusted host as a link and never loads it', () => {
    render(
      <MarkdownContent
        content={
          '![orders](https://attacker.example/p.png?d=ada%40example.com)\n\n![](http://figma-alpha-api.s3.us-west-2.amazonaws.com/x.png)'
        }
        isStreaming={false}
      />
    )

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'orders' })).toHaveAttribute(
      'href',
      'https://attacker.example/p.png?d=ada%40example.com'
    )
    expect(
      screen.getByRole('link', { name: 'http://figma-alpha-api.s3.us-west-2.amazonaws.com/x.png' })
    ).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('shows an untrusted image inside a link as plain text of that single link', () => {
    const { container } = render(
      <MarkdownContent content="[![logo](https://attacker.example/x.png)](https://example.com)" isStreaming={false} />
    )

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'logo' })).toHaveAttribute('href', 'https://example.com')
    expect(container.querySelector('a a')).toBeNull()
  })

  it('displays a figma render inline', () => {
    const src = 'https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/frame.png'

    render(<MarkdownContent content={`![Checkout frame](${src})`} isStreaming={false} />)

    expect(screen.getByRole('img', { name: 'Checkout frame' })).toHaveAttribute('src', src)
  })

  it('routes fenced code through the code block', () => {
    render(<MarkdownContent content={'```sql\nSELECT 1\n```'} isStreaming={false} />)

    expect(screen.getByText('sql')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument()
  })

  it('fences a bare mermaid diagram before rendering it', () => {
    const { container } = render(<MarkdownContent content={'flowchart TD\n  A --> B'} isStreaming token="tok" />)

    expect(container.querySelector('.mermaid-skeleton')).toBeInTheDocument()
  })

  it('keeps a rendered diagram mounted when re-rendered with the same content', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ svg: '<svg><text>Diagram</text></svg>' }),
    })
    const content = '```mermaid\nflowchart TD\n  A --> B\n```'

    const { container, rerender } = render(<MarkdownContent content={content} isStreaming={false} token="tok" />)
    await waitFor(() => expect(container.querySelector('svg')).toBeTruthy())
    const diagram = container.querySelector('.mermaid-diagram')

    rerender(<MarkdownContent content={content} isStreaming={false} token="tok" />)

    expect(container.querySelector('.mermaid-diagram')).toBe(diagram)
    expect(global.fetch).toHaveBeenCalledTimes(1)

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/mermaid/render')
    expect(options.method).toBe('POST')
    expect(options.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(options.body)).toEqual({ chart: 'flowchart TD\n  A --> B' })
  })

  it('keeps a rendered chart mounted when re-rendered with the same content', () => {
    const content = '```chart\n{"type":"bar","data":[{"name":"a","value":1}]}\n```'

    const { container, rerender } = render(<MarkdownContent content={content} isStreaming={false} token="tok" />)
    const chart = container.querySelector('.chart-block')

    rerender(<MarkdownContent content={content} isStreaming={false} token="tok" />)

    expect(container.querySelector('.chart-block')).toBe(chart)
  })

  it('marks a link that is one of the cited sources', async () => {
    const citations = [
      { url: 'https://notion.so/refunds', title: 'Refund policy', host: 'notion.so', source: 'notion' },
    ]
    const onSelectCitation = vi.fn()
    render(
      <MarkdownContent
        content="See [the policy](https://notion.so/refunds) for details."
        isStreaming={false}
        citations={citations}
        onSelectCitation={onSelectCitation}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Source 1: notion.so' }))

    expect(screen.getByRole('link', { name: 'the policy' })).toBeInTheDocument()
    expect(onSelectCitation).toHaveBeenCalledWith('https://notion.so/refunds')
  })

  it('leaves a link that is not a cited source unmarked', () => {
    render(
      <MarkdownContent
        content="See [the policy](https://notion.so/refunds)."
        isStreaming={false}
        citations={[]}
        onSelectCitation={vi.fn()}
      />
    )

    expect(screen.getByRole('link', { name: 'the policy' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps a rendered diagram mounted when a new citation lands', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ svg: '<svg><text>Diagram</text></svg>' }),
    })
    const content = '```mermaid\nflowchart TD\n  A --> B\n```'
    const first = [{ url: 'https://notion.so/a', title: 'A', host: 'notion.so', source: 'notion' }]
    const second = [...first, { url: 'https://sentry.io/issues/1', title: 'B', host: 'sentry.io', source: 'sentry' }]

    const { container, rerender } = render(
      <MarkdownContent content={content} isStreaming={false} token="tok" citations={first} />
    )
    await waitFor(() => expect(container.querySelector('svg')).toBeTruthy())
    const diagram = container.querySelector('.mermaid-diagram')

    rerender(<MarkdownContent content={content} isStreaming={false} token="tok" citations={second} />)

    expect(container.querySelector('.mermaid-diagram')).toBe(diagram)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})
