import { getFlowTemplates } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { FLOW_SCHEDULE_BLOCK } from '../../../../../constants.js'
import { initialValues } from '../../../block-fields.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

const NO_TEMPLATES = []

function neverPoll() {
  return false
}

function withOwnTimezone(block) {
  if (block.type !== FLOW_SCHEDULE_BLOCK || block.values.timezone) return block

  return { ...block, values: { ...block.values, ...initialValues(FLOW_SCHEDULE_BLOCK) } }
}

function toCard(template) {
  const { graph } = template

  return {
    key: template.id,
    name: template.name,
    about: template.about,
    uses: 'Shared in Soporti',
    build: () => ({ ...graph, blocks: graph.blocks.map(withOwnTimezone) }),
  }
}

export function useFlowTemplates(token, onLogout) {
  const { data, loading } = usePolledResource(getFlowTemplates, {
    token,
    intervalMs: 0,
    shouldPoll: neverPoll,
    onLogout,
  })
  const shared = data?.templates ?? NO_TEMPLATES

  return { templates: [...shared.map(toCard), ...FLOW_TEMPLATES], loading }
}
