import { describe, it, expect, vi, beforeEach } from 'vitest'
import { z } from 'zod'

const anthropicFactory = vi.fn()
const innerModel = {
  specificationVersion: 'v3',
  provider: 'anthropic.messages',
  supportedUrls: { 'image/*': [/^https?:\/\/.*$/] },
  doGenerate: vi.fn(),
  doStream: vi.fn(),
}
const createAnthropic = vi.fn(opts => {
  anthropicFactory(opts)
  return modelId => ({ ...innerModel, modelId })
})
vi.mock('@ai-sdk/anthropic', async importOriginal => ({ ...(await importOriginal()), createAnthropic }))

const aisdk = vi.fn(rawModel => ({ wrapped: rawModel }))
vi.mock('@openai/agents-extensions/ai-sdk', async importOriginal => ({ ...(await importOriginal()), aisdk }))

const getAnthropicApiKey = vi.fn()
const getAnthropicModel = vi.fn()
vi.mock('./settings.js', () => ({ getAnthropicApiKey, getAnthropicModel }))

const provider = await import('./anthropic.js')

const CONTEXT_WINDOW_TOKENS = 1_000_000
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUg=='
const SCREENSHOT_URL = 'https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/frame.png'

beforeEach(() => {
  anthropicFactory.mockReset()
  createAnthropic.mockClear()
  aisdk.mockClear()
  getAnthropicApiKey.mockReset()
  getAnthropicModel.mockReset()
  innerModel.doGenerate.mockReset()
  innerModel.doStream.mockReset()
})

