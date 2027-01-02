import { describe, it, expect } from 'vitest'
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
    replies: [],
    ...fields,
  }
}

function reply(body, decision = null) {
  return { id: body.length, author: 'marcus-w', body, decision }
}

const FINDINGS = [
  finding(1, { severity: 'major', title: 'The scroll is restored before the list has rendered' }),
  finding(2, {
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

function rowOf(title) {
  return screen.getByRole('heading', { level: 3, name: title }).closest('li')
}

describe('PullRequestFindings', () => {
  it('counts as answered only the fixed and declined findings, and draws how each was answered', () => {
    render(<PullRequestFindings findings={FINDINGS} now={NOW} />)

    expect(screen.getByRole('heading', { level: 2, name: '3 of 5 findings answered' })).toBeInTheDocument()
    expect(
      screen.getByRole('img', { name: '2 fixed, 1 declined, 1 closed without an answer, 1 without an answer' })
    ).toBeInTheDocument()
  })

  it('shows each finding with its severity, where it is, what happened in its thread and its answer in words', () => {
    render(<PullRequestFindings findings={FINDINGS} now={NOW} />)

    const first = rowOf('The scroll is restored before the list has rendered')

    expect(within(first).getByText('major')).toHaveClass('badge--warning')
    expect(first).toHaveTextContent('src/cart/file-1.js:11Bug')
    expect(within(first).getByText(`Nobody has answered since yesterday at ${formatClock(POSTED_AT)}`)).toHaveClass(
      'pull-request-findings__warning'
    )
    expect(first).toHaveTextContent(/No answer$/)
    expect(rowOf('Finding number 2')).toHaveTextContent(
      'Good catch, the test scrolls to the end now. Checked by Soporti in 8c1f2abFixed'
    )
    expect(rowOf('Finding number 3')).toHaveTextContent('StandardsThere is no token for this yet.Declined')
    expect(rowOf('Finding number 4')).toHaveTextContent('Done in 5e0d7c3. Not checked by Soporti yetFixed')
    expect(rowOf('Finding number 5')).toHaveTextContent('Looking into it.Closed without an answer')
  })

  it('keeps the findings closed without an answer under No answer, so the three tabs add up to All', async () => {
    render(<PullRequestFindings findings={FINDINGS} now={NOW} />)

    const tabs = screen.getByRole('group', { name: 'Filter the findings' })

    expect(
      within(tabs)
        .getAllByRole('button')
        .map(tab => tab.textContent)
    ).toEqual(['All 5', 'No answer 2', 'Fixed 2', 'Declined 1'])
    expect(within(tabs).getByRole('button', { name: 'All 5' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(within(tabs).getByRole('button', { name: 'No answer 2' }))

    expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
      'The scroll is restored before the list has rendered',
      'Finding number 5',
    ])

    await userEvent.click(within(tabs).getByRole('button', { name: 'Fixed 2' }))

    expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
      'Finding number 2',
      'Finding number 4',
    ])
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
        now={NOW}
      />
    )

    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Escape <b>the name</b> before it reaches <img src=x onerror=alert(1)>',
      })
    ).toBeInTheDocument()
    expect(screen.getByText('Fixed with <script>alert(1)</script> removed.')).toBeInTheDocument()
    expect(document.querySelector('b, script, img')).toBeNull()
  })

  it('says so when the tab picked has no finding', async () => {
    render(<PullRequestFindings findings={[finding(1, { state: 'fixed', fixedCheckedSha: CHECKED_SHA })]} now={NOW} />)

    await userEvent.click(screen.getByRole('button', { name: 'Declined 0' }))

    expect(screen.getByText('No finding in this tab.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: '1 of 1 finding answered' })).toBeInTheDocument()
  })
})
