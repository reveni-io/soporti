import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import TextOnlyFindings from './TextOnlyFindings.jsx'

const FINDINGS = [
  {
    id: 8,
    severity: 'minor',
    category: 'bug',
    path: 'src/pages/CartPage.jsx',
    line: 140,
    placement: 'outside_diff',
    title: 'CartPage keeps its own copy of the scroll logic',
  },
  {
    id: 9,
    severity: 'nit',
    category: 'maintainability',
    path: 'src/cart/useScrollMemory.js',
    line: 9,
    placement: 'nitpick',
    title: 'Call it scrollTop instead of pos',
  },
]

describe('TextOnlyFindings', () => {
  it('lists the findings without a thread, says why nobody can answer them and where each one is', () => {
    render(<TextOnlyFindings findings={FINDINGS} recoveredCount={0} hasThreaded />)

    const items = within(screen.getByRole('list')).getAllByRole('listitem')

    expect(screen.getByRole('heading', { level: 2, name: '2 more, only in the review text' })).toBeInTheDocument()
    expect(
      screen.getByText('GitHub has no thread for these, so nobody can answer them one by one.')
    ).toBeInTheDocument()
    expect(items.map(item => item.textContent)).toEqual([
      'minorCartPage keeps its own copy of the scroll logicsrc/pages/CartPage.jsx:140 Outside the changed lines',
      'nitCall it scrollTop instead of possrc/cart/useScrollMemory.js:9 Maintainability',
    ])
  })

  it('counts the findings of recovered reviews, which are kept only as a number', () => {
    render(<TextOnlyFindings findings={FINDINGS.slice(0, 1)} recoveredCount={2} hasThreaded={false} />)

    expect(screen.getByRole('heading', { level: 2, name: '3 findings, only in the review text' })).toBeInTheDocument()
    expect(
      screen.getByText('2 of them come from reviews recovered from GitHub, which kept only how many there were.')
    ).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('shows only the count when every finding in the text comes from a recovered review', () => {
    render(<TextOnlyFindings findings={[]} recoveredCount={1} hasThreaded />)

    expect(screen.getByRole('heading', { level: 2, name: '1 more, only in the review text' })).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('draws nothing when there is no finding only in the text', () => {
    const { container } = render(<TextOnlyFindings findings={[]} recoveredCount={0} hasThreaded />)

    expect(container).toBeEmptyDOMElement()
  })
})
