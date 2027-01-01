import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ReviewMark from './ReviewMark.jsx'

describe('ReviewMark', () => {
  it('draws a plain dot for a review in progress, hidden from screen readers since the label says it', () => {
    const { container } = render(<ReviewMark look="live" />)

    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.firstChild).toBeEmptyDOMElement()
  })

  it('draws an icon for a finished or waiting review, hidden from screen readers since the label says it', () => {
    const { container } = render(<ReviewMark look="failed" />)

    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.firstChild.querySelector('svg')).toBeInTheDocument()
  })

  it('draws nothing for a state without a mark', () => {
    const { container } = render(<ReviewMark look="reviewed" />)

    expect(container).toBeEmptyDOMElement()
  })
})
