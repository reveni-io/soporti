import { useEffect, useRef } from 'react'
import { useUpdateNodeInternals } from '@xyflow/react'

export function useRefreshedPorts(id, ports) {
  const updateNodeInternals = useUpdateNodeInternals()
  const portIds = ports.map(port => port.id).join()
  const measuredPorts = useRef(portIds)

  useEffect(() => {
    if (measuredPorts.current === portIds) return

    measuredPorts.current = portIds
    updateNodeInternals(id)
  }, [id, portIds, updateNodeInternals])
}
