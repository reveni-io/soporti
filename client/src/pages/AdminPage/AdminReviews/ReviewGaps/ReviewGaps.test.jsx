import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReviewGaps from './ReviewGaps.jsx'

const GAPS = {
  title: 'Two things were left out',
  items: [
    {
      key: 'pass-1',
      parts: [
        { text: 'Correctness ran out of turns. 10 files in ', isMono: false },
        { text: 'src/routes', isMono: true },
        { text: ' were not fully reviewed.', isMono: false },
      ],
    },
    { key: 'code-source', parts: [{ text: 'Soporti worked with the diff alone.', isMono: false }] },
  ],
}

describe('ReviewGaps', () => {
  it('names what was left out under a heading with a warning sign, not only a colour', () => {
    render(<ReviewGaps gaps={GAPS} canReviewAgain={false} isSending={false} onReviewAgain={vi.fn()} />)

    const notice = screen.getByRole('region', { name: 'Two things were left out' })

    expect(notice.querySelector('[data-icon="alert"]')).not.toBeNull()
    expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual([
      'Correctness ran out of turns. 10 files in src/routes were not fully reviewed.',
      'Soporti worked with the diff alone.',
    ])
    expect(screen.getByText('src/routes')).toHaveClass('review-gaps__mono')
    expect(screen.queryByRole('button', { name: 'Review again' })).not.toBeInTheDocument()
  })

  it('asks for a new review when it can, and not twice while it is being sent', async () => {
    const onReviewAgain = vi.fn()
    const { rerender } = render(
      <ReviewGaps gaps={GAPS} canReviewAgain isSending={false} onReviewAgain={onReviewAgain} />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Review again' }))

    expect(onReviewAgain).toHaveBeenCalledTimes(1)
    expect(onReviewAgain).toHaveBeenCalledWith(expect.objectContaining({ type: 'click' }))

    rerender(<ReviewGaps gaps={GAPS} canReviewAgain isSending onReviewAgain={onReviewAgain} />)

    expect(screen.getByRole('button', { name: 'Review again' })).toBeDisabled()
  })
})
