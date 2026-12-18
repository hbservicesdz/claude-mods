import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Handoff } from '../types'

const PANE = 'handoff'
const KEY = 'handoffs'
const KEEP = 5

// Mirror of the shared store, newest first; drawings read this.
const list = atom({ plugin: 'handoff', key: 'list' } as const, [], { shape: 'list-1' })
// This session's id, to label handoffs it wrote itself.
const mine = atom({ plugin: 'handoff', key: 'mine' } as const, '')

function clean(value: unknown): Handoff[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (item): item is Handoff =>
      item && typeof item.doing === 'string' && Array.isArray(item.next) && Array.isArray(item.files),
  )
}

// The shared store: an artifact's database on the person's claude.ai account,
// which every session of theirs reaches, cloud ones included, through the
// claude-artifacts MCP server. The mod's local store is the fallback.
const SERVER = 'claude-artifacts'
const SLUG = 'ea7ce946-f825-4307-9d2d-200f61dea3ec'
const COLLECTION = 'handoffs'

type Doc = { id: string; version: number; data: Handoff }

function texts(content: readonly { type: string; text?: string }[]): string[] {
  return content.flatMap(b => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : []))
}

async function remoteDocs($: EngineInterface): Promise<Doc[]> {
  const r = await $.mcp.call(SERVER, 'db_list', { slug: SLUG, collection: COLLECTION, limit: 100 })
  if (r.isError) throw new Error(texts(r.content).join(' ').slice(0, 200) || 'db_list failed')
  const docs: Doc[] = []
  for (const line of texts(r.content).join('\n').split('\n')) {
    const t = line.trim()
    if (!t.startsWith('{"data"')) continue
    try {
      const o = JSON.parse(t)
      if (typeof o.id === 'string' && typeof o.version === 'number' && clean([o.data]).length) {
        docs.push({ id: o.id, version: o.version, data: { ...o.data, id: o.id } })
      }
    } catch {
      // not a document line
    }
  }
  return docs.sort((a, b) => b.data.at - a.data.at)
}

async function write($: EngineInterface, ops: Record<string, unknown>[]) {
  const r = await $.mcp.call(SERVER, 'db_write', { slug: SLUG, ops })
  if (r.isError) throw new Error(texts(r.content).join(' ').slice(0, 200) || 'db_write failed')
}

async function show($: EngineInterface, items: Handoff[]) {
  const current = await read($, list)
  if (items.map(x => x.id).join() !== current.map(x => x.id).join()) {
    await update($, list, () => items)
  }
}

// Reads the shared list; where the cloud store cannot be reached, the local one.
async function refresh($: EngineInterface) {
  try {
    await show($, (await remoteDocs($)).slice(0, KEEP).map(d => d.data))
  } catch {
    await show($, clean(await $.store.get(KEY)))
  }
}

async function saveLocal($: EngineInterface, handoff: Handoff) {
  for (let tries = 0; tries < 5; tries++) {
    const held = await $.store.get(KEY, { isVersioned: true })
    const next = [handoff, ...clean(held.value)].slice(0, KEEP)
    const { isSet } = await $.store.set(KEY, next, { ifVersion: held.version })
    if (isSet) return next
  }
  throw new Error('the handoff store stayed busy')
}

// Saves to the cloud store and trims it to the newest KEEP; answers where it went.
async function save($: EngineInterface, handoff: Handoff): Promise<'cloud' | 'local'> {
  try {
    const { id, ...data } = handoff
    await write($, [{ op: 'set', path: `${COLLECTION}/${id}`, data }])
    const docs = await remoteDocs($)
    // One write at a time: the database rate-limits its ops.
    for (const old of docs.slice(KEEP)) {
      await write($, [{ op: 'delete', path: `${COLLECTION}/${old.id}`, ifVersion: old.version }]).catch(() => {})
    }
    await show($, docs.slice(0, KEEP).map(d => d.data))
    return 'cloud'
  } catch {
    await show($, await saveLocal($, handoff))
    return 'local'
  }
}

function asPrompt(item: Handoff): string {
  const lines = [
    `Picking up work handed off from another session (${new Date(item.at).toLocaleString()}, ${item.cwd}).`,
    '',
    `What was being done: ${item.doing}`,
  ]
  if (item.next.length) lines.push('', 'Next steps:', ...item.next.map((s, i) => `${i + 1}. ${s}`))
  if (item.files.length) lines.push('', 'Files involved:', ...item.files.map(f => `- ${f}`))
  lines.push('', 'Read the files above, then continue with the next steps.')
  return lines.join('\n')
}

const ASK = `You are writing a handoff note so another Claude Code session can continue this work.
You have no tools; answer at once, without thinking it over.
Reply with JSON only, no code fence, in this exact shape:
{"doing": "one or two sentences on what is being worked on and where it stands",
 "next": ["concrete next step", "..."],
 "files": ["path/of/a/file/involved", "..."]}
Keep "next" to at most 5 steps and "files" to the files that matter.`

