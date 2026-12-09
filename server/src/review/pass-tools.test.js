import { describe, it, expect, vi } from 'vitest'
import { selectPassTools } from './pass-tools.js'

const DIFF_TOOLS = [{ name: 'get_file_diff', invoke: vi.fn() }]

function toolNames(tools) {
  return tools.map(tool => tool.name)
}

describe('selectPassTools', () => {
  function toolkit() {
    return {
      repoTools: [{ name: 'get_file_contents', invoke: vi.fn() }],
      dataTools: [
        {
          name: 'query_database',
          description: 'Run a read-only query.',
          parameters: { type: 'object', properties: { sql: { type: 'string' } } },
          strict: false,
          invoke: vi.fn(async () => '[{"count":3}]'),
        },
      ],
      overviewTools: [
        { name: 'suggest_reviewer', description: 'Suggest a reviewer.', invoke: vi.fn(async () => 'ana') },
      ],
    }
  }

  it('lists the same tools in the same order for every pass, whatever it may run', () => {
    const tools = toolkit()
    const lists = [
      selectPassTools(tools, DIFF_TOOLS, { withOverviewTools: true }),
      selectPassTools(tools, DIFF_TOOLS, { withDataTools: true }),
      selectPassTools(tools, DIFF_TOOLS),
    ]

    for (const list of lists) {
      expect(toolNames(list)).toEqual(['get_file_contents', 'get_file_diff', 'query_database', 'suggest_reviewer'])
    }
  })

  it('keeps the definition of a tool a pass may not run, so the prompt stays the same', () => {
    const tools = toolkit()

    const [, , blocked] = selectPassTools(tools, DIFF_TOOLS)

    const { invoke: _blockedInvoke, ...definition } = blocked
    const { invoke: _originalInvoke, ...original } = tools.dataTools[0]
    expect(definition).toEqual(original)
  })

  it('answers that a data tool is not available outside correctness and spec, without running it', async () => {
    const tools = toolkit()

    const [, , queryDatabase] = selectPassTools(tools, DIFF_TOOLS, { withOverviewTools: true })

    expect(await queryDatabase.invoke({}, '{"sql":"select 1"}')).toBe(
      'query_database is not available to you: the data tools run only in the correctness and spec passes.'
    )
    expect(tools.dataTools[0].invoke).not.toHaveBeenCalled()
  })

  it('answers that a tool of the overview agent is not available to any other agent, without running it', async () => {
    const tools = toolkit()

    const [, , , suggestReviewer] = selectPassTools(tools, DIFF_TOOLS, { withDataTools: true })

    expect(await suggestReviewer.invoke({}, '{"team":null}')).toBe(
      'suggest_reviewer is not available to you: this tool runs only for the overview agent.'
    )
    expect(tools.overviewTools[0].invoke).not.toHaveBeenCalled()
  })

  it('hands a pass the tools it may run untouched', async () => {
    const tools = toolkit()

    const [repo, diff, queryDatabase] = selectPassTools(tools, DIFF_TOOLS, { withDataTools: true })

    expect(repo).toBe(tools.repoTools[0])
    expect(diff).toBe(DIFF_TOOLS[0])
    expect(queryDatabase).toBe(tools.dataTools[0])
  })
})
