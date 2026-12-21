import { getTicket } from '../zendesk/client.js'

const CUSTOMER_ROLE = 'end-user'

function findCustomerMessage(comments) {
  const fromCustomer = comments.filter(comment => comment.public && comment.authorRole === CUSTOMER_ROLE)

  return fromCustomer.at(-1) ?? comments[0] ?? null
}

export async function readTicketTrigger(userId, reference) {
  const ticket = await getTicket(userId, reference)

  return {
    id: String(ticket.id),
    url: ticket.url,
    subject: ticket.subject,
    customer: ticket.requester?.name ?? '',
    body: findCustomerMessage(ticket.comments)?.body ?? '',
  }
}
