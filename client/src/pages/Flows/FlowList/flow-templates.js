import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_CANVAS_COLUMN_WIDTH,
  FLOW_CANVAS_FIRST_X,
  FLOW_CANVAS_FIRST_Y,
  FLOW_CONDITION_BLOCK,
  FLOW_DEFAULT_TRIES,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_NO_PORT,
  FLOW_OPERATOR_IS,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SPENT_PORT,
  FLOW_THREAD_MODE,
  FLOW_TICKET_MODE,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_WEEKDAYS,
} from '../../../constants.js'
import { initialValues } from '../block-fields.js'

const TELL_THE_TEAM = 'Tell the team'
const LEAVE_THE_REPLY = 'Leave the reply'
const DRAFT_REPLY = '@draft.reply'
const BEST_REPLY = '@best.reply'
const WRITE_THE_REPLY = 'Write the reply to @ticket.customer.\n\n@ticket.subject\n@ticket.body'

const HIGH_URGENCY = 'high'

const AGREED_VERDICT = 'agree'

const FOUND_ANSWER = 'yes'

const ROW_HEIGHT = 160

function place(type, { id, title, ref, column, row = 0, values }) {
  return {
    id,
    type,
    title,
    ref,
    x: FLOW_CANVAS_FIRST_X + column * FLOW_CANVAS_COLUMN_WIDTH,
    y: FLOW_CANVAS_FIRST_Y + row * ROW_HEIGHT,
    values: { ...initialValues(type), ...values },
  }
}

function newTickets() {
  return place(FLOW_ZENDESK_TICKETS_BLOCK, {
    id: 'b1',
    title: 'New tickets',
    ref: 'ticket',
    column: 0,
    values: { mode: FLOW_TICKET_MODE },
  })
}

function line(from, port, to, max = null) {
  return { from, port, to, max }
}

function forkAndJoin() {
  return [
    line('b1', FLOW_OUT_PORT, 'b2'),
    line('b1', FLOW_OUT_PORT, 'b3'),
    line('b2', FLOW_OUT_PORT, 'b4'),
    line('b3', FLOW_OUT_PORT, 'b4'),
    line('b4', FLOW_OUT_PORT, 'b5'),
  ]
}

function triageAndTell() {
  return {
    blocks: [
      newTickets(),
      place(FLOW_AGENT_BLOCK, {
        id: 'b2',
        title: 'Triage',
        ref: 'triage',
        column: 1,
        values: {
          prompt: `Read this ticket from @ticket.customer.\n\n@ticket.subject\n@ticket.body\n\nSay how urgent it is (${HIGH_URGENCY}, medium or low) and sum it up in one sentence.`,
          outputs: ['urgency', 'summary'],
        },
      }),
      place(FLOW_CONDITION_BLOCK, {
        id: 'b3',
        title: 'Is it urgent?',
        ref: 'urgent',
        column: 2,
        values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: HIGH_URGENCY },
      }),
      place(FLOW_SLACK_MESSAGE_BLOCK, {
        id: 'b4',
        title: TELL_THE_TEAM,
        ref: 'slack',
        column: 3,
        row: -1,
        values: { text: 'Urgent ticket from @ticket.customer: @triage.summary\n@ticket.url' },
      }),
      place(FLOW_ZENDESK_NOTE_BLOCK, {
        id: 'b5',
        title: 'Leave a note',
        ref: 'note',
        column: 3,
        row: 1,
        values: { text: 'Triage: @triage.urgency. @triage.summary' },
      }),
    ],
    lines: [
      line('b1', FLOW_OUT_PORT, 'b2'),
      line('b2', FLOW_OUT_PORT, 'b3'),
      line('b3', FLOW_YES_PORT, 'b4'),
      line('b3', FLOW_NO_PORT, 'b5'),
    ],
  }
}

