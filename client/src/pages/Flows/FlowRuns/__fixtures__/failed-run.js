import { FLOW_RUN_FAILED, FLOW_SLACK_MESSAGE_BLOCK } from '../../../../constants.js'

export const failedRunGraphFixture = {
  blocks: [{ id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Slack message' }],
  lines: [],
}

export const failedRunFixture = {
  id: 9,
  status: FLOW_RUN_FAILED,
  steps: [{ blockId: 's', error: 'Slack said not_in_channel.' }],
}
