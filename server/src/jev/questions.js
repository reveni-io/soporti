const JEV_QUESTION_CHOICE = 'choice'

function toApiQuestion(question) {
  return {
    type: JEV_QUESTION_CHOICE,
    instructions: { question: question.text },
    criteria: Object.fromEntries(question.answers.map(answer => [answer.label, null])),
  }
}

function isBelow(confidence, minConfidence) {
  return minConfidence !== null && confidence < minConfidence
}

function readAnswer(question, answer, minConfidence) {
  const label = typeof answer?.choice === 'string' ? answer.choice : null
  const reported = Number(answer?.confidence ?? 0)
  const confidence = Number.isFinite(reported) ? reported : 0

  return {
    questionId: question.id,
    question: question.text,
    answer: label,
    confidence,
    flagged: question.answers.some(option => option.label === label && option.flag),
    unsure: label === null || isBelow(confidence, minConfidence),
  }
}

export function buildJevQuestions(questions) {
  return Object.fromEntries(questions.map(question => [question.id, toApiQuestion(question)]))
}

export function readJevAnswers(questions, answers, minConfidence) {
  return questions.map(question => readAnswer(question, answers?.[question.id], minConfidence))
}
