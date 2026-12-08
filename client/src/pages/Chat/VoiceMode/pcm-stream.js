const BYTES_PER_SAMPLE = 2
const FULL_SCALE = 32_768
const SAMPLE_RATE_RE = /rate=(\d+)/

export function readSampleRate(contentType) {
  return Number(SAMPLE_RATE_RE.exec(contentType ?? '')?.[1] ?? 0)
}

export function decodePcm(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const samples = new Float32Array(Math.floor(bytes.byteLength / BYTES_PER_SAMPLE))
  for (let index = 0; index < samples.length; index++) {
    samples[index] = view.getInt16(index * BYTES_PER_SAMPLE, true) / FULL_SCALE
  }

  return samples
}

function concatBytes(head, tail) {
  const joined = new Uint8Array(head.length + tail.length)
  joined.set(head)
  joined.set(tail, head.length)

  return joined
}

export function createPcmCollector(minSamples) {
  let held = new Uint8Array(0)

  function take(isFinal) {
    const usable = held.length - (held.length % BYTES_PER_SAMPLE)
    if (usable === 0) return null
    if (!isFinal && usable < minSamples * BYTES_PER_SAMPLE) return null

    const samples = decodePcm(held.subarray(0, usable))
    held = held.slice(usable)
    return samples
  }

  return {
    push(bytes) {
      held = concatBytes(held, bytes)
      return take(false)
    },
    flush() {
      return take(true)
    },
  }
}
