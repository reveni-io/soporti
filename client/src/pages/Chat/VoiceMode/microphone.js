const MICROPHONE_CONSTRAINTS = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }
const ANALYSER_FFT_SIZE = 1024

function rootMeanSquare(samples) {
  let sum = 0
  for (const sample of samples) sum += sample * sample

  return Math.sqrt(sum / samples.length)
}

export async function openMicrophone(audioContext) {
  const stream = await navigator.mediaDevices.getUserMedia(MICROPHONE_CONSTRAINTS)
  const source = audioContext.createMediaStreamSource(stream)
  const analyser = audioContext.createAnalyser()
  analyser.fftSize = ANALYSER_FFT_SIZE
  source.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)

  return {
    stream,
    readLevel() {
      analyser.getFloatTimeDomainData(samples)
      return rootMeanSquare(samples)
    },
    close() {
      source.disconnect()
      stream.getTracks().forEach(track => track.stop())
    },
  }
}
