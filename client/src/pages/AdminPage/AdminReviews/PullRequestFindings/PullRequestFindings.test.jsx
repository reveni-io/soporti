import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatClock } from '../review-time.js'
import PullRequestFindings from './PullRequestFindings.jsx'

const NOW = new Date(2027, 0, 2, 12)
const POSTED_AT = new Date(2027, 0, 1, 10, 13)
const CHECKED_SHA = '8c1f2ab94e0d7c3b21a6'

function finding(id, fields) {
  return {
    id,
    severity: 'minor',
    category: 'bug',
    path: `src/cart/file-${id}.js`,
    line: 10 + id,
    title: `Finding number ${id}`,
    state: 'unanswered',
    postedAt: POSTED_AT,
    fixedCheckedSha: null,
    checks: [],
    replies: [],
    ...fields,
  }
}

function reply(body, decision = null) {
  return { id: body.length, author: 'marcus-w', body, decision }
}

const PULL_REQUEST = { repoFullName: 'acme/shop', prNumber: 1284 }
const FIRST_TITLE = 'The scroll is restored before the list has rendered'
const FIRST_BODY = 'The drawer reads the height while the items are still loading.'

const FINDINGS = [
  finding(1, { severity: 'major', title: FIRST_TITLE, body: FIRST_BODY }),
  finding(2, {
    body: 'The list renders after the scroll is restored.',
    category: 'tests',
    state: 'fixed',
    fixedCheckedSha: CHECKED_SHA,
    replies: [reply('Good catch, the test scrolls to the end now.', 'fixed')],
  }),
  finding(3, {
    category: 'standards',
    state: 'declined',
    replies: [reply('There is no token for this yet.', 'declined')],
  }),
  finding(4, { state: 'fixed', replies: [reply('Done in 5e0d7c3.', 'fixed')] }),
  finding(5, { severity: 'nit', state: 'closed_unanswered', replies: [reply('Looking into it.')] }),
]

function stubNarrowScreen() {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} })
}

afterEach(() => {
  vi.restoreAllMocks()
})

function findingButton(title) {
  return screen.getByRole('button', { name: title })
}

