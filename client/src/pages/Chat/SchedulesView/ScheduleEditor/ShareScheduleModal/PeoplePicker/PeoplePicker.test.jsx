import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PeoplePicker from './PeoplePicker.jsx'

const PEOPLE = [
  { id: 4, name: 'Ana García', email: 'ana@reveni.io' },
  { id: 7, name: 'Bruno Díaz', email: 'bruno@reveni.io' },
  { id: 9, name: 'carla@reveni.io', email: 'carla@reveni.io' },
]

describe('PeoplePicker', () => {
  it('lists every person with their name and email and ticks the selected ones', () => {
    render(<PeoplePicker people={PEOPLE} selectedIds={[7]} onToggle={vi.fn()} />)

    const rows = within(screen.getByRole('list', { name: 'People' })).getAllByRole('listitem')
    expect(rows.map(row => row.textContent)).toEqual([
      'Ana Garcíaana@reveni.io',
      'Bruno Díazbruno@reveni.io',
      'carla@reveni.io',
    ])
    expect(screen.getByRole('checkbox', { name: /Ana García/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Bruno Díaz/ })).toBeChecked()
  })

  it('toggles the person whose row is clicked', async () => {
    const onToggle = vi.fn()
    render(<PeoplePicker people={PEOPLE} selectedIds={[]} onToggle={onToggle} />)

    await userEvent.click(screen.getByText('Bruno Díaz'))

    expect(onToggle).toHaveBeenCalledTimes(1)
    expect(onToggle).toHaveBeenCalledWith(7)
  })

  it('narrows the list by name or email, ignoring case', async () => {
    render(<PeoplePicker people={PEOPLE} selectedIds={[]} onToggle={vi.fn()} />)
    const search = screen.getByRole('searchbox', { name: 'Search people' })

    await userEvent.type(search, 'ANA')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getByText('Ana García')).toBeInTheDocument()

    await userEvent.clear(search)
    await userEvent.type(search, 'bruno@')
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getByText('Bruno Díaz')).toBeInTheDocument()
  })

  it('says when nobody matches the search', async () => {
    render(<PeoplePicker people={PEOPLE} selectedIds={[]} onToggle={vi.fn()} />)

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search people' }), 'zoe')

    expect(screen.getByText('No people match.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})
