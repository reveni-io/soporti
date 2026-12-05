import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import BarList from './BarList.jsx'

const ITEMS = [
  { label: 'api', value: 700 },
  { label: 'docs', value: 70 },
]

describe('BarList', () => {
  it('lists every item with its value and a bar sized against the largest one', () => {
    render(<BarList items={ITEMS} label="PRs reviewed by repo" startStep={2} />)

    const rows = within(screen.getByRole('list', { name: 'PRs reviewed by repo' })).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('api')).toBeInTheDocument()
    expect(within(rows[0]).getByText('700', { selector: '.rolling-number__final' })).toBeInTheDocument()
    expect(rows[0].querySelector('.bar-list__fill').style.getPropertyValue('--bar-share')).toBe('1')
    expect(rows[1].querySelector('.bar-list__fill').style.getPropertyValue('--bar-share')).toBe('0.1')
    expect(rows[1].style.getPropertyValue('--wrapped-step')).toBe('3')
  })

  it('uses the monospaced style for code names', () => {
    render(<BarList items={ITEMS} label="Repos" isMono />)

    expect(screen.getByRole('list', { name: 'Repos' })).toHaveClass('bar-list--mono')
  })
})
