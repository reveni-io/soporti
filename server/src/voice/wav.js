const CHANNELS = 1
const BITS_PER_SAMPLE = 16
const BITS_PER_BYTE = 8
const PCM_FORMAT = 1
const FMT_CHUNK_BYTES = 16
const RIFF_HEADER_REST_BYTES = 36
const UINT16_BYTES = 2
const UINT32_BYTES = 4

function headerFields(dataBytes, sampleRate) {
  const blockAlign = (CHANNELS * BITS_PER_SAMPLE) / BITS_PER_BYTE

  return [
    ['RIFF'],
    [RIFF_HEADER_REST_BYTES + dataBytes, UINT32_BYTES],
    ['WAVE'],
    ['fmt '],
    [FMT_CHUNK_BYTES, UINT32_BYTES],
    [PCM_FORMAT, UINT16_BYTES],
    [CHANNELS, UINT16_BYTES],
    [sampleRate, UINT32_BYTES],
    [sampleRate * blockAlign, UINT32_BYTES],
    [blockAlign, UINT16_BYTES],
    [BITS_PER_SAMPLE, UINT16_BYTES],
    ['data'],
    [dataBytes, UINT32_BYTES],
  ]
}

function encodeField([value, bytes]) {
  if (typeof value === 'string') return Buffer.from(value, 'ascii')

  const field = Buffer.alloc(bytes)
  field.writeUIntLE(value, 0, bytes)

  return field
}

export function pcmToWav(pcm, sampleRate) {
  return Buffer.concat([...headerFields(pcm.length, sampleRate).map(encodeField), pcm])
}