function anthropicMessageResponse() {
  return new Response(
    JSON.stringify({
      type: 'message',
      id: 'msg_1',
      role: 'assistant',
      model: 'claude-opus-5',
      content: [{ type: 'text', text: 'ok' }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  )
}

function anthropicSseResponse(blocks, stopReason) {
  const events = [
    {
      type: 'message_start',
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [],
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    ...blocks.flatMap((block, index) => anthropicSseBlock(block, index)),
    { type: 'message_delta', delta: { stop_reason: stopReason }, usage: { output_tokens: 1 } },
    { type: 'message_stop' },
  ]
  const body = events.map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')

  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function anthropicSseBlock(block, index) {
  if (block.type === 'thinking') {
    return [
      { type: 'content_block_start', index, content_block: { type: 'thinking', thinking: '' } },
      { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: block.signature } },
      { type: 'content_block_stop', index },
    ]
  }
  if (block.type === 'tool_use') {
    return [
      {
        type: 'content_block_start',
        index,
        content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
      },
      { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: block.json } },
      { type: 'content_block_stop', index },
    ]
  }

  return [
    { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } },
    { type: 'content_block_stop', index },
  ]
}

async function readStream(stream) {
  const parts = []
  for await (const part of stream) parts.push(part)

  return parts
}

function streamOf(parts) {
  return new ReadableStream({
    start(controller) {
      parts.forEach(part => controller.enqueue(part))
      controller.close()
    },
  })
}

function anthropicToolSearchTurnResponse() {
  return new Response(
    JSON.stringify({
      type: 'message',
      id: 'msg_0',
      role: 'assistant',
      model: 'claude-haiku-5-5',
      content: [
        { type: 'thinking', thinking: '', signature: 'sig-before-search' },
        {
          type: 'server_tool_use',
          id: 'srvtoolu_1',
          name: 'tool_search_tool_bm25',
          input: { query: 'zendesk ticket' },
        },
        {
          type: 'tool_search_tool_result',
          tool_use_id: 'srvtoolu_1',
          content: {
            type: 'tool_search_tool_search_result',
            tool_references: [{ type: 'tool_reference', tool_name: 'zendesk_get_ticket' }],
          },
        },
        { type: 'thinking', thinking: '', signature: 'sig-after-search' },
        { type: 'tool_use', id: 'toolu_1', name: 'zendesk_get_ticket', input: { ticket: '239806' } },
      ],
      stop_reason: 'tool_use',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  )
}

describe('the anthropic provider descriptor', () => {
  it('is registered as anthropic and never round-trips a continuation token', () => {
    expect(provider.id).toBe('anthropic')
    expect(provider.label).toBe('Anthropic')
    expect(provider.continuationToken).toBe(false)
  })

  it('replays the stored thinking, so a follow-up message reads the earlier turns from the cache', () => {
    expect(provider.replaysReasoning).toBe(true)
  })
})

describe('isConfigured', () => {
  it('accepts a caller own model instead of the globally stored one', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue(null)

    expect(await provider.isConfigured({ modelId: 'claude-sonnet-5' })).toBe(true)
    expect(getAnthropicModel).not.toHaveBeenCalled()
  })

  it('requires both the key and the model', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-opus-5')
    expect(await provider.isConfigured()).toBe(true)

    getAnthropicModel.mockResolvedValue(null)
    expect(await provider.isConfigured()).toBe(false)

    getAnthropicApiKey.mockResolvedValue(null)
    getAnthropicModel.mockResolvedValue('claude-opus-5')
    expect(await provider.isConfigured()).toBe(false)
  })
})

describe('buildModel', () => {
  it('wraps the ai-sdk model built from the stored key and model id', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-opus-5')

    const { modelId } = await provider.buildModel()

    const [[adapted]] = aisdk.mock.calls
    expect(modelId).toBe('claude-opus-5')
    expect(anthropicFactory).toHaveBeenCalledTimes(1)
    expect(anthropicFactory).toHaveBeenCalledWith({ apiKey: 'sk-ant-abc' })
    expect(aisdk).toHaveBeenCalledTimes(1)
    expect(adapted.provider).toBe('anthropic.messages')
    expect(adapted.modelId).toBe('claude-opus-5')
  })

  it('rebuilds against the current key so rotation needs no restart', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-old')
    getAnthropicModel.mockResolvedValue('claude-opus-5')
    await provider.buildModel()

    getAnthropicApiKey.mockResolvedValue('sk-ant-new')
    await provider.buildModel()

    expect(anthropicFactory).toHaveBeenNthCalledWith(1, { apiKey: 'sk-ant-old' })
    expect(anthropicFactory).toHaveBeenNthCalledWith(2, { apiKey: 'sk-ant-new' })
  })

  it('throws a clear error when no key is configured', async () => {
    getAnthropicApiKey.mockResolvedValue(null)
    await expect(provider.buildModel()).rejects.toThrow(/API key not configured/i)
  })

  it('throws a clear error when the model is not configured', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue(null)
    await expect(provider.buildModel()).rejects.toThrow(/model not configured/i)
  })

  it('builds an overriding model id instead of the stored one', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-opus-5')

    const { modelId } = await provider.buildModel({ modelId: 'claude-sonnet-5' })

    const [[adapted]] = aisdk.mock.calls
    expect(modelId).toBe('claude-sonnet-5')
    expect(adapted.modelId).toBe('claude-sonnet-5')
  })

  it('falls back to the stored model when the override is null', async () => {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-opus-5')

    const { modelId } = await provider.buildModel({ modelId: null })

    expect(modelId).toBe('claude-opus-5')
  })

  it('still refuses an override when no key is configured', async () => {
    getAnthropicApiKey.mockResolvedValue(null)
    await expect(provider.buildModel({ modelId: 'claude-sonnet-5' })).rejects.toThrow(/API key not configured/i)
  })
})

