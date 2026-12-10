/**
 * One call of an opencode agent, shared by every flow (review, analyze, implement).
 *
 * It runs the agent, records its cost whatever happens, writes the final answer next to the events, and validates the
 * JSON contract. The cost record is pushed to `costs` before anything can throw, so the caller can write it to the
 * state also when the call fails.
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const usage = require('./usage')
const { extractJson, validate } = require('./contract')
const { runAgent } = require('./opencode')
const log = require('./log')

const FAILURE_LIMIT = 500
const GENERIC_SERVER_ERROR = /^Unexpected server error\b/i

function clipFailure(text) {
  const oneLine = String(text ?? '').replace(/\s+/g, ' ').trim()
  return oneLine.length > FAILURE_LIMIT ? oneLine.slice(0, FAILURE_LIMIT - 1) + '…' : oneLine
}

/** Reads one logfmt `key="value"` or `key=value` field from a log line, or null when absent. */
function logfmtField(line, key) {
  const quoted = new RegExp(`(?:^|\\s)${key}=("(?:\\\\.|[^"\\\\])*")`)
  const quotedMatch = line.match(quoted)
  if (quotedMatch) {
    try {
      const value = JSON.parse(quotedMatch[1])
      if (typeof value === 'string' && value.trim()) return value
    } catch {
      const raw = quotedMatch[1].slice(1, -1)
      if (raw.trim()) return raw
    }
  }
  const bare = new RegExp(`(?:^|\\s)${key}=([^\\s"]+)`)
  const bareMatch = line.match(bare)
  if (bareMatch && bareMatch[1].trim()) return bareMatch[1]
  return null
}

/**
 * Extracts the error summary from opencode's `level=ERROR` stderr lines. Prefers a line whose `ref=` matches `ref`
 * when given, else the last `level=ERROR` line. Drops stack traces carried in `cause=`.
 */
function extractStderrError(stderrTail, ref = null) {
  const errorLines = String(stderrTail ?? '')
    .split(/\r?\n/)
    .filter((line) => /(?:^|\s)level=ERROR(?:\s|$)/.test(line))
  if (errorLines.length === 0) return null
  const matched = ref && errorLines.findLast((line) => logfmtField(line, 'ref') === ref)
  const line = matched || errorLines[errorLines.length - 1]
  const field = logfmtField(line, 'error') ?? logfmtField(line, 'message')
  if (field) {
    const firstLine = field.split(/\r?\n/).find((l) => l.trim()) ?? field
    return clipFailure(firstLine)
  }
  return clipFailure(line.replace(/\s+cause="(?:\\.|[^"\\])*"/, ''))
}

/** Turns one `error` JSON event payload into `{ text, ref, generic }`, or null when empty. */
function parseEventError(err) {
  if (err === null || err === undefined) return null
  if (typeof err === 'string') {
    const text = clipFailure(err)
    return text ? { text, ref: null, generic: GENERIC_SERVER_ERROR.test(text) } : null
  }
  if (typeof err === 'object') {
    const name = typeof err.name === 'string' && err.name && err.name !== 'UnknownError' ? err.name : null
    const rawMessage =
      typeof err.data?.message === 'string'
        ? err.data.message
        : typeof err.message === 'string'
          ? err.message
          : null
    const ref = typeof err.data?.ref === 'string' ? err.data.ref : typeof err.ref === 'string' ? err.ref : null
    if (rawMessage && rawMessage.trim()) {
      const headline = rawMessage.split(/\r?\n/).find((l) => l.trim()) ?? rawMessage
      const generic = GENERIC_SERVER_ERROR.test(headline.trim())
      const text = clipFailure(name ? `${name}: ${headline}` : headline)
      return { text, ref, generic }
    }
    const serialized = clipFailure(JSON.stringify(err))
    return serialized ? { text: serialized, ref, generic: false } : null
  }
  return null
}

/**
 * Picks a concise failure reason for a non-zero opencode exit without a final answer.
 *
 * Prefers a specific `error` event from the JSON stream. When the last event is a generic server error (pointing to
 * the server log via `ref`), or when no error event was emitted, reads the `error=` or `message=` field from the
 * matching or last `level=ERROR` line in stderr so stack traces and shutdown logs do not hide the cause. Falls back
 * to the last 500 characters of stderr when no structured error is present.
 */
function failureDetail(errors, stderrTail) {
  const parsed = (errors ?? []).map(parseEventError).filter(Boolean)
  const lastEvent = parsed[parsed.length - 1] ?? null
  if (lastEvent && !lastEvent.generic) return lastEvent.text
  const stderrError = extractStderrError(stderrTail, lastEvent?.ref ?? null)
  if (stderrError) return stderrError
  const specificEvent = parsed.findLast((e) => !e.generic)
  if (specificEvent) return specificEvent.text
  if (lastEvent) return lastEvent.text
  return String(stderrTail ?? '').slice(-FAILURE_LIMIT)
}

/**
 * Runs `agent` with `inputFile` and `files` attached and returns its output, validated against the schema `schema`
 * of lib/contract.js.
 *
 * @param {object} options
 * @param {string} options.flow `review`, `analyze`, or `implement`, for the cost record
 * @param {string} options.role the role in the cost record (the agent name, as a rule)
 * @param {string} options.agent the opencode agent
 * @param {{id: string, variant: string|null}} options.model
 * @param {string} options.message the prompt; the input file is attached next to it
 * @param {string} options.inputFile
 * @param {string[]} [options.files] attached after the input file: the attachments of the issue
 * @param {string} options.out folder for `<agent><suffix>.jsonl` (events) and `<agent><suffix>.final.md` (answer)
 * @param {object[]} options.costs the cost record of this call is appended here
 * @param {string} options.runUrl
 * @param {string} options.schema name in `SCHEMAS`
 * @param {(output: object) => void} [options.check] semantic check; throws `ContractError`
 * @param {string} [options.suffix] tells calls of one agent apart, for example `-r2` for round 2
 * @param {{ runAgent?: Function }} [options.deps] `runAgent` is injectable so that tests never start opencode
 */
async function callAgent({
  flow,
  role,
  agent,
  model,
  message,
  inputFile,
  files = [],
  out,
  costs,
  runUrl,
  schema,
  check,
  suffix = '',
  deps = {},
}) {
  const run = deps.runAgent ?? runAgent
  const eventsFile = path.join(out, `${agent}${suffix}.jsonl`)
  const result = await run({ agent, model, message, files: [inputFile, ...files], cwd: process.cwd(), eventsFile })
  const summary = usage.summarize(usage.parseEvents(result.eventsText))
  costs.push(usage.costRecord({ run: runUrl, flow, role, model: model.id, variant: model.variant, summary }))
  log.info(`${agent} usage`, {
    exitCode: result.exitCode,
    steps: summary.steps,
    uncached: summary.input,
    cached: summary.cached,
    output: summary.output,
    reasoning: summary.reasoning,
    usd: usage.formatUsd(summary.usd),
  })
  fs.writeFileSync(path.join(out, `${agent}${suffix}.final.md`), summary.finalText)
  if (result.exitCode !== 0 && !summary.finalText) {
    throw new Error(`${agent} exited with ${result.exitCode}: ${failureDetail(summary.errors, result.stderrTail)}`)
  }
  let output
  try {
    output = validate(schema, extractJson(summary.finalText))
    if (check) check(output)
  } catch (err) {
    log.error(`${agent} broke its output contract: ${err.message}`)
    throw err
  }
  log.json(`${agent} output`, output)
  return output
}

module.exports = { callAgent, failureDetail }