function parse(text: string): Pick<Handoff, 'doing' | 'next' | 'files'> | undefined {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const o = JSON.parse(text.slice(start, end + 1))
    if (typeof o.doing !== 'string') return undefined
    const strings = (v: unknown) =>
      Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []
    return { doing: o.doing, next: strings(o.next).slice(0, 8), files: strings(o.files).slice(0, 20) }
  } catch {
    return undefined
  }
}

function ago(ms: number): string {
  const m = Math.round(ms / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} d ago`
}

export const register: Register = on => {
  let cwd = ''

  on('session.start', async ($, e, next) => {
    cwd = e.cwd
    await $.command.register({
      name: 'handoff',
      description: 'Save a handoff (summary, next steps, files) for another session. Optional: a note to steer it',
    })
    await $.command.register({
      name: 'handoffs',
      description: 'Open the handoff pane',
    })
    const id = await $.session.id()
    await update($, mine, () => id)
    await refresh($)
    void $.ui.open({ id: PANE, title: 'Handoff' })
    // The shared store sends no change event: look again every 30 seconds.
    $.clock.every(30_000, () => refresh($))

    return next(e)
  })

  on('command.run', { command: 'handoffs' }, async $ => {
    await refresh($)
    await $.ui.open({ id: PANE, title: 'Handoff' })
    return { text: 'Handoff pane opened.' }
  })

  on('command.run', { command: 'handoff' }, async ($, e) => {
    const note = e.args.trim()
    $.ui.status('Writing handoff…')
    try {
      const prompt = note ? `${ASK}\n\nThe person adds this about the handoff: ${note}` : ASK
      const r = await $.model.fork({ prompt })
      let body = r.isAnswered ? parse(r.text) : undefined
      if (!body) {
        if (!note) {
          const why = r.isAnswered ? 'the summary could not be read' : r.reason
          return { text: `No handoff saved (${why}). Try again, or write it yourself: /handoff <what you are doing>` }
        }
        body = { doing: note, next: [], files: [] }
      }
      const handoff: Handoff = {
        id: `${await $.clock.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: await $.clock.now(),
        sessionId: await $.session.id(),
        cwd,
        ...body,
      }
      const where = await save($, handoff)
      const lines = [
        where === 'cloud'
          ? `Handoff saved: ${handoff.doing}`
          : `Handoff saved in this session only (the cloud store could not be reached): ${handoff.doing}`,
      ]
      if (handoff.next.length) lines.push(...handoff.next.map(s => `  next: ${s}`))
      if (handoff.files.length) lines.push(`  files: ${handoff.files.join(', ')}`)
      return { text: lines.join('\n') }
    } finally {
      $.ui.status(undefined)
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const all = await read($, list)
    const me = await read($, mine)
    const now = Date.now()

    const load = (item: Handoff) => async () => {
      const { isFilled } = await $.prompt.fill({ text: asPrompt(item), mode: 'replace' })
      $.ui.toast(isFilled ? 'Handoff loaded into the prompt' : 'Could not fill the prompt box here')
    }

    const [latest, ...older] = all
    if (!latest) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No handoffs yet. Run /handoff in a session to save one.</Text>
          <Button key="refresh" label="Refresh" onPress={() => refresh($)} />
        </Box>
      )
    }

    const from = (item: Handoff) =>
      `${ago(now - item.at)}${item.sessionId === me ? ' · this session' : ''}`

    return (
      <Box flexDirection="column" gap="sm">
        <Box gap="sm">
          <Text bold>Latest</Text>
          <Text dimColor>{from(latest)}</Text>
          <Box flexGrow={1} />
          <Button key="refresh" label="Refresh" onPress={() => refresh($)} />
          <Button key="load-0" label="Load" onPress={load(latest)} />
        </Box>
        <Text>{latest.doing}</Text>
        {latest.next.length > 0 && (
          <Box flexDirection="column">
            <Text dimColor>Next steps</Text>
            {latest.next.map((s, i) => (
              <Text>{`${i + 1}. ${s}`}</Text>
            ))}
          </Box>
        )}
        {latest.files.length > 0 && (
          <Box flexDirection="column">
            <Text dimColor>Files</Text>
            {latest.files.map(f => (
              <Text>{`• ${f}`}</Text>
            ))}
          </Box>
        )}
        {latest.cwd !== '' && <Text dimColor>{latest.cwd}</Text>}
        {older.length > 0 && (
          <Box flexDirection="column" gap="sm">
            <Text dimColor>Earlier</Text>
            {older.map((item, i) => (
              <Box gap="sm">
                <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                  <Text wrap="truncate-end">{item.doing}</Text>
                  <Text dimColor>{from(item)}</Text>
                </Box>
                <Button key={`load-${i + 1}`} label="Load" onPress={load(item)} />
              </Box>
            ))}
          </Box>
        )}
      </Box>
    )
  })
}
