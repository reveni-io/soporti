import { getFlowTemplates } from '../../../../../services/services.js'
import { useAuthedResource } from '../../../../../hooks/useAuthedResource/useAuthedResource.js'
import { FLOW_TEMPLATES } from '../../flow-templates.js'

const NO_TEMPLATES = []

function toCard(template) {
  return {
    key: template.id,
    name: template.name,
    about: template.about,
    uses: 'Shared in Soporti',
    build: () => template.graph,
  }
}

export function useFlowTemplates(token) {
  const shared = useAuthedResource(getFlowTemplates, { key: 'templates', token, initialValue: NO_TEMPLATES })

  return { templates: [...shared.map(toCard), ...FLOW_TEMPLATES] }
}