describe('the model handed to the adapter', () => {
  async function buildWrappedModel() {
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-opus-5')

    await provider.buildModel()
    return aisdk.mock.calls.at(-1)[0]
  }

  function screenshotToolMessage(value) {
    return {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: 'call_1',
          toolName: 'get_figma_screenshot',
          output: { type: 'content', value },
        },
      ],
    }
  }

  it('exposes the identity of the anthropic model it wraps', async () => {
    const wrapped = await buildWrappedModel()

    expect(wrapped.specificationVersion).toBe('v3')
    expect(wrapped.provider).toBe('anthropic.messages')
    expect(wrapped.modelId).toBe('claude-opus-5')
    expect(wrapped.supportedUrls).toBe(innerModel.supportedUrls)
  })

  it.each(['doGenerate', 'doStream'])(
    'turns the media parts of a tool result into anthropic image parts on %s',
    async method => {
      const result = { content: [], stream: streamOf([]) }
      innerModel[method].mockResolvedValue(result)
      const wrapped = await buildWrappedModel()
      const base64Part = { type: 'media', data: PNG_BASE64, mediaType: 'image/png' }
      const urlPart = { type: 'media', data: SCREENSHOT_URL, mediaType: 'image/*' }
      const prompt = [screenshotToolMessage([{ type: 'text', text: '{"nodeId":"1:2"}' }, base64Part, urlPart])]

      const returned = await wrapped[method]({ prompt, maxOutputTokens: 512 })

      expect(returned.content).toBe(result.content)
      expect(innerModel[method]).toHaveBeenCalledTimes(1)
      const [sent] = innerModel[method].mock.calls[0]
      expect(sent.maxOutputTokens).toBe(512)
      expect(sent.prompt[0].content[0].output.value).toEqual([
        { type: 'text', text: '{"nodeId":"1:2"}' },
        { type: 'image-data', data: PNG_BASE64, mediaType: 'image/png' },
        { type: 'image-url', url: SCREENSHOT_URL },
      ])
      expect(prompt[0].content[0].output.value[1]).toBe(base64Part)
      expect(base64Part).toEqual({ type: 'media', data: PNG_BASE64, mediaType: 'image/png' })
    }
  )

  it.each(['doGenerate', 'doStream'])('passes every other message and part through untouched on %s', async method => {
    innerModel[method].mockResolvedValue({ content: [], stream: streamOf([]) })
    const wrapped = await buildWrappedModel()
    const userMessage = { role: 'user', content: [{ type: 'text', text: 'show me the frame' }] }
    const assistantMessage = {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: 'call_1', toolName: 'get_figma_screenshot', input: {} }],
    }
    const textResult = {
      type: 'tool-result',
      toolCallId: 'call_2',
      toolName: 'search',
      output: { type: 'text', value: 'ok' },
    }
    const approval = { type: 'tool-approval-response', approvalId: 'approval_1', approved: true }
    const svgPart = { type: 'media', data: 'PHN2Zz48L3N2Zz4=', mediaType: 'image/svg+xml' }
    const imagePart = { type: 'image-data', data: PNG_BASE64, mediaType: 'image/png' }
    const toolMessage = screenshotToolMessage([svgPart, imagePart])
    toolMessage.content.push(textResult, approval)
    const tools = [{ type: 'function', name: 'search', inputSchema: {} }]

    await wrapped[method]({ prompt: [userMessage, assistantMessage, toolMessage], tools })

    expect(innerModel[method]).toHaveBeenCalledTimes(1)
    const [sent] = innerModel[method].mock.calls[0]
    expect(sent.tools).toEqual(tools)
    expect(sent.prompt[0]).toBe(userMessage)
    expect(sent.prompt[1]).toBe(assistantMessage)
    expect(sent.prompt[2].content[0].output.value[0]).toBe(svgPart)
    expect(sent.prompt[2].content[0].output.value[1]).toBe(imagePart)
    expect(sent.prompt[2].content[1]).toBe(textResult)
    expect(sent.prompt[2].content[2]).toBe(approval)
  })

  it.each(['doGenerate', 'doStream'])('drops strict from the function tools on %s and keeps the rest', async method => {
    innerModel[method].mockResolvedValue({ content: [], stream: streamOf([]) })
    const wrapped = await buildWrappedModel()
    const inputSchema = { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } } }
    const functionTool = { type: 'function', name: 'list_tickets', inputSchema, strict: true }
    const toolSearch = { type: 'provider', id: 'anthropic.tool_search_bm25_20251119', name: 'tool_search', args: {} }

    await wrapped[method]({ prompt: [], tools: [functionTool, toolSearch] })

    expect(innerModel[method]).toHaveBeenCalledTimes(1)
    const [sent] = innerModel[method].mock.calls[0]
    expect(sent.tools).toEqual([{ type: 'function', name: 'list_tickets', inputSchema }, toolSearch])
    expect(functionTool.strict).toBe(true)
  })

  it('gives the thinking of each streamed response ids of its own, since anthropic numbers blocks from zero every time', async () => {
    const thinkingParts = [
      { type: 'reasoning-start', id: '0' },
      { type: 'reasoning-delta', id: '0', delta: '' },
      { type: 'reasoning-end', id: '0', providerMetadata: { anthropic: { signature: 'sig-1' } } },
      { type: 'text-start', id: '1' },
    ]
    innerModel.doStream.mockImplementation(async () => ({ stream: streamOf(thinkingParts), request: { body: 'sent' } }))
    const wrapped = await buildWrappedModel()

    const first = await wrapped.doStream({ prompt: [] })
    const firstParts = await readStream(first.stream)
    const secondParts = await readStream((await wrapped.doStream({ prompt: [] })).stream)

    expect(innerModel.doStream).toHaveBeenCalledTimes(2)
    expect(first.request).toEqual({ body: 'sent' })
    expect(firstParts.map(part => part.type)).toEqual([
      'reasoning-start',
      'reasoning-delta',
      'reasoning-end',
      'text-start',
    ])
    expect(new Set(firstParts.slice(0, 3).map(part => part.id)).size).toBe(1)
    expect(firstParts[0].id).not.toBe(secondParts[0].id)
    expect(firstParts[2].providerMetadata).toEqual({ anthropic: { signature: 'sig-1' } })
    expect(firstParts[3]).toEqual({ type: 'text-start', id: '1' })
  })

  it('keeps every earlier turn of a streamed run with thinking unchanged, so anthropic can read it from the cache', async () => {
    const { createAnthropic: realCreateAnthropic } = await vi.importActual('@ai-sdk/anthropic')
    const { aisdk: realAisdk } = await vi.importActual('@openai/agents-extensions/ai-sdk')
    const { Agent, run, tool } = await import('@openai/agents')
    const lookUp = sql => ({ type: 'tool_use', id: `toolu_${sql}`, name: 'query_database', json: `{"sql":"${sql}"}` })
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(anthropicSseResponse([{ type: 'thinking', signature: 'sig-1' }, lookUp('a')], 'tool_use'))
      .mockResolvedValueOnce(anthropicSseResponse([{ type: 'thinking', signature: 'sig-2' }, lookUp('b')], 'tool_use'))
      .mockResolvedValueOnce(anthropicSseResponse([{ type: 'text', text: 'Done.' }], 'end_turn'))
    createAnthropic.mockImplementationOnce(opts => realCreateAnthropic({ ...opts, fetch }))
    aisdk.mockImplementationOnce(realAisdk)
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-haiku-5-5')
    const queryDatabase = tool({
      name: 'query_database',
      description: 'Runs a query.',
      parameters: z.object({ sql: z.string() }),
      execute: async ({ sql }) => `rows for ${sql}`,
    })
    const { model } = await provider.buildModel()

    const result = await run(new Agent({ name: 'Soporti', model, tools: [queryDatabase] }), 'Check it.', {
      stream: true,
    })
    for await (const _event of result) continue
    await result.completed

    expect(fetch).toHaveBeenCalledTimes(3)
    const [, second, third] = fetch.mock.calls.map(([, init]) => JSON.parse(init.body).messages)
    expect(third.slice(0, second.length)).toEqual(second)
    const signatures = third
      .filter(message => message.role === 'assistant')
      .map(message => message.content.filter(block => block.type === 'thinking').map(block => block.signature))
    expect(signatures).toEqual([['sig-1'], ['sig-2']])
  })

  it('never sends a tool as strict, because anthropic rejects the numeric bounds of a strict schema', async () => {
    const { createAnthropic: realCreateAnthropic } = await vi.importActual('@ai-sdk/anthropic')
    const { aisdk: realAisdk } = await vi.importActual('@openai/agents-extensions/ai-sdk')
    const { withTrace } = await import('@openai/agents')
    const fetch = vi.fn().mockResolvedValue(anthropicMessageResponse())
    createAnthropic.mockImplementationOnce(opts => realCreateAnthropic({ ...opts, fetch }))
    aisdk.mockImplementationOnce(realAisdk)
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-haiku-5-5')
    const parameters = {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } },
      required: ['limit'],
      additionalProperties: false,
    }
    const tool = { type: 'function', name: 'list_tickets', description: 'Lists tickets.', parameters, strict: true }

    const { model } = await provider.buildModel()
    const request = { input: 'hi', modelSettings: {}, tools: [tool], handoffs: [], outputType: 'text', tracing: false }
    await withTrace('anthropic-strict-test', () => model.getResponse(request))

    expect(fetch).toHaveBeenCalledTimes(1)
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body.tools).toHaveLength(1)
    expect(body.tools[0].name).toBe('list_tickets')
    expect(body.tools[0]).not.toHaveProperty('strict')
    expect(body.tools[0].input_schema.properties.limit).toEqual({ type: 'integer', minimum: 1, maximum: 100 })
  })

  it('sends an image a tool returned to anthropic as an image block of the tool result', async () => {
    const { createAnthropic: realCreateAnthropic } = await vi.importActual('@ai-sdk/anthropic')
    const { aisdk: realAisdk } = await vi.importActual('@openai/agents-extensions/ai-sdk')
    const { withTrace } = await import('@openai/agents')
    const fetch = vi.fn().mockResolvedValue(anthropicMessageResponse())
    createAnthropic.mockImplementationOnce(opts => realCreateAnthropic({ ...opts, fetch }))
    aisdk.mockImplementationOnce(realAisdk)
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-opus-5')
    const input = [
      { type: 'message', role: 'user', content: 'show me the frame' },
      { type: 'function_call', callId: 'call_1', name: 'get_figma_screenshot', arguments: '{}', status: 'completed' },
      {
        type: 'function_call_result',
        callId: 'call_1',
        name: 'get_figma_screenshot',
        status: 'completed',
        output: [
          { type: 'input_text', text: 'frame 1:2' },
          { type: 'input_image', image: `data:image/png;base64,${PNG_BASE64}` },
          { type: 'input_image', image: SCREENSHOT_URL },
        ],
      },
    ]

    const { model } = await provider.buildModel()
    const request = { input, modelSettings: {}, tools: [], handoffs: [], outputType: 'text', tracing: false }
    await withTrace('anthropic-tool-image-test', () => model.getResponse(request))

    expect(fetch).toHaveBeenCalledTimes(1)
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    const toolResult = body.messages.flatMap(message => message.content).find(block => block.type === 'tool_result')
    expect(toolResult.tool_use_id).toBe('call_1')
    expect(toolResult.content).toEqual([
      { type: 'text', text: 'frame 1:2' },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG_BASE64 } },
      { type: 'image', source: { type: 'url', url: SCREENSHOT_URL } },
    ])
  })
})

