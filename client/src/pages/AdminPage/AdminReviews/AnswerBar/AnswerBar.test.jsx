import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import AnswerBar from './AnswerBar.jsx'

describe('AnswerBar', () => {
  it('draws one part per answer there is, as wide as its count, and says it in words', () => {
    render(<AnswerBar byAnswer={{ fixed: 2, declined: 0, closed_unanswered: 1, unanswered: 3 }} />)

    const bar = screen.getByRole('img', { name: '2 fixed, 1 closed without an answer, 3 without an answer' })
    const parts = [...bar.children]

    expect(bar).toHaveAttribute('title', '2 fixed, 1 closed without an answer, 3 without an answer')
    expect(parts.map(part => part.className)).toEqual([
      'answer-bar__part answer-bar__part--fixed',
      'answer-bar__part answer-bar__part--closed_unanswered',
      'answer-bar__part answer-bar__part--unanswered',
    ])
    expect(parts.map(part => part.style.flexGrow)).toEqual(['2', '1', '3'])
  })
})
