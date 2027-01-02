export const idleReviewActivityFixture = {
  concurrency: 1,
  webhookConfigured: true,
  running: [],
  waiting: [],
  lastFinishedAt: null,
}

export const runningReviewFixture = {
  jobId: 7,
  reviewId: 40,
  kind: 'review_requested',
  repoFullName: 'acme/shop',
  prNumber: 1284,
  title: 'Refund the shipping cost on partial returns',
  requestedBy: 'jun-park',
  restarts: 0,
  startedAt: '2027-01-01T11:54:00Z',
  step: 'finding',
  passesDone: 6,
  passesTotal: 49,
  checksDone: 0,
  checksTotal: 0,
  changedFiles: 42,
}
