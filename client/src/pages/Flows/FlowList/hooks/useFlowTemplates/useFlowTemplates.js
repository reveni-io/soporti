import { getFlowTemplates } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

const NO_TEMPLATES = []

function neverPoll() {
  return false
}

function toCard(template) {
  return {
    key: template.id,
    name: template.name,
    about: template.about,
    uses: 'Shared in Soporti',
    build: () => template.graph,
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
