import { describe, it, expect, afterEach } from 'vitest'
import { vi } from 'vitest'
import { FakeAudioContext, installFakeAudio } from '../../../__tests__/fake-audio.js'
import { openMicrophone } from './microphone.js'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('openMicrophone', () => {
  it('asks for the microphone with echo cancellation and measures its level', async () => {
    const { getUserMedia, stream } = installFakeAudio()
    const context = new FakeAudioContext()
    context.inputLevel = 0.25

    const microphone = await openMicrophone(context)

    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
    expect(microphone.stream).toBe(stream)
    expect(microphone.readLevel()).toBeCloseTo(0.25)
  })

  it('releases the microphone when closed', async () => {
    const { stream } = installFakeAudio()
    const context = new FakeAudioContext()

    const microphone = await openMicrophone(context)
    microphone.close()

    expect(stream.track.stop).toHaveBeenCalledTimes(1)
    expect(context.streamSource.disconnect).toHaveBeenCalledTimes(1)
  })
})