function writeThenAttack() {
  return {
    blocks: [
      newTickets(),
      place(FLOW_AGENT_BLOCK, {
        id: 'b2',
        title: 'Write the reply',
        ref: 'draft',
        column: 1,
        values: {
          prompt: `${WRITE_THE_REPLY}\n\nIf a reviewer found problems in your last draft, fix them: @review.problems`,
          outputs: ['reply'],
        },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b3',
        title: 'Try to prove it wrong',
        ref: 'review',
        column: 2,
        values: {
          prompt: `Try to prove this reply wrong with what the sources say.\n\n${DRAFT_REPLY}\n\nSay ${AGREED_VERDICT} if it holds, or disagree and list the problems.`,
          outputs: ['verdict', 'problems'],
        },
      }),
      place(FLOW_CONDITION_BLOCK, {
        id: 'b4',
        title: 'Do they agree?',
        ref: 'agreed',
        column: 3,
        values: { field: '@review.verdict', operator: FLOW_OPERATOR_IS, value: AGREED_VERDICT },
      }),
      place(FLOW_ZENDESK_NOTE_BLOCK, {
        id: 'b5',
        title: LEAVE_THE_REPLY,
        ref: 'note',
        column: 4,
        row: -1,
        values: { text: DRAFT_REPLY },
      }),
      place(FLOW_SLACK_MESSAGE_BLOCK, {
        id: 'b6',
        title: TELL_THE_TEAM,
        ref: 'slack',
        column: 4,
        row: 1,
        values: { text: 'No reply holds up for @ticket.url: @review.problems' },
      }),
    ],
    lines: [
      line('b1', FLOW_OUT_PORT, 'b2'),
      line('b2', FLOW_OUT_PORT, 'b3'),
      line('b3', FLOW_OUT_PORT, 'b4'),
      line('b4', FLOW_YES_PORT, 'b5'),
      line('b4', FLOW_NO_PORT, 'b2', FLOW_DEFAULT_TRIES),
      line('b4', FLOW_SPENT_PORT, 'b6'),
    ],
  }
}

function twoLooks() {
  return {
    blocks: [
      place(FLOW_SCHEDULE_BLOCK, {
        id: 'b1',
        title: 'Every weekday',
        ref: 'morning',
        column: 0,
        values: { repeats: SCHEDULE_WEEKDAYS, at: '09:00' },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b2',
        title: 'Look at the errors',
        ref: 'errors',
        column: 1,
        row: -1,
        values: { prompt: 'Find the errors that are new or grew since @morning.since.', outputs: ['found'] },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b3',
        title: 'Look at the tickets',
        ref: 'tickets',
        column: 1,
        row: 1,
        values: { prompt: 'Find what customers complained about since @morning.since.', outputs: ['found'] },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b4',
        title: 'Join what they found',
        ref: 'joined',
        column: 2,
        values: {
          prompt:
            'Errors: @errors.found\n\nTickets: @tickets.found\n\nWrite one short message for the team. Link what goes together.',
          outputs: ['message'],
        },
      }),
      place(FLOW_SLACK_MESSAGE_BLOCK, {
        id: 'b5',
        title: TELL_THE_TEAM,
        ref: 'slack',
        column: 3,
        values: { text: '@joined.message' },
      }),
    ],
    lines: forkAndJoin(),
  }
}

function keepTheBest() {
  return {
    blocks: [
      newTickets(),
      place(FLOW_AGENT_BLOCK, {
        id: 'b2',
        title: 'Short draft',
        ref: 'short',
        column: 1,
        row: -1,
        values: { prompt: `${WRITE_THE_REPLY}\n\nKeep it short and to the point.`, outputs: ['reply'] },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b3',
        title: 'Warm draft',
        ref: 'warm',
        column: 1,
        row: 1,
        values: { prompt: `${WRITE_THE_REPLY}\n\nMake it warm and explain each step.`, outputs: ['reply'] },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b4',
        title: 'Keep the best',
        ref: 'best',
        column: 2,
        values: {
          prompt:
            'Two replies to the same ticket:\n\n@short.reply\n\n@warm.reply\n\nWrite one reply with the best of both.',
          outputs: ['reply'],
        },
      }),
      place(FLOW_APPROVAL_BLOCK, {
        id: 'b5',
        title: 'You say yes',
        ref: 'checked',
        column: 3,
        values: { text: BEST_REPLY },
      }),
      place(FLOW_ZENDESK_NOTE_BLOCK, {
        id: 'b6',
        title: LEAVE_THE_REPLY,
        ref: 'note',
        column: 4,
        values: { text: BEST_REPLY },
      }),
    ],
    lines: [...forkAndJoin(), line('b5', FLOW_YES_PORT, 'b6')],
  }
}

