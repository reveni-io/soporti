export function transcriptionUsage(usage) {
  if (usage?.type === 'duration') return { details: { input_audio_seconds: usage.seconds } }
  if (usage?.type === 'tokens') return { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens }

  return null
}

export function speechUsage(usage) {
  if (!usage) return null

  const cached = usage.input_token_details?.cached_tokens ?? 0
  const output = usage.output_token_details ?? {}

  return {
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    details: {
      input: Math.max((usage.input_tokens ?? 0) - cached, 0),
      input_cache_read: cached,
      output: output.text_tokens ?? 0,
      output_audio: output.audio_tokens ?? 0,
    },
  }
}
