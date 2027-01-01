import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { usePickedChoices } from './usePickedChoices.js'

describe('usePickedChoices', () => {
  it('asks for the list it needs once, then offers it by name and says when the saved pick left it', () => {
    const show = vi.fn()
    const loading = { lists: {}, show }
    const loaded = { lists: { view: { config: { views: [{ id: 360001, title: 'Escalations' }] }, error: null } }, show }
    const value = { id: '360009', title: 'Old queue' }

    const { result, rerender } = renderHook(({ picks }) => usePickedChoices({ kind: 'view', picks, value }), {
      initialProps: { picks: loading },
    })

    expect(result.current).toEqual({ noun: 'view', error: undefined, isLoading: true, options: [], isGone: false })

    rerender({ picks: loaded })

    expect(result.current).toEqual({
      noun: 'view',
      error: null,
      isLoading: false,
      options: [{ id: '360001', title: 'Escalations' }],
      isGone: true,
    })
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith('view')
  })

  it('keeps a saved pick that is still on the list, and passes on why the list could not load', () => {
    const picks = {
      lists: {
        team: { config: { teams: [{ id: 'tm-1', name: 'Support' }] }, error: null },
        bot: { config: null, error: 'Failed to load your bots.' },
      },
      show: vi.fn(),
    }

    const { result: team } = renderHook(() => {
      return usePickedChoices({ kind: 'team', picks, value: { id: 'tm-1', title: 'Support' } })
    })
    const { result: bot } = renderHook(() => usePickedChoices({ kind: 'bot', picks, value: null }))

    expect(team.current.options).toEqual([{ id: 'tm-1', title: 'Support' }])
    expect(team.current.isGone).toBe(false)
    expect(bot.current).toMatchObject({ noun: 'bot', error: 'Failed to load your bots.', isLoading: true })
  })
})