function lookItUp() {
  return {
    blocks: [
      newTickets(),
      place(FLOW_AGENT_BLOCK, {
        id: 'b2',
        title: 'Look it up',
        ref: 'lookup',
        column: 1,
        values: {
          prompt: `Answer this ticket with what the docs say.\n\n@ticket.subject\n@ticket.body\n\nSay found ${FOUND_ANSWER} if they answer it, or no if they do not.`,
          outputs: ['answer', 'found'],
        },
      }),
      place(FLOW_CONDITION_BLOCK, {
        id: 'b3',
        title: 'Did the docs say?',
        ref: 'said',
        column: 2,
        values: { field: '@lookup.found', operator: FLOW_OPERATOR_IS, value: FOUND_ANSWER },
      }),
      place(FLOW_ZENDESK_NOTE_BLOCK, {
        id: 'b4',
        title: 'Leave the answer',
        ref: 'note',
        column: 3,
        row: -1,
        values: { text: '@lookup.answer' },
      }),
      place(FLOW_QUESTION_BLOCK, {
        id: 'b5',
        title: 'Ask me',
        ref: 'asked',
        column: 3,
        row: 1,
        values: { text: 'The docs do not say. @ticket.customer asks: @ticket.subject\n\n@ticket.body' },
      }),
      place(FLOW_ZENDESK_NOTE_BLOCK, {
        id: 'b6',
        title: 'Leave my answer',
        ref: 'mine',
        column: 4,
        row: 1,
        values: { text: '@asked.answer' },
      }),
    ],
    lines: [
      line('b1', FLOW_OUT_PORT, 'b2'),
      line('b2', FLOW_OUT_PORT, 'b3'),
      line('b3', FLOW_YES_PORT, 'b4'),
      line('b3', FLOW_NO_PORT, 'b5'),
      line('b5', FLOW_OUT_PORT, 'b6'),
    ],
  }
}

function legalReply() {
  return {
    blocks: [
      place(FLOW_GMAIL_EMAILS_BLOCK, {
        id: 'b1',
        title: 'New legal emails',
        ref: 'email',
        column: 0,
        values: { query: 'label:legal', mode: FLOW_THREAD_MODE },
      }),
      place(FLOW_AGENT_BLOCK, {
        id: 'b2',
        title: 'Draft the reply',
        ref: 'draft',
        column: 1,
        values: {
          prompt:
            'Answer this email using our templates.\n\n@email.body\n\nIf the guard sent it back, fix what it says: @guard.warnings',
          outputs: ['reply'],
        },
      }),
      place(FLOW_GUARD_BLOCK, {
        id: 'b3',
        title: 'Legal guard',
        ref: 'guard',
        column: 2,
        values: { text: DRAFT_REPLY },
      }),
      place(FLOW_APPROVAL_BLOCK, {
        id: 'b4',
        title: 'Send this reply?',
        ref: 'yes',
        column: 3,
        row: -1,
        values: { text: DRAFT_REPLY },
      }),
      place(FLOW_GMAIL_REPLY_BLOCK, {
        id: 'b5',
        title: 'Send the reply',
        ref: 'reply',
        column: 4,
        row: -1,
        values: { how: FLOW_GMAIL_SEND, text: DRAFT_REPLY },
      }),
    ],
    lines: [
      line('b1', FLOW_OUT_PORT, 'b2'),
      line('b2', FLOW_OUT_PORT, 'b3'),
      line('b3', FLOW_PASS_PORT, 'b4'),
      line('b3', FLOW_WARN_PORT, 'b2', FLOW_DEFAULT_TRIES),
      line('b4', FLOW_YES_PORT, 'b5'),
    ],
  }
}

export const FLOW_TEMPLATES = [
  {
    name: 'Triage and tell the team',
    about: 'New tickets go through an agent. The urgent ones reach Slack and the rest get a note.',
    uses: 'Zendesk and Slack',
    build: triageAndTell,
  },
  {
    name: 'Write it, then attack it',
    about: 'One agent writes the reply and another tries to prove it wrong. If they never agree, it tells the team.',
    uses: 'Zendesk, Slack and two agents',
    build: writeThenAttack,
  },
  {
    name: 'Two looks, one message',
    about: 'Every weekday two agents look at different things at the same time and a third one joins what they found.',
    uses: 'A schedule, Slack and three agents',
    build: twoLooks,
  },
  {
    name: 'Two drafts, keep the best',
    about:
      'Two agents answer the same ticket, each in its own way. A third one keeps the best of both and you say yes.',
    uses: 'Zendesk and three agents',
    build: keepTheBest,
  },
  {
    name: 'Look it up, or ask me',
    about: 'The agent answers with your docs. If they do not say, it asks you and goes on with your answer.',
    uses: 'Zendesk and a question for you',
    build: lookItUp,
  },
  {
    name: 'Legal reply, checked',
    about: 'An agent answers a legal email, a guard sends it back until it passes, and you say yes before it goes.',
    uses: 'Gmail, a guard and your yes',
    build: legalReply,
  },
]
