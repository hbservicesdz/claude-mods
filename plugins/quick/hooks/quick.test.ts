import { expect, test } from 'claude-code/testing'

const run = (args: string) => ({
  command: 'quick',
  args,
  origin: { kind: 'composer' } as const,
  presentation: { isFullscreen: false, columns: 80 },
})
const usage = { input_tokens: 12, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

test('/quick answers with the model that answered, as command output', async ($, on) => {
  let asked = ''
  on('ui.status', () => ({ value: undefined }))
  on('model.complete', (_, e) => {
    asked = e.model
    return { value: { isAnswered: true as const, text: 'Paris.', usage, model: 'claude-haiku-5-5' } }
  })
  const out = await $.command.run(run('capital of France?'))
  expect(asked).toBe('haiku')
  expect(out.text).toContain('Paris.')
  expect(out.text).toContain('claude-haiku-5-5')
})

test('/quick with no question shows usage', async $ => {
  const out = await $.command.run(run(''))
  expect(out.text).toBe('Usage: /quick <question>')
})
