import { getFlowTemplates } from '../../../../../services/services.js'
import { useAuthedConfig } from '../../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { FLOW_SCHEDULE_BLOCK } from '../../../../../constants.js'
import { initialValues } from '../../../block-fields.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

const NO_TEMPLATES = []

const SHARED_TEMPLATE_USES = 'Shared in Soporti'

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
    uses: SHARED_TEMPLATE_USES,
    build: () => ({ ...graph, blocks: graph.blocks.map(withOwnTimezone) }),
  }
}

export function useFlowTemplates(token, onLogout) {
  const { config, error } = useAuthedConfig(getFlowTemplates, token, onLogout)
  const shared = config?.templates ?? NO_TEMPLATES

  return { templates: [...shared.map(toCard), ...FLOW_TEMPLATES], loading: !config && !error }
}
