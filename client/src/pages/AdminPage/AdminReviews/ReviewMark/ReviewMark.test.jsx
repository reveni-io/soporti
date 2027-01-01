import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ReviewMark from './ReviewMark.jsx'

describe('ReviewMark', () => {
  it('draws a live dot for a review in progress and an icon for the states that have one', () => {
    const { container: live } = render(<ReviewMark look="live" />)
    const { container: failed } = render(<ReviewMark look="failed" />)

    expect(live.querySelector('.review-mark--live')).toHaveAttribute('aria-hidden', 'true')
    expect(failed.querySelector('.review-mark--failed svg')).toBeInTheDocument()
  })

  it('draws nothing for a state without a mark', () => {
    const { container } = render(<ReviewMark look="reviewed" />)

    expect(container).toBeEmptyDOMElement()
  })
})
