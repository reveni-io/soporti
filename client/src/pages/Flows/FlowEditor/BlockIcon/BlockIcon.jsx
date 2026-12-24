import Icon from '../../../../common/Icon/Icon.jsx'
import IntegrationIcon from '../../../../common/IntegrationIcon/IntegrationIcon.jsx'

export default function BlockIcon({ definition, size }) {
  if (definition.brand) return <IntegrationIcon id={definition.icon} size={size} />

  return <Icon name={definition.icon} size={size} />
}
