#!/usr/bin/env node
/**
 * Validates and masks the email recipient list for the weekly report workflow.
 *
 * Reads a comma- or newline-separated list from `AGENT_REPORT_EMAIL_TO` (or `EMAIL_TO`), emits `::add-mask::`
 * for every entry before any further logging so addresses never appear in public workflow logs, validates each
 * address, removes case-insensitive duplicates, and appends `to=<addresses>` to `$GITHUB_OUTPUT`.
 */
'use strict'

const fs = require('node:fs')

/** One `@`, no whitespace, and a dot inside the domain. */
const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** Splits a comma- or newline-separated recipient list into trimmed non-empty entries. */
function entries(list) {
  return String(list ?? '')
    .split(/[,\r\n]+/)
    .map((each) => each.trim())
    .filter(Boolean)
}

/**
 * Validates all entries in `list` and returns unique addresses in their original order.
 * The error names the 1-based position without echoing the address, because logs are public.
 */
function recipients(list) {
  const all = entries(list)
  const bad = all.findIndex((each) => !ADDRESS.test(each))
  if (bad >= 0) {
    throw new Error(
      `Recipient ${bad + 1} of ${all.length} is not a valid email address: expected one @, no spaces, and a dot in the domain.`,
    )
  }
  const seen = new Set()
  const unique = []
  for (const each of all) {
    const key = each.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(each)
  }
  return unique
}

function main(env = process.env, write = (line) => console.log(line)) {
  const raw = env.AGENT_REPORT_EMAIL_TO || env.EMAIL_TO || ''
  for (const each of entries(raw)) write(`::add-mask::${each}`)
  const to = recipients(raw)
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `to=${to.join(',')}\n`)
  write(
    to.length
      ? `The weekly report email goes to ${to.length} ${to.length === 1 ? 'address' : 'addresses'}.`
      : 'No weekly report email recipients configured; skipping email.',
  )
  return to
}

if (require.main === module) {
  try {
    main()
  } catch (error) {
    console.log(`::error::${error?.message ?? String(error)}`)
    process.exit(1)
  }
}

module.exports = { entries, recipients, main }
