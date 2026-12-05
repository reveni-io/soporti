import { useRollingNumber } from '../hooks/useRollingNumber/useRollingNumber.js'
import { formatNumber } from '../wrapped-format.js'
import './RollingNumber.css'

const ENTER_DELAY_MS = 350
const STEP_DELAY_MS = 110

export default function RollingNumber({ value, decimals = 0, step = 0 }) {
  const current = useRollingNumber(value, { delayMs: ENTER_DELAY_MS + step * STEP_DELAY_MS })

  return (
    <span className="rolling-number">
      <span aria-hidden="true">{formatNumber(current, decimals)}</span>
      <span className="rolling-number__final">{formatNumber(value, decimals)}</span>
    </span>
  )
}
