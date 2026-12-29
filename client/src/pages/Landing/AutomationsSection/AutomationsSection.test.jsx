import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AutomationsSection from './AutomationsSection.jsx'

describe('AutomationsSection', () => {
  it('opens on the pull request reviews', () => {
    const { container } = render(<AutomationsSection />)

    expect(container.querySelector('section')).toHaveAttribute('id', 'automations')
    expect(
      screen.getByRole('heading', { level: 2, name: /it keeps working when nobody is asking/i })
    ).toBeInTheDocument()
    const reviews = screen.getByRole('tab', { name: /reviews every pull request/i })
    expect(reviews).toHaveAttribute('aria-selected', 'true')
    expect(reviews).toHaveTextContent(
      'a separate agent checks each file against its AGENTS.md, REVIEW.md and linked guides'
    )
    expect(reviews).toHaveTextContent('the walkthrough sums up what each test checks and which changes no test covers')
    expect(reviews).toHaveTextContent(
      'Mention it on the pull request to ask whether it delivers its story or follows REVIEW.md: it answers with the same diff, standards and stories the review read.'
    )
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Fix refund rounding for partial returns')
  })

  it('shows the auto-approve, the Slack thread, the scheduled query and the replies checked by a guard when they are picked', async () => {
    const user = userEvent.setup()
    render(<AutomationsSection />)

    await user.click(screen.getByRole('tab', { name: /approves the safe pull requests/i }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Clarify the return window on the help page')

    await user.click(screen.getByRole('tab', { name: /answers in slack threads/i }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('why are refunds failing for Acme since this morning?')

    await user.click(screen.getByRole('tab', { name: /runs on a schedule/i }))
    expect(screen.getByRole('tab', { name: /runs on a schedule/i })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: /runs on a schedule/i })).toHaveTextContent(
      'Share one with the people you pick so it keeps working while you are away.'
    )
    expect(screen.getByRole('tab', { name: /runs on a schedule/i })).toHaveTextContent('from every 15 minutes')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Scheduled queries')
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'lp-automations-tab-schedule')

    await user.click(screen.getByRole('tab', { name: /drafts replies, checked by a guard/i }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Draft replies to the tickets Legal received yesterday')
  })

  describe('auto-advance (with IntersectionObserver)', () => {
    let observers

    class MockIntersectionObserver {
      constructor(callback) {
        this.callback = callback
        this.elements = []
        observers.push(this)
      }
      observe(element) {
        this.elements.push(element)
      }
      unobserve() {}
      disconnect() {}
    }

    beforeEach(() => {
      observers = []
      vi.useFakeTimers()
      vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
      vi.stubGlobal('matchMedia', () => ({ matches: false }))
    })

    afterEach(() => {
      vi.clearAllTimers()
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    it('moves on to the next automation on its own while in view', async () => {
      render(<AutomationsSection />)
      act(() => {
        observers.forEach(observer =>
          observer.elements.forEach(element => observer.callback([{ isIntersecting: true, target: element }]))
        )
      })

      expect(
        screen.getByRole('tab', { name: /reviews every pull request/i }).querySelector('.lp-progress-bar')
      ).toBeTruthy()

      await act(async () => {
        vi.advanceTimersByTime(10000)
      })

      expect(screen.getByRole('tab', { name: /approves the safe pull requests/i })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    })
  })
})
