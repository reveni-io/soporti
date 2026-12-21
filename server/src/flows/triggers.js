import { isStart } from './graph.js'
import { buildScheduledTrigger, findScheduledItems } from './schedule-trigger.js'
import { findTicketItems, readTicketTrigger } from './zendesk-trigger.js'

const SOURCES = {
  zendesk_tickets: {
    needsTicket: true,
    findItems: findTicketItems,
    readItem: (userId, item) => readTicketTrigger(userId, item.ref),
    readManual: (userId, ticket) => readTicketTrigger(userId, ticket),
    readSample: ({ subject, customer, body }) => ({ id: '', url: '', subject, customer, body }),
  },
  schedule: {
    needsTicket: false,
    findItems: findScheduledItems,
    readItem: async (_userId, item) => item.trigger,
    readManual: async () => buildScheduledTrigger(new Date(), null),
    readSample: () => buildScheduledTrigger(new Date(), null),
  },
}

export function findTriggerSource(graph) {
  return SOURCES[graph.blocks.find(isStart).type]
}
