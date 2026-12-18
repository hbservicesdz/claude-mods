import { expect, mock, test } from 'claude-code/testing'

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
  mock.clock(on)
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
  for (let i = 0; i < 7; i++) await $.command.run({
      command: 'handoff',
      args: '',
      origin: { kind: 'composer' },
      presentation: { isFullscreen: false, columns: 80 },
    })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /^task 7$/ }))?.text).toBe('task 7')
    expect(await ui.find({ type: 'Text', text: /^task 3$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^task 2$/ })).toBeUndefined()
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'load-0' })
  expect(filled).toContain('What was being done: task 7')
  expect(filled).toContain('- src/a.ts')
  await ui.unmount()
})

test('the pane says so when there is no handoff', async ($, on) => {
  mock.store(on)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toMatch(/No handoffs yet/)
  await ui.unmount()
})
