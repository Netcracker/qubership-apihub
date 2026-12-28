'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { entries, recipients, main } = require('./email-recipients')

test('entries splits comma- and newline-separated lists and drops blanks', () => {
  assert.deepEqual(entries(' a@b.com, b@c.org \n c@d.net , '), ['a@b.com', 'b@c.org', 'c@d.net'])
  assert.deepEqual(entries(''), [])
  assert.deepEqual(entries(undefined), [])
})

test('recipients validates addresses and removes case-insensitive duplicates', () => {
  assert.deepEqual(
    recipients('Alice@Example.com, bob@example.com, alice@example.com'),
    ['Alice@Example.com', 'bob@example.com'],
  )
  assert.deepEqual(recipients('   '), [])
})

test('recipients rejects invalid entries without echoing the address', () => {
  assert.throws(
    () => recipients('good@example.com, bad-address@localhost'),
    (err) => err.message.includes('Recipient 2 of 2') && !err.message.includes('bad-address'),
  )
  assert.throws(
    () => recipients('no-at-sign.com'),
    (err) => err.message.includes('Recipient 1 of 1') && !err.message.includes('no-at-sign'),
  )
})

test('main masks every entry before writing to GITHUB_OUTPUT', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipients-test-'))
  const outFile = path.join(dir, 'output')
  const lines = []
  try {
    const result = main(
      { AGENT_REPORT_EMAIL_TO: 'a@example.com, b@example.com', GITHUB_OUTPUT: outFile },
      (line) => lines.push(line),
    )
    assert.deepEqual(result, ['a@example.com', 'b@example.com'])
    assert.deepEqual(lines.slice(0, 2), ['::add-mask::a@example.com', '::add-mask::b@example.com'])
    assert.match(lines[2], /2 addresses/)
    assert.equal(fs.readFileSync(outFile, 'utf8'), 'to=a@example.com,b@example.com\n')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('main writes empty output when no recipients are configured', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipients-empty-'))
  const outFile = path.join(dir, 'output')
  const lines = []
  try {
    const result = main({ AGENT_REPORT_EMAIL_TO: '', GITHUB_OUTPUT: outFile }, (line) => lines.push(line))
    assert.deepEqual(result, [])
    assert.equal(fs.readFileSync(outFile, 'utf8'), 'to=\n')
    assert.match(lines[0], /skipping email/i)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
