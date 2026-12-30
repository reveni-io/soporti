import { isStart } from './graph.js'
import { findEmailItems, readEmailTrigger, readNewestEmail } from './gmail-trigger.js'
import { buildScheduledTrigger, findScheduledItems } from './schedule-trigger.js'
import { findTicketItems, readTicketTrigger } from './zendesk-trigger.js'
import { FLOW_GMAIL_EMAILS_BLOCK, FLOW_SCHEDULE_BLOCK, FLOW_ZENDESK_TICKETS_BLOCK } from '../constants.js'

const SOURCES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: {
    needsTicket: true,
    needsSample: true,
    unreadable: 'Could not read that Zendesk ticket.',
    findItems: findTicketItems,
    readItem: (userId, item) => readTicketTrigger(userId, item.ref, item.messageId),
    readManual: (userId, ticket) => readTicketTrigger(userId, ticket),
    readSample: ({ subject, customer, body }) => ({ id: '', url: '', subject, customer, body }),
  },
  [FLOW_GMAIL_EMAILS_BLOCK]: {
    needsTicket: false,
    needsSample: true,
    unreadable: 'Could not read the newest email that matches the Gmail search of the flow.',
    findItems: findEmailItems,
    readItem: (userId, item) => readEmailTrigger(userId, { threadId: item.ref, messageId: item.messageId }),
    readManual: (userId, _ticket, start) => readNewestEmail(userId, start),
    readSample: ({ subject, customer, body }) => ({ id: '', url: '', subject, from: customer, body }),
  },
  [FLOW_SCHEDULE_BLOCK]: {
    needsTicket: false,
    needsSample: false,
    unreadable: 'Could not start the scheduled flow.',
    findItems: findScheduledItems,
    readItem: async (_userId, item) => item.trigger,
    readManual: async () => buildScheduledTrigger(new Date(), null),
    readSample: () => buildScheduledTrigger(new Date(), null),
  },
}

export function findTriggerSource(graph) {
  return SOURCES[graph.blocks.find(isStart).type]
}
