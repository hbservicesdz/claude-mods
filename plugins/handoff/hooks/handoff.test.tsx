import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

// An in-memory stand-in for the artifact database, answering as the
// claude-artifacts server does: db_list's documents one JSON object per line.
function fakeDb(on: On) {
  const docs = new Map<string, { data: Record<string, unknown>; version: number }>()
  on('mcp.call', (_, e) => {
    if (e.tool === 'db_write') {
      for (const op of e.args.ops as { op: string; path: string; data?: Record<string, unknown> }[]) {
        const id = op.path.split('/')[1] ?? ''
        if (op.op === 'delete') docs.delete(id)
        else docs.set(id, { data: op.data ?? {}, version: (docs.get(id)?.version ?? 0) + 1 })
      }
      return { value: { content: [{ type: 'text' as const, text: '{"results":[]}' }], isError: false } }
    }
    const lines = [...docs].map(([id, d]) => JSON.stringify({ data: d.data, id, version: d.version }))
    return {
      value: {
        content: [
          { type: 'text' as const, text: `{"count":${docs.size}}` },
          { type: 'text' as const, text: `<untrusted-document-x>\n${lines.join('\n')}\n</untrusted-document-x>` },
        ],
        isError: false,
      },
    }
  })
  return docs
}

const PANE = {
  plugin: 'handoff',
  component: 'Pane',
  requestId: 'handoff',
  props: {
    title: 'Handoff',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const reply = (doing: string) =>
  JSON.stringify({ doing, next: ['Run the tests'], files: ['src/a.ts'] })

test('/handoff saves, keeps 5 newest first, and Load fills the prompt', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on)
  const docs = fakeDb(on)
  let filled = ''
  let n = 0
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('model.fork', () => ({
    value: { isAnswered: true, text: reply(`task ${++n}`), usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  }))
  on('prompt.fill', (_, e) => {
    filled = e.text
    return { isFilled: true }
  })

  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 7; i++) {
    await clock.advance(60_000)
    await $.command.run({
      command: 'handoff',
      args: '',
      origin: { kind: 'composer' },
      presentation: { isFullscreen: false, columns: 80 },
    })
  }

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^task 7$/ }))?.text).toBe('task 7')
    expect(await ui.find({ type: 'Text', text: /^task 3$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^task 2$/ })).toBeUndefined()
    await ui.unmount()
  }

  expect(docs.size).toBe(5)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'load-0' })
  expect(filled).toContain('What was being done: task 7')
  expect(filled).toContain('- src/a.ts')
  await ui.unmount()
})

test('the pane says so when there is no handoff', async ($, on) => {
  mock.store(on)
  fakeDb(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toMatch(/No handoffs yet/)
  await ui.unmount()
})

test('without the cloud store, /handoff saves locally and says so', async ($, on) => {
  mock.store(on)
  mock.clock(on)
  on('mcp.call', () => ({ value: { content: [{ type: 'text' as const, text: 'not connected' }], isError: true } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'sess-1' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('model.fork', () => ({
    value: { isAnswered: true, text: reply('offline task'), usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } },
  }))
  await $.session.start({ cwd: '/repo', surface: 'mobile', isInteractive: true })
  const out = await $.command.run({
    command: 'handoff',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(out.text).toContain('this session only')
  const ui = await $.ui.mount({ ...PANE, surface: 'mobile' })
  expect(await ui.find({ type: 'Text', text: /^offline task$/ })).toBeDefined()
  await ui.unmount()
})
