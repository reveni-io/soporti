import { useCallback, useEffect, useRef, useState } from 'react'
import { isUnauthorized, streamSpeech, transcribeSpeech } from '../../../../services/services.js'
import { openMicrophone } from '../../VoiceMode/microphone.js'
import { startUtteranceRecorder } from '../../VoiceMode/utterance-recorder.js'
import { createSpeechQueue } from '../../VoiceMode/speech-queue.js'
import { assistantText, spokenPart, takeSpeechChunks } from '../../VoiceMode/speech-text.js'
import { runningToolLabel } from '../../VoiceMode/running-tool.js'

export const VOICE_PHASES = {
  IDLE: 'idle',
  STARTING: 'starting',
  LISTENING: 'listening',
  TRANSCRIBING: 'transcribing',
  THINKING: 'thinking',
  SPEAKING: 'speaking',
  PAUSED: 'paused',
}

const MIC_LEVEL_GAIN = 6
const SILENT_LEVELS = Object.freeze({ level: 0, low: 0, mid: 0, high: 0 })
const BLOCKED_MESSAGE = 'Microphone access is blocked. Allow it in your browser to talk to Soporti.'
const NO_MICROPHONE_MESSAGE = 'No microphone was found. Connect one and try again.'
const START_FAILED_MESSAGE = 'Voice mode could not start'

function describeStartError(err) {
  if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') return BLOCKED_MESSAGE
  if (err?.name === 'NotFoundError') return NO_MICROPHONE_MESSAGE

  return `${START_FAILED_MESSAGE}: ${err?.message ?? 'unknown error'}.`
}

function lastErrorOf(message) {
  return message?.parts?.findLast(part => part.type === 'error')?.content ?? null
}

function closeSession(session) {
  session.queue.stop()
  session.microphone.close()
  session.audioContext.close().catch(() => {})
}

async function openSession(speechCallbacks) {
  const audioContext = new AudioContext()
  try {
    await audioContext.resume()
    const microphone = await openMicrophone(audioContext)
    const queue = createSpeechQueue({ audioContext, ...speechCallbacks })

    return { audioContext, microphone, queue }
  } catch (err) {
    audioContext.close().catch(() => {})
    throw err
  }
}

