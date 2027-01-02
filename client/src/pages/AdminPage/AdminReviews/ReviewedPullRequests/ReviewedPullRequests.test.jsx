import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { noFindingsFixture } from '../__fixtures__/review-list.js'
import ReviewedPullRequests from './ReviewedPullRequests.jsx'

const NOW = new Date('2027-01-01T12:00:00Z')
const NO_ACTIVITY = { running: [], waiting: [] }
const COUNTS = { open: 2, attention: 1, closed: 1, all: 3 }
const NO_SEVERITY = { critical: 0, major: 0, minor: 0, nit: 0 }
const REPOS = ['acme/shop', 'acme/web']

function filtersOn(tab, fields = {}) {
  return { tab, page: 1, query: '', repo: '', severity: '', ...fields }
}

function findingsOf({ bySeverity = {}, byAnswer = {}, inText = 0 }) {
  return {
    bySeverity: { ...noFindingsFixture.bySeverity, ...bySeverity },
    byAnswer: { ...noFindingsFixture.byAnswer, ...byAnswer },
    inText,
  }
}

function pullRequest(id, fields) {
  return {
    id,
    repoFullName: 'acme/shop',
    prNumber: 1200 + id,
    title: `Change number ${id}`,
    state: 'open',
    openedAt: '2026-12-31T12:00:00Z',
    mergedAt: null,
    closedAt: null,
    commitsSinceReview: 0,
    hasCommitsSinceReview: false,
    reviewsDone: 1,
    findings: noFindingsFixture,
    ...fields,
  }
}

function review(id, fields) {
  return { id, status: 'done', reason: null, approved: false, requestedAt: null, finishedAt: null, ...fields }
}

function listWith(pullRequests, fields = {}) {
  return { pullRequests, counts: COUNTS, total: pullRequests.length, page: 1, pageSize: 20, repos: REPOS, ...fields }
}

function rowOf(name) {
  return screen.getByRole('link', { name }).closest('tr')
}

