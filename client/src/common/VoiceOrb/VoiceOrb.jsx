import { useRef } from 'react'
import { useParticleOrb } from '../../hooks/useParticleOrb/useParticleOrb.js'
import './VoiceOrb.css'

export default function VoiceOrb({ phase, isThinking, readLevel }) {
  const canvasRef = useRef(null)
  useParticleOrb(canvasRef, { isThinking, readLevel })

  return (
    <div className={`voice-orb voice-orb--${phase}`} aria-hidden="true">
      <canvas ref={canvasRef} className="voice-orb__canvas" />
    </div>
  )
}
