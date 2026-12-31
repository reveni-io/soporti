export class SpeechProviderError extends Error {
  constructor(message, { userMessage = null, upstreamStatus = null } = {}) {
    super(message)
    this.name = 'SpeechProviderError'
    this.userMessage = userMessage
    this.upstreamStatus = upstreamStatus
  }
}
