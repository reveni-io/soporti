import { describe, it, expect } from 'vitest'
import { FLOW_ASK_ID_PARAM, FLOW_ID_PARAM, ROUTES } from './constants.js'
import { pageKey } from './page-key.js'

describe('pageKey', () => {
  it('keeps the chat, the bots list and a bot on the same page, so the sidebar stays put', () => {
    expect(pageKey('/chat')).toBe('chat')
    expect(pageKey('/bots')).toBe('chat')
    expect(pageKey('/bots/7')).toBe('chat')
    expect(pageKey('/bots/7/memory')).toBe('chat')
    expect(pageKey('/bots/7/skills')).toBe('chat')
    expect(pageKey('/bots/7/skills/disputes-summary')).toBe('chat')
  })

  it('keeps the scheduled queries on the chat page, so switching between them keeps the sidebar', () => {
    expect(pageKey('/schedules')).toBe('chat')
    expect(pageKey('/schedules/new')).toBe('chat')
    expect(pageKey('/schedules/3')).toBe('chat')
  })

  it('keeps the routines of a bot on the chat page, so moving between them keeps the sidebar', () => {
    expect(pageKey('/bots/7/routines')).toBe('chat')
    expect(pageKey('/bots/7/routines/3')).toBe('chat')
  })

  it('keeps every analytics dashboard on the same page', () => {
    expect(pageKey('/analytics')).toBe('analytics')
    expect(pageKey('/analytics/0b9c7f5e-6a1d-4c2b-9e8f-3a4b5c6d7e8f')).toBe('analytics')
  })

  it('keeps the list of flows and each flow on the same page', () => {
    expect(pageKey(ROUTES.FLOWS)).toBe('flows')
    expect(pageKey(ROUTES.FLOW.replace(FLOW_ID_PARAM, '3'))).toBe('flows')
    expect(pageKey(ROUTES.FLOW_RUNS.replace(FLOW_ID_PARAM, '3'))).toBe('flows')
    expect(pageKey(ROUTES.FLOW_ASK.replace(FLOW_ASK_ID_PARAM, '5'))).toBe('flows')
  })

  it('keeps every admin section on the same page', () => {
    expect(pageKey('/admin')).toBe('admin')
    expect(pageKey('/admin/llm')).toBe('admin')
  })

  it('gives every other screen its own page', () => {
    expect(pageKey('/videos')).toBe('/videos')
    expect(pageKey('/videos/0b9c7f5e-6a1d-4c2b-9e8f-3a4b5c6d7e8f')).toBe('/videos/0b9c7f5e-6a1d-4c2b-9e8f-3a4b5c6d7e8f')
    expect(pageKey('/')).toBe('/')
  })
})
