export class SpeechProviderError extends Error {
  constructor(message, userMessage = null) {
    super(message)
    this.name = 'SpeechProviderError'
    this.userMessage = userMessage
  }
}