describe('modelSettings', () => {
  it('nests the anthropic options under providerData.providerOptions so the adapter forwards them', () => {
    const settings = provider.modelSettings('claude-opus-5', { intent: 'chat' })

    expect(Object.keys(settings.providerData)).toEqual(['providerOptions'])
    expect(Object.keys(settings.providerData.providerOptions)).toEqual(['anthropic'])
  })

  it('requests prompt caching so the tools and system prefix are not re-billed every turn', () => {
    for (const intent of ['chat', 'review']) {
      const { anthropic } = provider.modelSettings('claude-opus-5', { intent }).providerData.providerOptions

      expect(anthropic.cacheControl).toEqual({ type: 'ephemeral' })
    }
  })

  it('uses adaptive thinking rather than a token budget, which current models reject', () => {
    const { anthropic } = provider.modelSettings('claude-opus-5', { intent: 'chat' }).providerData.providerOptions

    expect(anthropic.thinking.type).toBe('adaptive')
    expect(anthropic).not.toHaveProperty('budgetTokens')
    expect(anthropic.thinking).not.toHaveProperty('budgetTokens')
  })

  it('sends the effort it was given as the anthropic effort option', () => {
    for (const effort of ['low', 'medium', 'high']) {
      const { anthropic } = provider.modelSettings('claude-opus-5', { effort }).providerData.providerOptions

      expect(anthropic.effort).toBe(effort)
    }
  })

  it('drops an effort the anthropic api does not accept instead of forwarding it', () => {
    for (const effort of ['minimal', 'none', '', undefined]) {
      const { anthropic } = provider.modelSettings('claude-opus-5', { effort }).providerData.providerOptions

      expect(anthropic).not.toHaveProperty('effort')
    }
  })

  it('still returns the thinking and caching options when called with no effort at all', () => {
    const { anthropic } = provider.modelSettings('claude-opus-5').providerData.providerOptions

    expect(anthropic.thinking).toEqual({ type: 'adaptive', blockBinding: { prefixMismatchBehavior: 'drop_block' } })
    expect(anthropic.cacheControl).toEqual({ type: 'ephemeral' })
    expect(anthropic).not.toHaveProperty('effort')
  })

  it('asks the runner to retry, because the adapter has no retries of its own', () => {
    const { retry } = provider.modelSettings('claude-opus-5', { intent: 'chat' })

    expect(retry.maxRetries).toBe(2)
    expect(typeof retry.policy).toBe('function')
  })
})

