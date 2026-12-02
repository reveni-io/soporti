import { SCHEDULE_DAILY, SCHEDULE_HOURLY, SCHEDULE_MONTHLY, SCHEDULE_WEEKLY } from '../../../constants.js'

export const SCHEDULE_EXAMPLES = [
  {
    id: 'failed-payments',
    title: 'Failed payments digest',
    summary: 'Failed payments of the last 24 hours, by merchant and error code.',
    question:
      'Which payments failed in the last 24 hours? Group them by merchant and by error code, and flag any merchant with more than 5 failures.\n\nIf nothing failed, answer in one line and stop there.',
    frequency: SCHEDULE_DAILY,
    hour: 9,
    minute: 0,
  },
  {
    id: 'checkout-errors',
    title: 'New checkout errors',
    summary: 'New unresolved Sentry issues in checkout since the last hour.',
    question:
      'Check Sentry for new unresolved issues in the checkout since the last hour. For each one, give the error, how many users it hit and a link.\n\nIf there are none, say so in one line.',
    frequency: SCHEDULE_HOURLY,
    hour: 9,
    minute: 15,
  },
  {
    id: 'stale-pull-requests',
    title: 'Pull requests waiting for review',
    summary: 'Pull requests open for more than 3 days, with who should look at them.',
    question:
      'Which pull requests have been open for more than 3 days without a review? List them by repository with their author, their age and a link.',
    frequency: SCHEDULE_WEEKLY,
    weekday: 5,
    hour: 17,
    minute: 30,
  },
  {
    id: 'monthly-churn',
    title: 'Monthly churn report',
    summary: 'Merchants that stopped processing returns compared with last month.',
    question:
      'Which merchants stopped processing returns this month compared with last month? Sort them by the volume lost and give the last date each one processed a return.',
    frequency: SCHEDULE_MONTHLY,
    monthDay: 1,
    hour: 8,
    minute: 0,
  },
]
