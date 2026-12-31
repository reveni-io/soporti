import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { faceOf } from '../../../__tests__/bot-face.js'
import BotsTile from './BotsTile.jsx'

describe('BotsTile', () => {
  it('shows the whole story when there is no IntersectionObserver', () => {
    render(<BotsTile />)

    expect(screen.getByText('Ticket Triage')).toBeInTheDocument()
    expect(screen.getByText(/every weekday at 17:00, tell me which new tickets are urgent/i)).toBeInTheDocument()
    expect(screen.getByText('Daily ticket sweep')).toBeInTheDocument()
    expect(screen.getByText('Routines')).toBeInTheDocument()
    expect(screen.getByText('Edit')).toBeInTheDocument()
    expect(screen.getByText('Weekdays · 17:00')).toBeInTheDocument()
    expect(screen.getByText('2 urgent out of 14 new tickets')).toBeInTheDocument()
    expect(screen.getByText('Skipped #4790, as you asked')).toBeInTheDocument()
    expect(screen.getByText('Followed your urgent-tickets skill')).toBeInTheDocument()
    expect(screen.getByText('@Payments')).toHaveClass('lp-bots-tile__mention')
    expect(screen.getByText('@Payments').parentElement).toHaveTextContent('Sent #4821 to @Payments')
  })

  it('lists the other bots beside the chat of the open one, with news for the bot it handed work to', () => {
    const { container } = render(<BotsTile />)

    expect(container.querySelectorAll('svg.bot-avatar')).toHaveLength(4)
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getAllByText('Ticket Triage')).toHaveLength(1)
    expect(container.querySelectorAll('.lp-bots-tile__item--active')).toHaveLength(1)
  })

  describe('animation (with IntersectionObserver)', () => {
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

    function intersect(tile) {
      act(() => {
        observers
          .filter(observer => observer.elements.includes(tile))
          .forEach(observer => observer.callback([{ isIntersecting: true, target: tile }]))
      })
    }

    async function advance(ms) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })
    }

    beforeEach(() => {
      observers = []
      vi.useFakeTimers()
      vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
    })

    afterEach(() => {
      vi.clearAllTimers()
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    it('creates the routine, runs it, reports, hands the work to another bot, then starts over', async () => {
      const { container } = render(<BotsTile />)
      const restingFace = faceOf(container)
      intersect(container.querySelector('.lp-bots-tile'))

      expect(screen.queryByText('Daily ticket sweep')).not.toBeInTheDocument()

      await advance(1600)
      expect(screen.getByText('Weekdays · 17:00')).toBeInTheDocument()
      expect(screen.queryByText('2 urgent out of 14 new tickets')).not.toBeInTheDocument()

      await advance(2200)
      expect(screen.getByText('Running now')).toBeInTheDocument()
      expect(faceOf(container)).not.toBe(restingFace)

      await advance(2400)
      expect(screen.getByText('2 urgent out of 14 new tickets')).toBeInTheDocument()
      expect(screen.getByText('Weekdays · 17:00')).toBeInTheDocument()
      expect(screen.getByText('@Payments')).toBeInTheDocument()
      expect(faceOf(container)).toBe(restingFace)

      await advance(3000)
      expect(screen.getByText('Payments')).toBeInTheDocument()
      expect(screen.getByText('Looks into failed payments')).toBeInTheDocument()
      expect(screen.getByText('Request from Ticket Triage')).toBeInTheDocument()
      expect(screen.getByText('Why do refunds fail since 15:10? See #4821')).toBeInTheDocument()
      expect(screen.getByText('Routine · Refund retries · started by Ticket Triage')).toBeInTheDocument()
      expect(screen.getByText('Retried the 3 failed refunds, all went out.')).toBeInTheDocument()
      expect(screen.queryByText('2 urgent out of 14 new tickets')).not.toBeInTheDocument()
      expect(screen.queryByText('1')).not.toBeInTheDocument()

      await advance(4200)
      expect(screen.getByText('Ticket Triage')).toBeInTheDocument()
      expect(screen.queryByText('Daily ticket sweep')).not.toBeInTheDocument()
      expect(screen.queryByText('Request from Ticket Triage')).not.toBeInTheDocument()
      expect(screen.queryByText('Routine · Refund retries · started by Ticket Triage')).not.toBeInTheDocument()
    })
  })
})