describe('cacheBreakpoint', () => {
  it('asks anthropic for a cache breakpoint on the input block it is spread onto', () => {
    expect(provider.cacheBreakpoint()).toEqual({ providerData: { anthropic: { cacheControl: { type: 'ephemeral' } } } })
  })
})

describe('modelSettings on the wire', () => {
  async function sendThroughRealAdapter(modelSettings, input = 'hi') {
    const { createAnthropic: realCreateAnthropic } = await vi.importActual('@ai-sdk/anthropic')
    const { aisdk: realAisdk } = await vi.importActual('@openai/agents-extensions/ai-sdk')
    const fetch = vi.fn().mockResolvedValue(anthropicMessageResponse())

    const { withTrace } = await import('@openai/agents')
    const model = realAisdk(realCreateAnthropic({ apiKey: 'sk-test', fetch })('claude-opus-5'))
    const request = { input, modelSettings, tools: [], handoffs: [], outputType: 'text', tracing: false }
    await withTrace('anthropic-wire-test', () => model.getResponse(request))

    const [, init] = fetch.mock.calls[0]
    return { fetch, body: JSON.parse(init.body), betas: new Headers(init.headers).get('anthropic-beta') }
  }

  it('asks anthropic to clear old tool results only near the context window, never those of write tools', async () => {
    const { WRITE_TOOL_NAMES } = await import('../agent/sources.js')

    const { fetch, body, betas } = await sendThroughRealAdapter(provider.modelSettings('claude-opus-5'))

    expect(fetch).toHaveBeenCalledTimes(1)
    expect(betas).toContain('context-management-2025-06-27')
    expect(body.context_management.edits).toHaveLength(1)

    const [edit] = body.context_management.edits
    expect(edit.type).toBe('clear_tool_uses_20250919')
    expect(edit.exclude_tools).toEqual(WRITE_TOOL_NAMES)
    expect(edit.exclude_tools).toContain('post_slack_message')
    expect(edit.trigger.value).toBeLessThan(CONTEXT_WINDOW_TOKENS)
    expect(edit.clear_at_least.value).toBeGreaterThan(0)
    expect(edit.keep.value).toBeGreaterThan(0)
    expect(edit.clear_tool_inputs).not.toBe(true)
  })

  it('keeps sending thinking and caching alongside the clearing edit', async () => {
    const { body } = await sendThroughRealAdapter(provider.modelSettings('claude-opus-5', { effort: 'high' }))

    expect(body.thinking.type).toBe('adaptive')
    expect(body.cache_control).toEqual({ type: 'ephemeral' })
  })

  it('caches the prompt up to the input block that carries the breakpoint, and the whole prompt as before', async () => {
    const input = [
      {
        role: 'user',
        content: [
          { type: 'input_text', text: 'The pull request every agent reads.', ...provider.cacheBreakpoint() },
          { type: 'input_text', text: 'The task of this agent.' },
        ],
      },
    ]

    const { body } = await sendThroughRealAdapter(provider.modelSettings('claude-sonnet-5-5'), input)

    expect(body.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'The pull request every agent reads.', cache_control: { type: 'ephemeral' } },
          { type: 'text', text: 'The task of this agent.' },
        ],
      },
    ])
    expect(body.cache_control).toEqual({ type: 'ephemeral' })
  })

  it('asks anthropic to drop thinking that no longer matches the history instead of rejecting the request', async () => {
    const { body, betas } = await sendThroughRealAdapter(provider.modelSettings('claude-haiku-5-5'))

    expect(body.thinking).toEqual({ type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } })
    expect(betas).toContain('thinking-binding-controls-2026-08-01')
  })
})