describe('PullRequestFindings', () => {
  it('counts as answered only the fixed and declined findings, and draws how each was answered', () => {
    render(<PullRequestFindings findings={FINDINGS} pullRequest={PULL_REQUEST} now={NOW} />)

    expect(screen.getByRole('heading', { level: 2, name: '3 of 5 findings answered' })).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: '2 fixed, 1 declined, 1 closed without an answer, 1 without an answer' })
    ).toBeInTheDocument()
  })

  it('names each finding by its title and tells its severity, where it is, its thread and its answer in words', () => {
    render(<PullRequestFindings findings={FINDINGS} pullRequest={PULL_REQUEST} now={NOW} />)

    expect(within(findingButton(FIRST_TITLE)).getByText('major')).toHaveClass('badge--warning')
    expect(findingButton(FIRST_TITLE)).toHaveAccessibleDescription(
      `major src/cart/file-1.js:11 Bug Nobody has answered since yesterday at ${formatClock(POSTED_AT)} No answer`
    )
    expect(within(findingButton(FIRST_TITLE)).getByText(/^Nobody has answered since/)).toHaveClass(
      'pull-request-findings__warning'
    )
    expect(findingButton('Finding number 2')).toHaveAccessibleDescription(
      'minor src/cart/file-2.js:12 Tests Good catch, the test scrolls to the end now. Checked by Soporti in 8c1f2ab Fixed'
    )
    expect(findingButton('Finding number 3')).toHaveAccessibleDescription(
      'minor src/cart/file-3.js:13 Standards There is no token for this yet. Declined'
    )
    expect(findingButton('Finding number 4')).toHaveAccessibleDescription(
      'minor src/cart/file-4.js:14 Bug Done in 5e0d7c3. Not checked by Soporti yet Fixed'
    )
    expect(findingButton('Finding number 5')).toHaveAccessibleDescription(
      'nit src/cart/file-5.js:15 Bug Looking into it. Closed without an answer'
    )
  })

  it('keeps the findings closed without an answer under No answer, so the three tabs add up to All', async () => {
    render(<PullRequestFindings findings={FINDINGS} pullRequest={PULL_REQUEST} now={NOW} />)

    const tabs = screen.getByRole('group', { name: 'Filter the findings' })

    expect(
      within(tabs)
        .getAllByRole('button')
        .map(tab => tab.textContent)
    ).toEqual(['All 5', 'No answer 2', 'Fixed 2', 'Declined 1'])
    expect(within(tabs).getByRole('button', { name: 'All 5' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(tabs).getByRole('button', { name: 'No answer 2' }))

    const unanswered = screen.getAllByRole('heading', { level: 3 })

    expect(unanswered).toHaveLength(2)
    expect(unanswered[0]).toHaveAccessibleName(FIRST_TITLE)
    expect(unanswered[1]).toHaveAccessibleName('Finding number 5')

    await userEvent.click(within(tabs).getByRole('button', { name: 'Fixed 2' }))

    const fixed = screen.getAllByRole('heading', { level: 3 })

    expect(fixed).toHaveLength(2)
    expect(fixed[0]).toHaveAccessibleName('Finding number 2')
    expect(fixed[1]).toHaveAccessibleName('Finding number 4')
  })

  it('shows the html inside a title or a reply as text', () => {
    render(
      <PullRequestFindings
        findings={[
          finding(1, {
            title: 'Escape <b>the name</b> before it reaches <img src=x onerror=alert(1)>',
            replies: [reply('Fixed with <script>alert(1)</script> removed.')],
          }),
        ]}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Escape <b>the name</b> before it reaches <img src=x onerror=alert(1)>',
      })
    ).toBeInTheDocument()
    expect(screen.getAllByText('Fixed with <script>alert(1)</script> removed.')).toHaveLength(2)
    expect(document.querySelector('b, script, img')).toBeNull()
  })

  it('says so when the tab picked has no finding', async () => {
    render(
      <PullRequestFindings
        findings={[finding(1, { state: 'fixed', fixedCheckedSha: CHECKED_SHA })]}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Declined 0' }))

    expect(screen.getByText('No finding in this tab.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '1 of 1 finding answered' })).toBeInTheDocument()
  })

  it('opens the first finding, and opens or closes any other from the keyboard or the mouse', async () => {
    render(<PullRequestFindings findings={FINDINGS} pullRequest={PULL_REQUEST} now={NOW} />)

    expect(findingButton(FIRST_TITLE)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(FIRST_BODY)).toBeInTheDocument()
    expect(findingButton('Finding number 2')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('The list renders after the scroll is restored.')).not.toBeInTheDocument()

    findingButton('Finding number 2').focus()

    await userEvent.keyboard('{Enter}')

    expect(findingButton('Finding number 2')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('The list renders after the scroll is restored.')).toBeInTheDocument()

    await userEvent.click(findingButton(FIRST_TITLE))

    expect(findingButton(FIRST_TITLE)).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(FIRST_BODY)).not.toBeInTheDocument()
    expect(findingButton('Finding number 2')).toHaveAttribute('aria-expanded', 'true')
  })

  it('points each open finding to the part of the page it opened', () => {
    render(<PullRequestFindings findings={FINDINGS} pullRequest={PULL_REQUEST} now={NOW} />)

    const opened = document.getElementById(findingButton(FIRST_TITLE).getAttribute('aria-controls'))

    expect(opened).toHaveTextContent(FIRST_BODY)
    expect(findingButton('Finding number 2')).not.toHaveAttribute('aria-controls')
  })

  it('on a phone, opens no finding in place and asks to show the one picked on its own screen', async () => {
    stubNarrowScreen()

    const onShowFinding = vi.fn()

    render(
      <PullRequestFindings findings={FINDINGS} pullRequest={PULL_REQUEST} now={NOW} onShowFinding={onShowFinding} />
    )

    expect(screen.queryByText(FIRST_BODY)).not.toBeInTheDocument()
    expect(findingButton(FIRST_TITLE)).not.toHaveAttribute('aria-expanded')

    await userEvent.click(findingButton('Finding number 2'))

    expect(onShowFinding).toHaveBeenCalledTimes(1)
    expect(onShowFinding).toHaveBeenCalledWith(2)
    expect(screen.queryByText('The list renders after the scroll is restored.')).not.toBeInTheDocument()
  })

  it('puts the focus back on the finding the reader came back from', () => {
    stubNarrowScreen()

    const onReturned = vi.fn()

    render(
      <PullRequestFindings
        findings={FINDINGS}
        pullRequest={PULL_REQUEST}
        now={NOW}
        returnId={3}
        onShowFinding={vi.fn()}
        onReturned={onReturned}
      />
    )

    expect(findingButton('Finding number 3')).toHaveFocus()
    expect(onReturned).toHaveBeenCalledTimes(1)
    expect(onReturned).toHaveBeenCalledWith()
  })
})
