import type { Register } from 'claude-code'

// The smallest, cheapest model family; the alias resolves to its newest
// version, checked against any model allowlist like a --model value.
const MODEL = 'haiku'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'quick',
      description: `Ask the smallest model (${MODEL}) a one-off question, without starting a turn`,
    })
    return next(e)
  })

  on('command.run', { command: 'quick' }, async ($, e) => {
    const question = e.args.trim()
    if (!question) return { text: 'Usage: /quick <question>' }

    $.ui.status(`Asking ${MODEL}…`)
    try {
      const r = await $.model.complete({
        model: MODEL,
        prompt: question,
        system: 'Answer briefly and directly. You have no tools and no context beyond the question.',
        maxTokens: 1024,
        timeoutMs: 60_000,
      })
      if (!r.isAnswered) {
        const why =
          r.reason === 'api-error' ? `API error ${r.status ?? ''} ${r.error ?? ''}`.trim() : r.reason
        return { text: `/quick: no answer from ${MODEL} (${why})` }
      }
      const tokens = `${r.usage.input_tokens} in / ${r.usage.output_tokens} out tokens`
      return { text: `${r.text.trim()}\n\n— ${r.model ?? MODEL} · ${tokens}` }
    } catch (err) {
      // Only a request the engine refuses to send rejects (e.g. a blocked model).
      return { text: `/quick: ${MODEL} refused: ${err instanceof Error ? err.message : String(err)}` }
    } finally {
      $.ui.status(undefined)
    }
  })
}
