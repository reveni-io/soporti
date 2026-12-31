import { useVoicePreview } from '../../../../hooks/useVoicePreview/useVoicePreview.js'
import { getSceneVoice } from '../../../../services/services.js'

const UNSAVED_ERROR = 'Your last change is not saved yet, so it cannot be read aloud.'

export function useSceneVoice({ token, videoId, editor, onLogout }) {
  async function load(sceneId) {
    if (!(await editor.flush())) throw new Error(UNSAVED_ERROR)

    return getSceneVoice(token, videoId, sceneId)
  }

  return useVoicePreview({ load, onLogout })
}
