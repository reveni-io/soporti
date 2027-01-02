import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { formatClock } from '../review-time.js'
import FindingDetail from './FindingDetail.jsx'

const NOW = new Date(2027, 0, 2, 12)
const REPLIED_AT = new Date(2027, 0, 1, 10, 31)
const CHECKED_AT = new Date(2027, 0, 2, 9, 17)
const LATER_AT = new Date(2027, 0, 2, 10, 5)
const PULL_REQUEST = { repoFullName: 'acme/shop', prNumber: 1284 }
const CHECKED_SHA = '8c1f2ab94e0d7c3b21a6'

function finding(fields) {
  return {
    id: 7,
    title: 'The scroll is restored before the list has rendered',
    body: null,
    suggestion: null,
    state: 'unanswered',
    checks: [],
    replies: [],
    githubCommentId: null,
    fixedCheckedSha: null,
    fixedCheckedAt: null,
    ...fields,
  }
}

function reply(fields) {
  return { id: 1, author: 'marcus-w', body: 'Good catch.', createdAt: REPLIED_AT, decision: null, ...fields }
}

describe('FindingDetail', () => {
  it('renders the explanation as markdown and the html inside it as text', () => {
    render(
      <FindingDetail
        id="detail"
        finding={finding({ body: 'The height is read **too early**. <img src="x" onerror="alert(1)">' })}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    expect(screen.getByText('too early').tagName).toBe('STRONG')
    expect(screen.getByText(/<img src="x" onerror="alert\(1\)">/)).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('shows only the lines the suggested change adds, each marked with a plus', () => {
    render(
      <FindingDetail
        id="detail"
        finding={finding({ suggestion: 'useLayoutEffect(() => {\n  list.scrollTop = saved\n}, [items])\n' })}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    expect(screen.getByRole('heading', { level: 4, name: 'Suggested change' })).toBeInTheDocument()
    expect(screen.getByText('The lines it proposes to write:')).toBeInTheDocument()
    expect(screen.getAllByText(/^\+ /).map(line => line.textContent)).toEqual([
      '+ useLayoutEffect(() => {',
      '+   list.scrollTop = saved',
      '+ }, [items])',
    ])
  })

  it('tells how each check before posting went, in words, and what it could not settle', () => {
    render(
      <FindingDetail
        id="detail"
        finding={finding({
          checks: [
            { focus: 'call-path', verdict: 'confirmed', checked: true, evidence: 'The effect runs before the rows.' },
            { focus: 'reproduction', verdict: 'downgraded', checked: false, evidence: 'Only with slow data.' },
            { focus: 'refutation', verdict: 'confirmed', checked: true, evidence: 'Nothing delays the restore.' },
          ],
        })}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    const checks = within(screen.getByRole('list')).getAllByRole('listitem')

    expect(screen.getByRole('heading', { level: 4, name: 'Checked three times before posting' })).toBeInTheDocument()
    expect(checks.map(check => check.textContent)).toEqual([
      'Follows the calls. The effect runs before the rows. Confirmed.',
      'Tries to reproduce it. Only with slow data. Confirmed, as less severe. Part of it could not be settled from the code.',
      'Tries to prove it wrong. Nothing delays the restore. Confirmed.',
    ])
  })

  it('leaves out the sections it has nothing for, as in a review recovered from github', () => {
    render(<FindingDetail id="detail" finding={finding({ state: 'fixed' })} pullRequest={PULL_REQUEST} now={NOW} />)

    expect(screen.getAllByRole('heading', { level: 4 }).map(heading => heading.textContent)).toEqual(['Conversation'])
    expect(screen.queryByText(/No answers/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('says the thread is silent, and whether it is still open', () => {
    const { rerender } = render(
      <FindingDetail id="detail" finding={finding({})} pullRequest={PULL_REQUEST} now={NOW} />
    )

    expect(screen.getByText('No answers yet. The thread is still open on GitHub.')).toBeInTheDocument()

    rerender(
      <FindingDetail
        id="detail"
        finding={finding({ state: 'closed_unanswered' })}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    expect(screen.getByText('No answers. The thread was closed on GitHub.')).toBeInTheDocument()
  })

  it('shows who said what and when, a decline and then the fix Soporti checked, and links the thread', () => {
    render(
      <FindingDetail
        id="detail"
        finding={finding({
          state: 'fixed',
          githubCommentId: 9001,
          fixedCheckedSha: CHECKED_SHA,
          fixedCheckedAt: CHECKED_AT,
          replies: [
            reply({ id: 1, body: 'There is no token for this yet.', decision: 'declined' }),
            reply({ id: 2, author: 'dana-reed', body: 'We can use `--sp4`.', createdAt: CHECKED_AT }),
          ],
        })}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    const conversation = screen.getByRole('heading', { level: 4, name: 'Conversation' }).parentElement

    expect(conversation).toHaveTextContent(
      [
        `Mmarcus-w yesterday at ${formatClock(REPLIED_AT)}There is no token for this yet.`,
        `Ddana-reed today at ${formatClock(CHECKED_AT)}We can use --sp4.`,
        `SSoporti today at ${formatClock(CHECKED_AT)}Addressed in commit 8c1f2ab. Thread closed.`,
      ].join('')
    )
    expect(screen.getByRole('link', { name: 'Open the thread on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/acme/shop/pull/1284#discussion_r9001'
    )
  })

  it('shows a reply that came after the fix was checked below the note of the check', () => {
    render(
      <FindingDetail
        id="detail"
        finding={finding({
          state: 'fixed',
          fixedCheckedSha: CHECKED_SHA,
          fixedCheckedAt: CHECKED_AT,
          replies: [reply({ id: 3, author: 'dana-reed', body: 'Thanks, it reads well now.', createdAt: LATER_AT })],
        })}
        pullRequest={PULL_REQUEST}
        now={NOW}
      />
    )

    const conversation = screen.getByRole('heading', { level: 4, name: 'Conversation' }).parentElement

    expect(conversation).toHaveTextContent(
      [
        `SSoporti today at ${formatClock(CHECKED_AT)}Addressed in commit 8c1f2ab. Thread closed.`,
        `Ddana-reed today at ${formatClock(LATER_AT)}Thanks, it reads well now.`,
      ].join('')
    )
  })
})