export function useVoiceConversation({ token, onLogout, messages, isLoading, onSend, onStop }) {
  const [phase, setPhase] = useState(VOICE_PHASES.IDLE)
  const [error, setError] = useState(null)
  const [isMuted, setIsMuted] = useState(false)
  const [isHearingSpeech, setIsHearingSpeech] = useState(false)
  const sessionRef = useRef(null)
  const startingRef = useRef(null)
  const utteranceRef = useRef(null)
  const turnRef = useRef(null)
  const phaseRef = useRef(phase)
  const latestRef = useRef(null)
  phaseRef.current = phase
  latestRef.current = { token, onLogout, messages, isLoading, onSend, onStop, isMuted }

  const moveTo = useCallback(next => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const resumePhase = useCallback(() => {
    return latestRef.current.isMuted ? VOICE_PHASES.PAUSED : VOICE_PHASES.LISTENING
  }, [])

  const finishTurn = useCallback(() => {
    turnRef.current = null
    moveTo(resumePhase())
  }, [moveTo, resumePhase])

  const handleIdle = useCallback(() => {
    if (!turnRef.current) return
    if (turnRef.current.streamDone) finishTurn()
    else moveTo(VOICE_PHASES.THINKING)
  }, [finishTurn, moveTo])

  const handlersRef = useRef(null)
  handlersRef.current = {
    onSpeak: () => moveTo(VOICE_PHASES.SPEAKING),
    onIdle: handleIdle,
    onError: err => {
      if (isUnauthorized(err)) latestRef.current.onLogout?.()
      else setError(err.message)
    },
  }

  const start = useCallback(async () => {
    if (sessionRef.current || startingRef.current) return

    const attempt = {}
    startingRef.current = attempt
    setError(null)
    moveTo(VOICE_PHASES.STARTING)
    try {
      const session = await openSession({
        synthesize: (text, signal) => streamSpeech(latestRef.current.token, text, signal),
        onSpeak: () => handlersRef.current.onSpeak(),
        onIdle: () => handlersRef.current.onIdle(),
        onError: err => handlersRef.current.onError(err),
      })
      if (startingRef.current !== attempt) return closeSession(session)

      sessionRef.current = session
      moveTo(resumePhase())
    } catch (err) {
      if (startingRef.current !== attempt) return

      setError(describeStartError(err))
      moveTo(VOICE_PHASES.IDLE)
    } finally {
      if (startingRef.current === attempt) startingRef.current = null
    }
  }, [moveTo, resumePhase])

  const end = useCallback(() => {
    startingRef.current = null
    utteranceRef.current = null
    if (sessionRef.current) closeSession(sessionRef.current)
    sessionRef.current = null
    turnRef.current = null
    setError(null)
    moveTo(VOICE_PHASES.IDLE)
  }, [moveTo])

  const beginTurn = useCallback(
    spoken => {
      setError(null)
      turnRef.current = {
        baseCount: latestRef.current.messages.length,
        consumed: 0,
        isFirstChunk: true,
        streamDone: false,
      }
      moveTo(VOICE_PHASES.THINKING)
      latestRef.current.onSend(spoken)
    },
    [moveTo]
  )

  const sendUtterance = useCallback(
    async audio => {
      if (phaseRef.current !== VOICE_PHASES.LISTENING) return

      const { token: currentToken, onLogout: logout } = latestRef.current
      const utterance = {}
      utteranceRef.current = utterance
      moveTo(VOICE_PHASES.TRANSCRIBING)
      try {
        const { text } = await transcribeSpeech(currentToken, audio)
        if (utteranceRef.current !== utterance || !sessionRef.current) return

        utteranceRef.current = null
        const spoken = text?.trim()
        if (!spoken) return moveTo(resumePhase())

        beginTurn(spoken)
      } catch (err) {
        if (utteranceRef.current !== utterance) return

        utteranceRef.current = null
        if (isUnauthorized(err)) return logout?.()

        setError(err.message)
        moveTo(resumePhase())
      }
    },
    [beginTurn, moveTo, resumePhase]
  )

  const interrupt = useCallback(() => {
    utteranceRef.current = null
    sessionRef.current?.queue.stop()
    if (latestRef.current.isLoading) latestRef.current.onStop()
    turnRef.current = null
    moveTo(resumePhase())
  }, [moveTo, resumePhase])

  const toggleMute = useCallback(() => {
    const muted = !latestRef.current.isMuted
    latestRef.current.isMuted = muted
    setIsMuted(muted)
    if (muted && phaseRef.current === VOICE_PHASES.LISTENING) moveTo(VOICE_PHASES.PAUSED)
    if (!muted && phaseRef.current === VOICE_PHASES.PAUSED) moveTo(VOICE_PHASES.LISTENING)
  }, [moveTo])

  const readSpeech = useCallback(() => {
    if (phaseRef.current !== VOICE_PHASES.SPEAKING || !sessionRef.current) return SILENT_LEVELS

    return sessionRef.current.queue.readLevels()
  }, [])

  const readActivity = useCallback(() => {
    const session = sessionRef.current
    if (!session) return 0
    if (phaseRef.current === VOICE_PHASES.SPEAKING) return session.queue.readLevels().level
    if (phaseRef.current !== VOICE_PHASES.LISTENING) return 0

    return Math.min(1, session.microphone.readLevel() * MIC_LEVEL_GAIN)
  }, [])

  useEffect(() => {
    const session = sessionRef.current
    if (phase !== VOICE_PHASES.LISTENING || !session) return

    const recorder = startUtteranceRecorder({
      stream: session.microphone.stream,
      readLevel: session.microphone.readLevel,
      onSpeechStart: () => setIsHearingSpeech(true),
      onUtterance: audio => {
        setIsHearingSpeech(false)
        sendUtterance(audio)
      },
    })

    return () => {
      recorder.stop()
      setIsHearingSpeech(false)
    }
  }, [phase, sendUtterance])

  useEffect(() => {
    const turn = turnRef.current
    const session = sessionRef.current
    if (!turn || !session || messages.length <= turn.baseCount) return

    const answer = messages.at(-1)
    const spoken = spokenPart(assistantText(answer))
    const { chunks, consumed } = takeSpeechChunks(spoken.text, turn.consumed, {
      final: spoken.isComplete || !isLoading,
      isFirstChunk: turn.isFirstChunk,
    })
    turn.consumed = consumed
    if (chunks.length > 0) turn.isFirstChunk = false
    chunks.forEach(chunk => session.queue.speak(chunk))
    if (isLoading) return

    turn.streamDone = true
    const failure = lastErrorOf(answer)
    if (failure) setError(failure)
    if (!session.queue.isBusy()) finishTurn()
  }, [messages, isLoading, finishTurn])

  useEffect(() => {
    if (!token) end()
  }, [token, end])

  useEffect(() => {
    return () => {
      startingRef.current = null
      if (sessionRef.current) closeSession(sessionRef.current)
      sessionRef.current = null
    }
  }, [])

  const isTurnActive = Boolean(turnRef.current) && messages.length > (turnRef.current?.baseCount ?? Infinity)

  return {
    phase,
    error,
    activity: isTurnActive ? runningToolLabel(messages.at(-1)) : null,
    isMuted,
    isHearingSpeech,
    start,
    end,
    interrupt,
    toggleMute,
    readSpeech,
    readActivity,
  }
}
