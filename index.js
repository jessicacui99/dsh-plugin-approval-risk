/**
 * Host half of dsh-plugin-approval-risk.
 *
 * The approval card (Client half) needs one thing the page cannot do itself:
 * ask a model what a pending command will actually do. This half registers the
 * session command `/approval-explain`, which the card calls with the correlated
 * tool-call id. The handler reads that exact tool call and its approval record
 * from the Session log, sends one small request to the Session's current model
 * route, and returns the explanation text to the caller.
 *
 * Only the tool call being approved, its arguments (bulk payloads truncated)
 * and the approval reason are sent to the model provider. Nothing reaches the
 * model transcript: the command lifecycle writes log-only `command/run` /
 * `command/done` records, `recordInput` is false so the call id is not logged,
 * and the explanation text lives in the log-only `command/done` record.
 */

export const name = 'approval-risk'

/** Services this half needs: command registry for the transport, LLM routes for the explanation. */
export const inject = ['commands', 'llm']

/** Command the card invokes; the raw input is `<tool-call-id> <locale>`. */
const COMMAND_NAME = 'approval-explain'

/** Bounded request lifetime so a slow provider cannot pin the card forever. */
const REQUEST_TIMEOUT_MS = 45_000

/** Hard cap on argument text forwarded to the model (file contents can be enormous). */
const MAX_ARGUMENT_CHARS = 4_000

/** Language names for the model-facing instruction. */
const LANGUAGE_NAMES = {
  zh: '简体中文',
  en: 'English',
  ja: '日本語',
  es: 'español',
  fr: 'français',
  de: 'Deutsch',
  ru: 'русский',
  pt: 'português',
}

/** Fields that carry bulk payloads a risk explanation does not need in full. */
const BULK_FIELDS = ['content', 'old_string', 'new_string', 'new_text', 'text']

/**
 * Model-facing policy. The output contract is what the card parses.
 * @param {string} language - language name the answer must use.
 * @returns {string} the system prompt.
 */
function systemPrompt(language) {
  return [
    'You write the risk note that appears inside DSH permission-approval cards.',
    'The reader does not understand the pending command and is about to decide whether to allow it.',
    '',
    'Say what this specific action will actually do: which files or directories it reads or writes,',
    'whether it uses the network, whether it changes system state, what the worst realistic outcome is,',
    'and whether that outcome can be undone. Judge the real effects, not the tool name or the stated intent.',
    'Use only the tool call and approval record supplied; if they are insufficient, say what is uncertain.',
    'Never tell the reader to approve, never repeat the command verbatim, and do not invent steps.',
    `Answer in ${language}.`,
    '',
    'Output format, strictly:',
    'Line 1: `风险：<高|中|低> — <one conclusion, at most 40 characters>`',
    'Then 2 to 4 lines, each starting with "· ", giving one concrete effect or concern per line.',
    'No markdown, no code blocks, no headings, no numbering, no greetings, no closing remarks.',
    'Keep the whole answer under 140 characters per line and at most 5 lines total.',
  ].join('\n')
}

/** Parse the command arguments without trusting them. */
function parseInput(rawInput) {
  const tokens = typeof rawInput === 'string' ? rawInput.trim().split(/\s+/u).filter(Boolean) : []
  const callId = tokens[0] ?? ''
  const locale = tokens[1] ?? 'en'
  if (!/^[A-Za-z0-9_-]{2,80}$/u.test(callId)) return undefined
  return {
    callId,
    language: LANGUAGE_NAMES[locale] ?? 'English',
  }
}

/** Latest event of one type matching a predicate, scanned backwards. */
function lastEvent(events, match) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event !== undefined && match(event)) return event
  }
  return undefined
}

/**
 * Shrink one tool call's arguments to what a risk explanation needs: long
 * payload fields are truncated and the whole value is bounded.
 */