function attentionOf(fields) {
  return {
    noticeAt: '2027-01-01T11:00:00Z',
    findings: 0,
    bySeverity: NO_SEVERITY,
    waitingSince: null,
    findingId: null,
    hasFailed: true,
    ...fields,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ReviewedPullRequests', () => {
  it('shows each pull request with a link to its page, where it is and the state of its review', () => {
    const pullRequests = [
      pullRequest(1, { review: review(31, { status: 'running' }) }),
      pullRequest(2, { review: review(32, { status: 'queued' }) }),
      pullRequest(3, {
        state: 'merged',
        mergedAt: '2027-01-01T09:00:00Z',
        reviewsDone: 2,
        commitsSinceReview: 3,
        hasCommitsSinceReview: true,
        review: review(33, { approved: true, finishedAt: '2027-01-01T08:00:00Z' }),
      }),
      pullRequest(4, { review: review(34, { finishedAt: '2027-01-01T11:00:00Z' }) }),
      pullRequest(5, {
        review: review(35, { status: 'failed', reason: 'github_unavailable', finishedAt: '2027-01-01T11:20:00Z' }),
      }),
      pullRequest(6, {
        state: 'closed',
        closedAt: '2027-01-01T11:30:00Z',
        review: review(36, { status: 'cancelled', reason: 'pr_closed', finishedAt: '2027-01-01T11:30:00Z' }),
      }),
    ]
    const activity = {
      running: [
        { reviewId: 31, kind: 'review_requested', step: 'checking', checksDone: 2, checksTotal: 5, passesDone: 9 },
      ],
      waiting: [{ reviewId: 32, position: 1, startsAt: '2027-01-01T11:58:00Z' }],
    }

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith(pullRequests)}
          activity={activity}
          now={NOW}
          filters={filtersOn('all')}
          shownTab="all"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Change number 1' })).toHaveAttribute(
      'href',
      '/admin/reviews/acme/shop/1201'
    )
    expect(rowOf('Change number 1')).toHaveTextContent('acme/shop#1201opened yesterday')
    expect(rowOf('Change number 1')).toHaveTextContent('Reviewing2 of 5 findings checked')
    expect(rowOf('Change number 2')).toHaveTextContent('QueuedNext in line')
    expect(rowOf('Change number 3')).toHaveTextContent('acme/shop#1203merged 3 h ago')
    expect(rowOf('Change number 3')).toHaveTextContent('Approved4 h ago, 2 reviews, 3 commits since')
    expect(rowOf('Change number 4')).toHaveTextContent('Reviewed1 h ago')
    expect(rowOf('Change number 5')).toHaveTextContent('Failed40 min agoGitHub did not answer')
    expect(rowOf('Change number 6')).toHaveTextContent('acme/shop#1206closed 30 min ago')
    expect(rowOf('Change number 6')).toHaveTextContent('Cancelled30 min agoThe pull request was closed before its turn')
  })

  it('shows the findings with a thread by severity, the most severe first, and how many were answered', () => {
    const answered = pullRequest(1, {
      review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }),
      findings: findingsOf({
        bySeverity: { major: 1, minor: 3 },
        byAnswer: { fixed: 2, declined: 1, unanswered: 1 },
        inText: 3,
      }),
    })
    const closedUnanswered = pullRequest(2, {
      review: review(32, { finishedAt: '2027-01-01T11:00:00Z' }),
      findings: findingsOf({ bySeverity: { critical: 1, minor: 1 }, byAnswer: { fixed: 1, closed_unanswered: 1 } }),
    })

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([answered, closedUnanswered])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onSelectSeverity={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const first = rowOf('Change number 1')
    const second = rowOf('Change number 2')

    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual([
      'Pull request',
      'Review',
      'Findings',
      'Answers',
    ])
    expect(within(first).getByText('1 major')).toHaveClass('badge--warning')
    expect(within(first).getByText('3 minor')).toHaveClass('badge')
    expect(first).toHaveTextContent('1 major3 minor3 of 4 answered')
    expect(within(first).getByRole('img', { name: '2 fixed, 1 declined, 1 without an answer' })).toBeInTheDocument()
    expect(within(second).getByText('1 critical')).toHaveClass('badge--critical')
    expect(second).toHaveTextContent('1 critical1 minor1 of 2 answered')
    expect(within(second).getByRole('img', { name: '1 fixed, 1 closed without an answer' })).toBeInTheDocument()
  })

  it('says None for a reviewed pull request with no finding at all, and nothing where there is nothing to count yet', () => {
    const clean = pullRequest(1, { review: review(31, { approved: true, finishedAt: '2027-01-01T11:00:00Z' }) })
    const onlyInText = pullRequest(2, {
      review: review(32, { finishedAt: '2027-01-01T11:00:00Z' }),
      findings: findingsOf({ inText: 2 }),
    })
    const firstRun = pullRequest(3, { reviewsDone: 0, review: review(33, { status: 'running' }) })

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([clean, onlyInText, firstRun])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onSelectSeverity={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const [, findings, answers] = within(rowOf('Change number 1')).getAllByRole('cell').slice(1)

    expect(findings).toHaveTextContent('None')
    expect(answers).toBeEmptyDOMElement()
    expect(within(rowOf('Change number 2')).getAllByRole('cell')[2]).toBeEmptyDOMElement()
    expect(within(rowOf('Change number 3')).getAllByRole('cell')[2]).toBeEmptyDOMElement()
    expect(screen.queryByText('0 of 0 answered')).not.toBeInTheDocument()
  })

  it('explains the colors of the answers below the rows, in words', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onSelectSeverity={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const key = screen.getByRole('list', { name: 'What the colors of the answers mean' })

    expect(
      within(key)
        .getAllByRole('listitem')
        .map(item => item.textContent)
    ).toEqual(['Fixed', 'Declined', 'Closed without an answer', 'No answer'])
  })

  it('reports the severity picked in the filters', async () => {
    const onSelectSeverity = vi.fn()

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open', { severity: 'major' })}
          shownTab="open"
          search=""
          isFiltered
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onSelectSeverity={onSelectSeverity}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const severity = screen.getByRole('combobox', { name: 'Severity' })

    expect(severity).toHaveValue('major')

    await userEvent.selectOptions(severity, 'With critical')

    expect(onSelectSeverity).toHaveBeenCalledTimes(1)
    expect(onSelectSeverity).toHaveBeenCalledWith('critical')
  })

  it('shows the count of every tab and reports the tab that was picked', async () => {
    const onSelectTab = vi.fn()

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={onSelectTab}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const tabs = screen.getByRole('group', { name: 'Which pull requests' })

    expect(
      within(tabs)
        .getAllByRole('button')
        .map(button => button.textContent)
    ).toEqual(['Open 2', 'Needs attention 1', 'Merged and closed 1', 'All 3'])
    expect(within(tabs).getByRole('button', { name: 'Open 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(tabs).getByRole('button', { name: 'All 3' })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(within(tabs).getByRole('button', { name: 'Merged and closed 1' }))

    expect(onSelectTab).toHaveBeenCalledTimes(1)
    expect(onSelectTab).toHaveBeenCalledWith('closed')
  })

  it('picks the tab from a list with the count of each on a narrow screen', async () => {
    const onSelectTab = vi.fn()

    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true, addEventListener() {}, removeEventListener() {} })

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={onSelectTab}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const picker = screen.getByRole('combobox', { name: 'Which pull requests' })

    expect(
      within(picker)
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['Open, 2', 'Needs attention, 1', 'Merged and closed, 1', 'All, 3'])
    expect(picker).toHaveValue('open')

    await userEvent.selectOptions(picker, 'Needs attention, 1')

    expect(onSelectTab).toHaveBeenCalledTimes(1)
    expect(onSelectTab).toHaveBeenCalledWith('attention')
  })

  it('tells why a pull request needs attention under its name and moves a failed review there from its review', async () => {
    const failed = { status: 'failed', reason: 'github_unavailable', finishedAt: '2027-01-01T11:20:00Z' }
    const findings = pullRequest(1, {
      review: review(31, { finishedAt: '2026-12-31T09:00:00Z' }),
      attention: attentionOf({
        findings: 1,
        bySeverity: { ...NO_SEVERITY, major: 1 },
        waitingSince: '2026-12-31T09:00:00Z',
        findingId: 91,
        hasFailed: false,
      }),
    })
    const failure = pullRequest(2, { review: review(32, failed), attention: attentionOf() })
    const both = pullRequest(3, {
      review: review(33, failed),
      attention: attentionOf({
        findings: 2,
        bySeverity: { ...NO_SEVERITY, minor: 2 },
        waitingSince: '2026-12-30T09:00:00Z',
        findingId: 95,
      }),
    })
    const onDismiss = vi.fn()

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([findings, failure, both])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('attention')}
          shownTab="attention"
          search=""
          isFiltered={false}
          isUpdating={false}
          isSending={false}
          onRetry={vi.fn()}
          onDismiss={onDismiss}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const [findingsCell] = within(rowOf('Change number 1')).getAllByRole('cell')
    const [failureCell, failureReview] = within(rowOf('Change number 2')).getAllByRole('cell')
    const [bothCell, bothReview] = within(rowOf('Change number 3')).getAllByRole('cell')

    expect(findingsCell).toHaveTextContent('A major finding has no answer since yesterday')
    expect(within(findingsCell).getByRole('link', { name: 'See the finding of acme/shop#1201' })).toHaveAttribute(
      'href',
      '/admin/reviews/acme/shop/1201?finding=91'
    )
    expect(failureCell).toHaveTextContent('GitHub did not answer')
    expect(within(failureCell).getByRole('button', { name: 'Try acme/shop#1202 again' })).toBeInTheDocument()
    expect(failureReview).toHaveTextContent('Failed40 min ago')
    expect(failureReview).not.toHaveTextContent('GitHub did not answer')
    expect(within(failureReview).queryByRole('button')).not.toBeInTheDocument()
    expect(bothCell).toHaveTextContent('2 minor findings have no answer for 2 days')
    expect(bothReview).toHaveTextContent('GitHub did not answer')
    expect(within(bothReview).getByRole('button', { name: 'Try acme/shop#1203 again' })).toBeInTheDocument()

    const dismiss = screen.getByRole('button', { name: 'Dismiss the notice of acme/shop#1202' })

    await userEvent.click(dismiss)

    expect(dismiss.closest('a')).toBeNull()
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledWith(failure)
  })

  it('says all is answered when no pull request needs attention', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([], { counts: { ...COUNTS, attention: 0 } })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('attention')}
          shownTab="attention"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(
      screen.getByText(
        (_, element) => {
          return (
            element.textContent === 'All answered. No finding has waited more than a day, and no review has failed.'
          )
        },
        { selector: 'p' }
      )
    ).toBeInTheDocument()
  })

  it('keeps the current rows on screen, marked as busy and without paging, while another tab or page loads', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })], {
            total: 45,
            page: 2,
          })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('closed')}
          shownTab="closed"
          search=""
          isFiltered={false}
          isUpdating
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('table').closest('[aria-busy]')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('link', { name: 'Change number 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('moves to the next page', async () => {
    const onPage = vi.fn()
    const pullRequests = [pullRequest(1, { review: review(31, { finishedAt: '2027-01-01T11:00:00Z' }) })]

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith(pullRequests, { total: 45 })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={onPage}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Next' }))

    expect(onPage).toHaveBeenCalledTimes(1)
    expect(onPage).toHaveBeenCalledWith(2)
  })

  it('says when the tab has no pull request', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([], { counts: { open: 0, closed: 4, all: 4 } })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByText('No open pull request has been reviewed.')).toBeInTheDocument()
  })

  it('keeps the empty sentence of the tab still shown while the picked one loads', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([], { counts: { open: 0, closed: 4, all: 4 } })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('closed')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByText('No open pull request has been reviewed.')).toBeInTheDocument()
    expect(screen.queryByText('No reviewed pull request has been merged or closed yet.')).not.toBeInTheDocument()
  })

  it('explains how to get a first review when there are none at all', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([], { counts: { open: 0, closed: 0, all: 0 } })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'No reviews yet' })).toBeInTheDocument()
    expect(
      screen.getByText('Request a review from the Soporti user on any pull request, or mention it in a comment.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Which pull requests' })).not.toBeInTheDocument()
  })

  it('says nothing matches the search, and keeps the filters on screen, when no row matches', () => {
    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([], { counts: { open: 0, closed: 0, all: 0 } })}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open', { query: 'nothing like this' })}
          shownTab="open"
          search="nothing like this"
          isUpdating={false}
          isFiltered
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByText('No pull request matches. Try another word or clear the filters.')).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Search pull requests' })).toHaveValue('nothing like this')
    expect(screen.queryByRole('heading', { name: 'No reviews yet' })).not.toBeInTheDocument()
  })

  it('offers to try a failed review again, outside the link of its row, only while its pull request is open', async () => {
    const failed = { status: 'failed', reason: 'model_unavailable', finishedAt: '2027-01-01T11:20:00Z' }
    const open = pullRequest(1, { review: review(31, failed) })
    const unknown = pullRequest(2, { state: null, review: review(32, failed) })
    const merged = pullRequest(3, { state: 'merged', mergedAt: '2027-01-01T11:30:00Z', review: review(33, failed) })
    const closed = pullRequest(4, { state: 'closed', closedAt: '2027-01-01T11:30:00Z', review: review(34, failed) })
    const reviewed = pullRequest(5, { review: review(35, { finishedAt: '2027-01-01T11:20:00Z' }) })
    const onRetry = vi.fn()

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([open, unknown, merged, closed, reviewed])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('all')}
          shownTab="all"
          search=""
          isFiltered={false}
          isUpdating={false}
          isSending={false}
          onRetry={onRetry}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    const tryAgain = screen.getByRole('button', { name: 'Try acme/shop#1201 again' })

    await userEvent.click(tryAgain)

    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(onRetry).toHaveBeenCalledWith(open)
    expect(tryAgain.closest('a')).toBeNull()
    expect(within(rowOf('Change number 2')).getByRole('button', { name: 'Try acme/shop#1202 again' })).toBeEnabled()
    expect(within(rowOf('Change number 3')).queryByRole('button')).not.toBeInTheDocument()
    expect(within(rowOf('Change number 4')).queryByRole('button')).not.toBeInTheDocument()
    expect(within(rowOf('Change number 5')).queryByRole('button')).not.toBeInTheDocument()
  })

  it('blocks trying again while another action is being sent', () => {
    const failed = review(31, { status: 'failed', reason: 'github_unavailable', finishedAt: '2027-01-01T11:20:00Z' })

    render(
      <MemoryRouter>
        <ReviewedPullRequests
          list={listWith([pullRequest(1, { review: failed })])}
          activity={NO_ACTIVITY}
          now={NOW}
          filters={filtersOn('open')}
          shownTab="open"
          search=""
          isFiltered={false}
          isUpdating={false}
          isSending
          onRetry={vi.fn()}
          onSelectTab={vi.fn()}
          onSearch={vi.fn()}
          onSelectRepo={vi.fn()}
          onPage={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('button', { name: 'Try acme/shop#1201 again' })).toBeDisabled()
  })
})
