const CHANNEL_LABELS = {
  web: 'Web chat',
  slack: 'Slack',
  schedule: 'Schedules',
  pr_review: 'PR reviews',
  pr_mention: 'PR mentions',
  pr_review_verify: 'PR review verification',
  pr_review_reply: 'PR review replies',
  auto_diagnose: 'Ticket auto-diagnose',
  mcp: 'MCP',
  video_storyboard: 'Video storyboards',
  video: 'Video generation',
  video_brief: 'Video briefs',
  analytics: 'Analytics charts',
}

const SOURCE_LABELS = {
  web: 'Web',
  slack: 'Slack',
}

export function channelLabel(channel) {
  return CHANNEL_LABELS[channel] ?? channel
}

export function sourceLabel(source) {
  return SOURCE_LABELS[source] ?? source
}