function trimArguments(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return undefined
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return raw.length > MAX_ARGUMENT_CHARS ? `${raw.slice(0, MAX_ARGUMENT_CHARS)}…` : raw
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const text = String(parsed)
    return text.length > MAX_ARGUMENT_CHARS ? `${text.slice(0, MAX_ARGUMENT_CHARS)}…` : text
  }
  const trimmed = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === 'string' && BULK_FIELDS.includes(key) && value.length > 200) {
      trimmed[key] = `${value.slice(0, 200)}… (${value.length} chars total)`
      continue
    }
    if (typeof value === 'string' && value.length > 800) {
      trimmed[key] = `${value.slice(0, 800)}… (${value.length} chars total)`
      continue
    }
    trimmed[key] = value
  }
  const text = JSON.stringify(trimmed)
  if (text.length <= MAX_ARGUMENT_CHARS) return trimmed
  return { truncated: true, preview: text.slice(0, MAX_ARGUMENT_CHARS) }
}

/** Collect streamed text, treating a truncated finish as partial success. */
async function collectText(stream) {
  let text = ''
  let failure
  for await (const chunk of stream) {
    if (chunk === null || typeof chunk !== 'object') continue
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
      text += chunk.text
      continue
    }
    if (chunk.type === 'finish') {
      const reason = chunk.reason
      const kind = reason !== null && typeof reason === 'object' ? reason.kind : undefined
      if (kind === 'error' || kind === 'aborted') {
        const detail = reason.failure
        failure = detail !== undefined && typeof detail.message === 'string' ? detail.message : String(kind)
      }
    }
  }
  return { text: text.trim(), failure }
}

/**
 * Explain one pending tool call with the Session's current model route.
 * @param {object} ctx - Host plugin context.
 * @param {object} invocation - command invocation supplied by the registry.
 * @returns {Promise<{kind: 'success', text: string} | {kind: 'error', text: string}>} the card payload.
 */
async function explain(ctx, invocation) {
  const input = parseInput(invocation.rawInput)
  if (input === undefined) {
    return { kind: 'error', text: 'approval-explain: expected "<tool-call-id> <locale>"' }
  }

  const session = invocation.agent.session
  let events
  try {
    // Deprecated synchronous read, but the only reader that exposes one tool call by id.
    events = session.snapshotEvents()
  } catch (error) {
    return { kind: 'error', text: `approval-explain: cannot read the session log: ${String(error)}` }
  }

  const call = lastEvent(events, (event) => event.type === 'tool/call' && event.data?.callId === input.callId)
  if (call === undefined) {
    return { kind: 'error', text: 'approval-explain: that tool call is not in this session log' }
  }
  const asked = lastEvent(events, (event) => event.type === 'approval/asked' && event.data?.callId === input.callId)

  const header = session.requestHeader()
  const provider = header?.config?.provider
  const model = header?.config?.model
  if (typeof provider !== 'string' || provider.length === 0 || typeof model !== 'string' || model.length === 0) {
    return { kind: 'error', text: 'approval-explain: this session has no model route yet' }
  }

  const args = trimArguments(call.data.arguments)
  const payload = {
    tool: call.data.name,
    approval: {
      reason: typeof asked?.data?.reason === 'string' ? asked.data.reason : null,
      requestedSandboxMode: args !== null && typeof args === 'object' && !Array.isArray(args)
        ? (args.sandbox_permissions ?? null)
        : null,
    },
    cwd: session.header?.cwd ?? null,
    arguments: args ?? null,
  }

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const signal = invocation.signal === undefined ? timeout : AbortSignal.any([invocation.signal, timeout])
  const options = {
    provider,
    model,
    system: systemPrompt(input.language),
    messages: [{ role: 'user', content: [{ type: 'text', text: JSON.stringify(payload) }] }],
    temperature: 0,
    maxTokens: 600,
    sessionId: session.id,
    signal,
  }

  let result
  try {
    result = await collectText(ctx.llm.stream(options))
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { kind: 'error', text: `approval-explain: the model request failed: ${message}` }
  }
  if (result.text.length === 0) {
    return {
      kind: 'error',
      text: `approval-explain: the model returned no explanation${result.failure === undefined ? '' : ` (${result.failure})`}`,
    }
  }
  return { kind: 'success', text: `${result.text}\n— ${model}` }
}

/**
 * Register the explanation command for the Client half of this bundle.
 * @param {object} ctx - Host plugin context carrying `commands` and `llm`.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.commands.register({
    name: COMMAND_NAME,
    description: '用当前模型解释一条待审批命令的风险（审批卡片自动调用）',
    recordInput: false,
    handler: (invocation) => explain(ctx, invocation),
  }), 'approval-risk: explain command')
}