describe('finalAnswerSettings', () => {
  it('leaves the tool choice alone, because the ai-sdk adapter drops every tool definition for none', () => {
    expect(provider.finalAnswerSettings()).toEqual({})
  })
})

describe('withToolSearch', () => {
  const DEFERRED = new Set(['get_sentry_issue'])

  it('defers the named tools through the anthropic provider options and keeps the rest loaded', () => {
    const sentry = { type: 'function', name: 'get_sentry_issue', providerData: { cacheHint: true } }
    const readFile = { type: 'function', name: 'read_file' }

    const [deferred, loaded] = provider.withToolSearch([sentry, readFile], { deferredNames: DEFERRED })

    expect(deferred).toEqual({
      type: 'function',
      name: 'get_sentry_issue',
      providerData: { cacheHint: true, anthropic: { deferLoading: true } },
    })
    expect(sentry.providerData).toEqual({ cacheHint: true })
    expect(loaded).toBe(readFile)
  })

  it('adds the bm25 tool search as a server tool the model can call', () => {
    const tools = provider.withToolSearch([{ type: 'function', name: 'get_sentry_issue' }], { deferredNames: DEFERRED })

    expect(tools).toHaveLength(2)
    expect(tools[1]).toMatchObject({
      type: 'hosted_tool',
      name: 'tool_search',
      providerData: { aiSdkProviderTool: { id: 'anthropic.tool_search_bm25_20251119' } },
    })
  })
  it('replays thinking around a tool search in the order anthropic sent it, as anthropic requires', async () => {
    const { createAnthropic: realCreateAnthropic } = await vi.importActual('@ai-sdk/anthropic')
    const { aisdk: realAisdk } = await vi.importActual('@openai/agents-extensions/ai-sdk')
    const { Agent, run, tool } = await import('@openai/agents')
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(anthropicToolSearchTurnResponse())
      .mockResolvedValueOnce(anthropicMessageResponse())
    const getTicket = tool({
      name: 'zendesk_get_ticket',
      description: 'Reads a ticket.',
      parameters: z.object({ ticket: z.string() }),
      execute: async () => 'The ticket.',
    })
    const agent = new Agent({
      name: 'Soporti',
      model: realAisdk(realCreateAnthropic({ apiKey: 'sk-test', fetch })('claude-haiku-5-5')),
      tools: provider.withToolSearch([getTicket], { deferredNames: new Set(['zendesk_get_ticket']) }),
    })

    await run(agent, 'Review the open tickets.')

    const [, assistantTurn] = JSON.parse(fetch.mock.calls[1][1].body).messages
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(assistantTurn.role).toBe('assistant')
    expect(assistantTurn.content.map(block => block.signature ?? block.type)).toEqual([
      'sig-before-search',
      'server_tool_use',
      'tool_search_tool_result',
      'sig-after-search',
      'tool_use',
    ])
  })
})

