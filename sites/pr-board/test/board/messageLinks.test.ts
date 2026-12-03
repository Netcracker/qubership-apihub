import assert from 'node:assert/strict'
import { test } from 'node:test'
import { splitMessageLinks } from '../../src/board/messageLinks.ts'

test('a GitHub URL in a message becomes a link without the full stop after it', () => {
  assert.deepEqual(splitMessageLinks('Adjust it at https://github.com/settings/tokens/1. Then retry.'), [
    { text: 'Adjust it at ' },
    { text: 'https://github.com/settings/tokens/1', url: 'https://github.com/settings/tokens/1' },
    { text: '. Then retry.' },
  ])
})

test('a URL of another site stays text, and a message without URLs is one part', () => {
  assert.deepEqual(splitMessageLinks('See https://example.com/x or https://docs.github.com/a'), [
    { text: 'See https://example.com/x or ' },
    { text: 'https://docs.github.com/a', url: 'https://docs.github.com/a' },
  ])
  assert.deepEqual(splitMessageLinks('No links here.'), [{ text: 'No links here.' }])
  assert.deepEqual(splitMessageLinks('https://github.com.evil.example/a'), [{
    text: 'https://github.com.evil.example/a',
  }])
})
