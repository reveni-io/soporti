import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import BentoSection from './BentoSection.jsx'

const VIDEO_SOURCES_RE = /say what to show, or paste a pull request or a story/i

describe('BentoSection', () => {
  it('presents what an answer can turn into', () => {
    const { container } = render(<BentoSection />)

    expect(container.querySelector('section')).toHaveAttribute('id', 'product')
    expect(screen.getByRole('heading', { level: 2, name: /when the answer is a deliverable/i })).toBeInTheDocument()
  })

  it('mentions pull requests among the deliverables', () => {
    render(<BentoSection />)

    expect(screen.getByText(/draft pull requests for the small fixes/i)).toBeInTheDocument()
  })

  it('shows one card per capability, with the bigger demos spanning two columns and the app closing the grid', () => {
    const { container } = render(<BentoSection />)

    const titles = screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)
    expect(titles).toEqual([
      'Reports, runbooks and dashboards',
      'Describe a job once',
      'Your playbooks as /commands',
      'Ask for a chart, keep a live dashboard',
      'Ask for the fix, get a draft pull request',
      'Product videos from one sentence',
      'Specialists behind one assistant',
      'Soporti in your dock and in your pocket',
    ])
    expect(container.querySelectorAll('.lp-bento-card--wide')).toHaveLength(4)
    const landscapeCards = container.querySelectorAll('.lp-bento-card--landscape')
    expect(landscapeCards).toHaveLength(2)
    expect(landscapeCards[1]).toHaveTextContent(/install it on desktop or phone/i)
  })

  it('says how long and in which shape a video can be', () => {
    render(<BentoSection />)

    expect(screen.getByText(/makes a video of 5 to 90 seconds, wide, square or tall/i)).toBeInTheDocument()
  })

  it('says a video can read a script for each scene aloud', () => {
    render(<BentoSection />)

    expect(screen.getByText(/a voiceover that reads a script for each scene/i)).toBeInTheDocument()
  })

  it('says the storyboard of a video can be fixed by hand', () => {
    render(<BentoSection />)

    expect(
      screen.getByText(/a storyboard you can fix by hand, scene by scene, voiceover included/i)
    ).toBeInTheDocument()
  })

  it('says a video can start from a sentence, a pull request or a story', () => {
    render(<BentoSection />)

    expect(screen.getByText(VIDEO_SOURCES_RE)).toBeInTheDocument()
  })

  it('says a bot can hand work to another one', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Describe a job once' }).closest('article')
    expect(card).toHaveTextContent(/mention another bot with @ to hand it the work or run one of its routines/i)
    expect(card.querySelector('.lp-bots-tile')).toHaveTextContent('Sent #4821 to @Payments')
  })

  it('says a bot saves how you want a task done as a skill of its own and follows it', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Describe a job once' }).closest('article')
    expect(card).toHaveTextContent(/correct it once and it saves how you want it done as a skill of its own/i)
    expect(card.querySelector('.lp-bots-tile')).toHaveTextContent('Used skill urgent-tickets')
  })

  it('says the skills a bot saved can be read and corrected on its skills page', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Describe a job once' }).closest('article')
    expect(card).toHaveTextContent(/a skill of its own, which you can read and correct on its skills page/i)
  })

  it('says a routine that names a skill of the bot with /, picked from a list, follows it on every run', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Describe a job once' }).closest('article')
    expect(card).toHaveTextContent(
      /a routine that names that skill with \/, picked from a list as you type, follows it/i
    )
  })

  it('says the skills a bot saved come first when you type / in its chat', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Your playbooks as /commands' }).closest('article')
    expect(card).toHaveTextContent(/in a bot’s chat it lists the skills that bot saved first/i)
  })

  it('says a video can be watched at once and takes the changes written meanwhile into the next version', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Product videos from one sentence' }).closest('article')

    expect(card).toHaveTextContent(/that you can watch at once/i)
    expect(card).toHaveTextContent(/changes you write while it is made go into the next version/i)
    expect(card).toHaveTextContent(/even a new line for the voice/i)
  })

  it('says a voiced video offers its subtitles as an .srt file', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Product videos from one sentence' }).closest('article')

    expect(card).toHaveTextContent(/with its subtitles as an \.srt file when the video has a voiceover/i)
  })

  it('says an instant of a video can be commented on and files attached to any message of its conversation', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Product videos from one sentence' }).closest('article')

    expect(card).toHaveTextContent(/pause it on any second to comment on that instant/i)
    expect(card).toHaveTextContent(/attach a logo, a screenshot or a document to any message in its conversation/i)
  })

  it('says the brief of a video can be fixed later and what saving it redoes', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Product videos from one sentence' }).closest('article')

    expect(card).toHaveTextContent(
      /fix its brief later, repos included, and it tells you first whether the storyboard is redone or only the next version changes/i
    )
  })

  it('says one button of the storyboard attaches a missing logo or adds the repo of a missing library', () => {
    render(<BentoSection />)

    const card = screen.getByRole('heading', { level: 3, name: 'Product videos from one sentence' }).closest('article')

    expect(card).toHaveTextContent(
      /when the storyboard misses a logo or a library, one button attaches the file or adds its repo/i
    )
  })

  it('gives pull requests a full row of their own, from the request to the draft and its CI', () => {
    render(<BentoSection />)

    const card = screen
      .getByRole('heading', { level: 3, name: 'Ask for the fix, get a draft pull request' })
      .closest('article')
    expect(card).toHaveClass('lp-bento-card--wide', 'lp-bento-card--landscape')
    expect(card).toHaveTextContent(/never runs your code: CI checks it and a person merges it/i)
    expect(card.querySelector('[data-icon="pull-request"]')).toBeInTheDocument()
    expect(card.querySelector('.lp-pr-tile')).toHaveTextContent('Draft · #312')
  })

  it('follows the pointer with the spotlight of every card', () => {
    const { container } = render(<BentoSection />)
    const card = container.querySelector('[data-spotlight]')
    card.getBoundingClientRect = () => ({ left: 10, top: 20 })

    fireEvent.pointerMove(container.querySelector('.lp-bento'), { clientX: 110, clientY: 70 })

    expect(card.style.getPropertyValue('--spot-x')).toBe('100px')
    expect(card.style.getPropertyValue('--spot-y')).toBe('50px')
  })

  it('closes with the everyday details', () => {
    render(<BentoSection />)

    expect(screen.getByRole('list', { name: 'Everyday details' })).toBeInTheDocument()
  })
})
