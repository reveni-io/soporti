import {
  VOICE_ACTIVITY_END,
  VOICE_ACTIVITY_RESTART,
  VOICE_ACTIVITY_START,
  initialVoiceActivity,
  stepVoiceActivity,
} from './voice-activity.js'

const SAMPLE_INTERVAL_MS = 50
const RECORDING_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
const FALLBACK_TYPE = 'audio/webm'

function preferredRecordingType() {
  return RECORDING_TYPES.find(type => MediaRecorder.isTypeSupported(type)) ?? ''
}

export function startUtteranceRecorder({ stream, readLevel, onSpeechStart, onUtterance }) {
  let recorder = null
  let chunks = []
  let activity = initialVoiceActivity()

  function record() {
    const mimeType = preferredRecordingType()
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    chunks = []
    const collected = chunks
    recorder.ondataavailable = event => {
      if (event.data.size > 0) collected.push(event.data)
    }
    recorder.start()
  }

  function discard() {
    if (!recorder) return

    recorder.onstop = null
    if (recorder.state !== 'inactive') recorder.stop()
    recorder = null
  }

  function deliver() {
    const finished = recorder
    const parts = chunks
    recorder = null
    finished.onstop = () => onUtterance(new Blob(parts, { type: finished.mimeType || FALLBACK_TYPE }))
    finished.stop()
  }

  function sample() {
    const step = stepVoiceActivity(activity, { level: readLevel(), elapsedMs: SAMPLE_INTERVAL_MS })
    activity = step.state

    if (step.event === VOICE_ACTIVITY_START) onSpeechStart?.()
    if (step.event === VOICE_ACTIVITY_RESTART) {
      discard()
      record()
    }
    if (step.event === VOICE_ACTIVITY_END) {
      clearInterval(timer)
      deliver()
    }
  }

  record()
  const timer = setInterval(sample, SAMPLE_INTERVAL_MS)

  return {
    stop() {
      clearInterval(timer)
      discard()
    },
  }
}
