export const failedRunGraphFixture = { blocks: [{ id: 's', type: 'slack_message', title: 'Slack message' }], lines: [] }

export const failedRunFixture = {
  id: 9,
  status: 'failed',
  steps: [{ blockId: 's', error: 'Slack said not_in_channel.' }],
}
