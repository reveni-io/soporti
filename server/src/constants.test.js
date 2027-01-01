import { describe, it, expect } from 'vitest'
import * as constants from './constants.js'

describe('constants', () => {
  it('keeps the flow values that are stored or that the editor sends', () => {
    const stored = {
      SCHEDULE_HOURLY: 'hourly',
      SCHEDULE_DAILY: 'daily',
      SCHEDULE_WEEKLY: 'weekly',
      SCHEDULE_MONTHLY: 'monthly',
      SCHEDULE_WEEKDAYS: 'weekdays',
      FLOW_SPENT_PORT: 'spent',
      FLOW_RUN_RUNNING: 'running',
      FLOW_RUN_DONE: 'done',
      FLOW_RUN_STOPPED: 'stopped',
      FLOW_RUN_FAILED: 'failed',
      FLOW_RUN_WAITING: 'waiting',
      FLOW_WAIT_BLOCK: 'wait',
      FLOW_APPROVAL_BLOCK: 'approval',
      FLOW_QUESTION_BLOCK: 'question',
      FLOW_AGENT_BLOCK: 'agent',
      FLOW_BOT_BLOCK: 'bot',
      FLOW_GUARD_BLOCK: 'guard',
      FLOW_GMAIL_REPLY_BLOCK: 'gmail_reply',
      FLOW_ZENDESK_TICKETS_BLOCK: 'zendesk_tickets',
      FLOW_GMAIL_EMAILS_BLOCK: 'gmail_emails',
      FLOW_SCHEDULE_BLOCK: 'schedule',
      FLOW_CONDITION_BLOCK: 'condition',
      FLOW_SLACK_MESSAGE_BLOCK: 'slack_message',
      FLOW_ZENDESK_NOTE_BLOCK: 'zendesk_note',
      FLOW_SHORTCUT_STORY_BLOCK: 'shortcut_story',
      FLOW_GMAIL_LABEL_BLOCK: 'gmail_label',
      FLOW_EACH_MESSAGE_MODE: 'message',
      FLOW_TICKET_MODE: 'ticket',
      FLOW_THREAD_MODE: 'thread',
      FLOW_AGAIN_PORT: 'again',
      FLOW_OUT_PORT: 'out',
      FLOW_YES_PORT: 'yes',
      FLOW_NO_PORT: 'no',
      FLOW_PASS_PORT: 'pass',
      FLOW_WARN_PORT: 'warn',
      FLOW_SHORTCUT_BUG: 'bug',
      FLOW_SHORTCUT_FEATURE: 'feature',
      FLOW_SHORTCUT_COMMENT: 'comment',
      FLOW_OPERATOR_IS: 'is',
      FLOW_OPERATOR_IS_NOT: 'is_not',
      FLOW_OPERATOR_CONTAINS: 'contains',
      FLOW_GMAIL_SEND: 'send',
      GMAIL_WRITE_DRAFT: 'draft',
      FLOW_TEMPLATES_KEY: 'flow_templates',
      FLOW_NOTES_KEY: '_notes',
    }

    expect(Object.fromEntries(Object.keys(stored).map(name => [name, constants[name]]))).toEqual(stored)
    expect(Object.keys(constants.FLOW_ASK_WAITS)).toEqual(['day', 'hour', 'none'])
    expect(Object.keys(constants.FLOW_WAIT_TIMES)).toEqual(['ten_minutes', 'hour', 'day', 'week'])
  })

  it('keeps the refusals the flow and schedule run routes share', () => {
    expect(constants.RUN_NOT_FOUND).toBe('Run not found.')
    expect(constants.INVALID_RUN_ID).toBe('Invalid run ID.')
  })
})
