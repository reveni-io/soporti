import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
import { BOT_SKILLS_ORIGIN } from '../../../../router/constants.js'
import { useChatView } from './useChatView.js'

function useViewWithLocation() {
  return { view: useChatView(), location: useLocation() }
}

function routerAt(path) {
  return function Wrapper({ children }) {
    return createElement(MemoryRouter, { initialEntries: [path] }, children)
  }
}

describe('useChatView', () => {
  it('reads the normal chat view', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/chat') })

    expect(result.current.isChatView).toBe(true)
    expect(result.current.isBotsView).toBe(false)
    expect(result.current.isBotView).toBe(false)
    expect(result.current.botId).toBeNull()
  })

  it('reads the bots list view', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots') })

    expect(result.current.isBotsView).toBe(true)
    expect(result.current.isChatView).toBe(false)
    expect(result.current.botId).toBeNull()
  })

  it('reads the bot the view is about', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42') })

    expect(result.current.isBotView).toBe(true)
    expect(result.current.botId).toBe(42)
    expect(result.current.openBotId).toBe(42)
  })

  it('reads the memory page of a bot, which is not the chat view', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/memory') })

    expect(result.current.isMemoryView).toBe(true)
    expect(result.current.isBotView).toBe(false)
    expect(result.current.isChatView).toBe(false)
    expect(result.current.botId).toBe(42)
    expect(result.current.openBotId).toBeNull()
  })

  it('navigates to the memory page of a bot', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/bots/42') })

    act(() => result.current.view.showBotMemory(42))

    expect(result.current.location.pathname).toBe('/bots/42/memory')
  })

  it('reads the skills page of a bot, which keeps the chat of the bot but is not the chat view', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/skills') })

    expect(result.current.isSkillsView).toBe(true)
    expect(result.current.isBotPageView).toBe(true)
    expect(result.current.isBotView).toBe(false)
    expect(result.current.isMemoryView).toBe(false)
    expect(result.current.isChatView).toBe(false)
    expect(result.current.botId).toBe(42)
    expect(result.current.chatBotId).toBe(42)
    expect(result.current.openBotId).toBeNull()
  })

  it('navigates to the skills page of a bot', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/bots/42') })

    act(() => result.current.view.showBotSkills(42))

    expect(result.current.location.pathname).toBe('/bots/42/skills')
  })

  it('reads the skill opened on the skills page of a bot', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/skills/disputes-summary') })

    expect(result.current.isSkillsView).toBe(true)
    expect(result.current.isChatView).toBe(false)
    expect(result.current.botId).toBe(42)
    expect(result.current.chatBotId).toBe(42)
    expect(result.current.skillName).toBe('disputes-summary')
  })

  it('reads no skill from a name the bot could never have saved, and no skill on the list of skills', () => {
    const invalid = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/skills/Disputes_Summary') })
    const list = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/skills') })

    expect(invalid.result.current.isSkillsView).toBe(true)
    expect(invalid.result.current.skillName).toBeNull()
    expect(list.result.current.skillName).toBeNull()
  })

  it('closes a skill visited straight from its address by putting the skills of the bot in its place', () => {
    const { result } = renderHook(() => ({ ...useViewWithLocation(), navigationType: useNavigationType() }), {
      wrapper: routerAt('/bots/42/skills/disputes-summary'),
    })

    act(() => result.current.view.closeBotSkill(42))

    expect(result.current.location.pathname).toBe('/bots/42/skills')
    expect(result.current.navigationType).toBe('REPLACE')
  })

  it('closes a skill opened from the skills of the bot by going back to them', () => {
    const entries = [
      '/chat',
      '/bots/42/skills',
      { pathname: '/bots/42/skills/disputes-summary', state: { from: BOT_SKILLS_ORIGIN } },
    ]
    function Wrapper({ children }) {
      return createElement(MemoryRouter, { initialEntries: entries, initialIndex: 2 }, children)
    }
    const { result } = renderHook(() => ({ ...useViewWithLocation(), navigationType: useNavigationType() }), {
      wrapper: Wrapper,
    })

    act(() => result.current.view.closeBotSkill(42))

    expect(result.current.location.pathname).toBe('/bots/42/skills')
    expect(result.current.navigationType).toBe('POP')
  })

  it('reads no bot from an id that is not a number', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/nope') })

    expect(result.current.isBotView).toBe(true)
    expect(result.current.botId).toBeNull()
  })

  it('navigates between the bots, a bot and the chat', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/chat') })

    act(() => result.current.view.showBot(7))
    expect(result.current.location.pathname).toBe('/bots/7')

    act(() => result.current.view.showBots())
    expect(result.current.location.pathname).toBe('/bots')

    act(() => result.current.view.showChat())
    expect(result.current.location.pathname).toBe('/chat')
  })

  it('reads the scheduled queries list without any schedule open', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/schedules') })

    expect(result.current.isSchedulesView).toBe(true)
    expect(result.current.isChatView).toBe(false)
    expect(result.current.isNewSchedule).toBe(false)
    expect(result.current.scheduleId).toBeNull()
  })

  it('reads the scheduled query the view is about', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/schedules/12') })

    expect(result.current.isSchedulesView).toBe(true)
    expect(result.current.scheduleId).toBe(12)
  })

  it('reads the creation of a scheduled query as no schedule id', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/schedules/new') })

    expect(result.current.isSchedulesView).toBe(true)
    expect(result.current.isNewSchedule).toBe(true)
    expect(result.current.scheduleId).toBeNull()
  })

  it('navigates between the scheduled queries, a new one and an existing one', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/chat') })

    act(() => result.current.view.showNewSchedule())
    expect(result.current.location.pathname).toBe('/schedules/new')

    act(() => result.current.view.showSchedule(5))
    expect(result.current.location.pathname).toBe('/schedules/5')

    act(() => result.current.view.showSchedules())
    expect(result.current.location.pathname).toBe('/schedules')
  })

  it('remembers that a scheduled query was just created only on the page it lands on', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/schedules/new') })

    act(() => result.current.view.showSchedule(5, { isJustCreated: true }))
    expect(result.current.view.isJustCreated).toBe(true)

    act(() => result.current.view.showSchedule(6))
    expect(result.current.view.isJustCreated).toBe(false)
  })

  it('stays on the chat when it is already shown', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/chat?q=refunds') })

    act(() => result.current.view.showChat())

    expect(result.current.location.search).toBe('?q=refunds')
  })

  it('reads the routines of a bot, whose chat is not on screen', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/routines') })

    expect(result.current.isRoutinesView).toBe(true)
    expect(result.current.isChatView).toBe(false)
    expect(result.current.isBotView).toBe(false)
    expect(result.current.botId).toBe(42)
    expect(result.current.chatBotId).toBeNull()
    expect(result.current.routineId).toBeNull()
  })

  it('reads the routine that is open', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42/routines/7') })

    expect(result.current.isRoutinesView).toBe(true)
    expect(result.current.botId).toBe(42)
    expect(result.current.routineId).toBe(7)
  })

  it('names the bot whose chat is on screen only on the bot page', () => {
    const { result } = renderHook(() => useChatView(), { wrapper: routerAt('/bots/42') })

    expect(result.current.chatBotId).toBe(42)
    expect(result.current.isRoutinesView).toBe(false)
  })

  it('goes to the routines of a bot, replacing the entry when asked', () => {
    const { result } = renderHook(() => useViewWithLocation(), { wrapper: routerAt('/bots/42') })

    act(() => result.current.view.showRoutines(42, { replace: true }))

    expect(result.current.location.pathname).toBe('/bots/42/routines')
  })
})
