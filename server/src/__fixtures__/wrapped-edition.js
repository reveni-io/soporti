export const wrappedEditionFixture = {
  year: 2031,
  from: '2031-03-03',
  to: '2031-06-27',
  timeZone: 'Europe/Lisbon',
  totals: { runs: 4210, agentHours: 61, people: 18, modelRequests: 30120, medianRunSeconds: 19, errorRatePercent: 1.2 },
  weeklyRuns: [
    { week: '2031-03-03', runs: 40 },
    { week: '2031-04-14', runs: 310 },
    { week: '2031-06-23', runs: 520 },
  ],
  weeklyPeople: { min: 6, max: 14, since: '2031-03-24' },
  channels: [
    { channel: 'web', runs: 2100 },
    { channel: 'slack', runs: 900 },
  ],
  speed: { prReviewSeconds: 21, videoMinutes: 4 },
  reviews: {
    prs: 380,
    repos: 7,
    topRepos: [
      { repo: 'api', prs: 160 },
      { repo: 'storefront', prs: 90 },
    ],
    mostReviewed: { repo: 'api', number: 512, reviews: 14, repoReviewsPerPr: 3 },
    newcomer: { repo: 'ui-kit', prs: 12, days: 5 },
  },
  diagnoses: {
    tickets: 120,
    medianSeconds: 48,
    agentHours: 2.5,
    perWorkingDay: 1.5,
    monthly: [
      { month: '2031-03', tickets: 30, partial: false },
      { month: '2031-06', tickets: 22, partial: true },
    ],
  },
  zendesk: { notes: 900, ticketReads: 2400, fromSchedulesPercent: 70, peakWeek: { week: '2031-05-05', notes: 140 } },
  rushHour: {
    busiestDay: { day: 'Tuesday', runs: 820 },
    peakHours: [10, 15],
    peakHourRuns: 300,
    workingHours: { from: 9, to: 18, minRuns: 150 },
    weekend: { saturday: 40, sunday: 31 },
    night: { minRuns: 5, maxRuns: 20 },
  },
  awards: [
    { award: 'most_runs', winners: ['Ada Lovelace'], value: 640 },
    { award: 'channels', winners: ['Grace Hopper', 'Alan Turing'], value: 3 },
  ],
}
