const DATA_TOOLS_RESERVED = 'the data tools run only in the correctness and spec passes'
const OVERVIEW_TOOLS_RESERVED = 'this tool runs only for the overview agent'

export function selectPassTools(toolkit, diffTools, { withDataTools = false, withOverviewTools = false } = {}) {
  return [
    ...toolkit.repoTools,
    ...diffTools,
    ...grantTools(toolkit.dataTools, withDataTools, DATA_TOOLS_RESERVED),
    ...grantTools(toolkit.overviewTools, withOverviewTools, OVERVIEW_TOOLS_RESERVED),
  ]
}

function grantTools(tools, isGranted, reason) {
  if (isGranted) return tools

  return tools.map(tool => ({ ...tool, invoke: async () => `${tool.name} is not available to you: ${reason}.` }))
}