describe('a reply with nothing in it', () => {
  function anthropicJsonResponse(content, stopReason) {
    return new Response(
      JSON.stringify({
        type: 'message',
        id: 'msg_1',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content,
        stop_reason: stopReason,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }

  async function buildRealModel(fetch) {
    const { createAnthropic: realCreateAnthropic } = await vi.importActual('@ai-sdk/anthropic')
    const { aisdk: realAisdk } = await vi.importActual('@openai/agents-extensions/ai-sdk')
    createAnthropic.mockImplementationOnce(opts => realCreateAnthropic({ ...opts, fetch }))
    aisdk.mockImplementationOnce(realAisdk)
    getAnthropicApiKey.mockResolvedValue('sk-ant-abc')
    getAnthropicModel.mockResolvedValue('claude-haiku-5-5')

    const { model } = await provider.buildModel()
    return model
  }

  async function buildReportingAgent(fetch) {
    const { Agent, tool } = await import('@openai/agents')
    const saveMemory = tool({
      name: 'save_memory',
      description: 'Saves a memory.',
      parameters: z.object({ memory: z.string() }),
      execute: async () => 'Saved.',
    })

    return new Agent({ name: 'Soporti', model: await buildRealModel(fetch), tools: [saveMemory] })
  }

  it('ends the run with the report already written instead of asking again until the turn limit', async () => {
    const { run } = await import('@openai/agents')
    const saveMemory = { type: 'tool_use', id: 'toolu_1', name: 'save_memory', input: { memory: 'seen' } }
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(anthropicJsonResponse([{ type: 'text', text: 'The report.' }, saveMemory], 'tool_use'))
      .mockImplementation(async () => anthropicJsonResponse([], 'end_turn'))
    const agent = await buildReportingAgent(fetch)

    const result = await run(agent, 'Report the pending emails.', { maxTurns: 10 })

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.finalOutput).toBe('The report.')
  })

  it('ends a streamed run with the report already written instead of asking again until the turn limit', async () => {
    const { run } = await import('@openai/agents')
    const saveMemory = { type: 'tool_use', id: 'toolu_1', name: 'save_memory', json: '{"memory":"seen"}' }
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(anthropicSseResponse([{ type: 'text', text: 'The report.' }, saveMemory], 'tool_use'))
      .mockImplementation(async () => anthropicSseResponse([], 'end_turn'))
    const agent = await buildReportingAgent(fetch)

    const result = await run(agent, 'Report the pending emails.', { maxTurns: 10, stream: true })
    for await (const _event of result) continue
    await result.completed

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result.finalOutput).toBe('The report.')
  })
})

describe('wrapSession', () => {
  it('returns the session untouched because compaction is an openai responses feature', () => {
    const underlying = { id: 'postgres-session' }
    expect(provider.wrapSession(underlying)).toBe(underlying)
  })
})
