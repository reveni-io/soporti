import { useEffect, useRef } from 'react'
import { AVATAR_STATUS, useAvatarScene } from '../../hooks/useAvatarScene/useAvatarScene.js'
import './VoiceAvatar.css'

export default function VoiceAvatar({ token, onLogout, version, readSpeech, isThinking, onUnavailable }) {
  const canvasRef = useRef(null)
  const status = useAvatarScene(canvasRef, { token, onLogout, version, readSpeech, isThinking })

  useEffect(() => {
    if (status === AVATAR_STATUS.FAILED) onUnavailable()
  }, [status, onUnavailable])

  return (
    <div className={`voice-avatar voice-avatar--${status}`}>
      <canvas ref={canvasRef} className="voice-avatar__canvas" aria-label="Soporti's avatar" role="img" />
    </div>
  )
}
