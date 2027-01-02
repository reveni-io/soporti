import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import AnswerMark from './AnswerMark.jsx'

describe('AnswerMark', () => {
  it('draws the color of the answer, hidden from screen readers since the label next to it says it', () => {
    const { container } = render(<AnswerMark state="declined" />)

    expect(container.firstChild).toHaveClass('answer-mark', 'answer-mark--declined')
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
  })

  it('writes the state of a thread closed without an answer in kebab case', () => {
    const { container } = render(<AnswerMark state="closed_unanswered" />)

    expect(container.firstChild).toHaveClass('answer-mark', 'answer-mark--closed-unanswered')
  })
})
