import { describe, it, expect } from 'vitest'
import * as constants from './constants.js'

describe('constants', () => {
  it('keeps the flow values it saves and sends to the server', () => {
    const stored = {
      SCHEDULE_HOURLY: 'hourly',
      SCHEDULE_DAILY: 'daily',
      SCHEDULE_WEEKLY: 'weekly',
      SCHEDULE_MONTHLY: 'monthly',
      SCHEDULE_WEEKDAYS: 'weekdays',
      FLOW_ZENDESK_TICKETS_BLOCK: 'zendesk_tickets',
      FLOW_GMAIL_EMAILS_BLOCK: 'gmail_emails',
      FLOW_SCHEDULE_BLOCK: 'schedule',
      FLOW_AGENT_BLOCK: 'agent',
      FLOW_WAIT_BLOCK: 'wait',
      FLOW_BOT_BLOCK: 'bot',
      FLOW_CONDITION_BLOCK: 'condition',
      FLOW_GUARD_BLOCK: 'guard',
      FLOW_APPROVAL_BLOCK: 'approval',
      FLOW_QUESTION_BLOCK: 'question',
      FLOW_SLACK_MESSAGE_BLOCK: 'slack_message',
      FLOW_ZENDESK_NOTE_BLOCK: 'zendesk_note',
      FLOW_SHORTCUT_STORY_BLOCK: 'shortcut_story',
      FLOW_GMAIL_REPLY_BLOCK: 'gmail_reply',
      FLOW_GMAIL_LABEL_BLOCK: 'gmail_label',
      FLOW_OPERATOR_IS: 'is',
      FLOW_OPERATOR_IS_NOT: 'is_not',
      FLOW_OPERATOR_CONTAINS: 'contains',
      FLOW_OUT_PORT: 'out',
      FLOW_SPENT_PORT: 'spent',
      FLOW_YES_PORT: 'yes',
      FLOW_NO_PORT: 'no',
      FLOW_AGAIN_PORT: 'again',
      FLOW_PASS_PORT: 'pass',
      FLOW_WARN_PORT: 'warn',
      FLOW_TICKET_MODE: 'ticket',
      FLOW_THREAD_MODE: 'thread',
      FLOW_EACH_MESSAGE_MODE: 'message',
      FLOW_SHORTCUT_BUG: 'bug',
      FLOW_SHORTCUT_FEATURE: 'feature',
      FLOW_SHORTCUT_COMMENT: 'comment',
      FLOW_RUN_RUNNING: 'running',
      FLOW_RUN_WAITING: 'waiting',
      FLOW_RUN_DONE: 'done',
      FLOW_RUN_STOPPED: 'stopped',
      FLOW_RUN_FAILED: 'failed',
      FLOW_ASK_APPROVAL: 'approval',
      FLOW_ASK_QUESTION: 'question',
      FLOW_TIME_HOUR: 'hour',
      FLOW_TIME_DAY: 'day',
      FLOW_TIME_NONE: 'none',
      FLOW_GMAIL_SEND: 'send',
      FLOW_GMAIL_DRAFT: 'draft',
      FLOW_INTEGRATION_PREFIX: 'integration:',
    }

    expect(Object.fromEntries(Object.keys(stored).map(name => [name, constants[name]]))).toEqual(stored)
    expect(constants.FLOW_WAIT_TIMES.map(time => time.value)).toEqual(['ten_minutes', 'hour', 'day', 'week'])
  })

  it('labels the templates an admin shares with everyone', () => {
    expect(constants.FLOW_SHARED_TEMPLATE_USES).toBe('Shared in Soporti')
  })
})
