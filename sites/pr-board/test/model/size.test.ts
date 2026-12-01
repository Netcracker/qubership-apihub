import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  computeLineCounts,
  creatureEvents,
  derivePrSize,
  formatSizeTooltip,
  formatTierLabel,
  isExcludedSizeFile,
  SIZE_TIERS,
  sizeTier,
  TSHIRT_SIZES,
} from '../../src/model/size.ts'

test('every T-shirt size tier maps its exact LoC boundaries and four distinct creature units', () => {
  assert.deepEqual(SIZE_TIERS.map((t) => t.size), [...TSHIRT_SIZES])
  const cases: [number, string, string][] = [
    [0, 'XXS', '1'],
    [1, 'XXS', '1'],
    [10, 'XXS', '1'],
    [11, 'XS', '1+'],
    [50, 'XS', '1+'],
    [51, 'S', '2'],
    [100, 'S', '2'],
    [101, 'M', '3'],
    [250, 'M', '3'],
    [251, 'L', '4'],
    [500, 'L', '4'],
    [501, 'XL', '5'],
    [1000, 'XL', '5'],
    [1001, 'XXL', '6'],
    [2000, 'XXL', '6'],
    [2001, 'XXXL', '7'],
    [5000, 'XXXL', '7'],
    [5001, 'XXXXL', 'Legendary'],
    [50000, 'XXXXL', 'Legendary'],
  ]
  for (const [loc, expectedSize, expectedLevel] of cases) {
    const tier = sizeTier(loc)
    assert.equal(tier.size, expectedSize, `loc=${loc}`)
    assert.equal(tier.level, expectedLevel, `loc=${loc}`)
  }
  const allUnits = SIZE_TIERS.flatMap((tier) => tier.units)
  assert.equal(allUnits.length, 36)
  assert.equal(new Set(allUnits.map((u) => u.id)).size, 36)
  assert.equal(new Set(allUnits.map((u) => u.name)).size, 36)
  assert.ok(allUnits.every((u) => u.tooltip.length > 10))
})

test('every creature unit has a valid 116x128 local custom PNG portrait', () => {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  for (const tier of SIZE_TIERS) {
    for (const unit of tier.units) {
      const path = new URL(`../../src/assets/creatures/${unit.id}.png`, import.meta.url)
      assert.equal(existsSync(path), true, `missing ${unit.id}.png`)
      const bytes = readFileSync(path)
      assert.deepEqual(bytes.subarray(0, 8), pngSignature, `${unit.id}.png header`)
      assert.equal(bytes.readUInt32BE(16), 116, `${unit.id}.png width`)
      assert.equal(bytes.readUInt32BE(20), 128, `${unit.id}.png height`)
    }
  }
})

test('lockfiles, snapshots, and minified/generated files are excluded from clean LoC', () => {
  for (
    const excluded of [
      'pnpm-lock.yaml',
      'frontend/package-lock.json',
      'backend/go.sum',
      'apm.lock.yaml',
      'Cargo.lock',
      'src/__snapshots__/App.test.tsx.snap',
      'dist/bundle.min.js',
      'api/proto/service.pb.go',
    ]
  ) {
    assert.equal(isExcludedSizeFile(excluded), true, excluded)
  }
  for (const kept of ['src/App.tsx', 'package.json', 'backend/main.go', 'README.md']) {
    assert.equal(isExcludedSizeFile(kept), false, kept)
  }
  const counts = computeLineCounts(1820, 1710, [
    { path: 'package.json', additions: 20, deletions: 10 },
    { path: 'pnpm-lock.yaml', additions: 1800, deletions: 1700 },
  ])
  assert.deepEqual(counts, {
    additions: 20,
    deletions: 10,
    totalAdditions: 1820,
    totalDeletions: 1710,
  })
})

test('derivePrSize chooses a deterministic unit by PR number % 4 and formats tooltips and creature events', () => {
  const base = {
    title: 'revert(ui): restore previous header',
    additions: 3,
    deletions: 1,
    totalAdditions: 503,
    totalDeletions: 501,
    ci: 'failing' as const,
    review: 'none' as const,
    mergeable: 'conflicts' as const,
    requestedReviewers: [{ login: 'anna-dev', avatarUrl: null, bot: false, team: false }],
  }
  const units = [0, 1, 2, 3].map((n) => derivePrSize({ ...base, number: 1420 + n }, 0).unit.id)
  assert.deepEqual(units, ['peasant', 'imp', 'gremlin', 'goblin'])
  const info = derivePrSize({ ...base, number: 1420 }, 0)
  assert.equal(info.size, 'XXS')
  assert.equal(info.excludedLoc, 1000)
  assert.deepEqual(info.achievements, [
    'A wandering creature appears!',
    'Resurrection spell has been cast.',
    'Prepare for battle!',
    'Battlefield obstacle detected.',
    'Your hero has been defeated.',
  ])
  const tooltip = formatSizeTooltip(info)
  assert.match(tooltip, /Peasant · XXS \(Tier 1\)/)
  assert.match(tooltip, /4 LoC \(\+3 \/ -1\), 1004 total with lockfiles/)
  assert.match(tooltip, /Earns the repository one gold per day\./)
  assert.match(tooltip, /A wandering creature appears!/)

  const legendary = derivePrSize({
    ...base,
    number: 1423,
    title: 'feat: rewrite',
    additions: 4000,
    deletions: 2000,
    totalAdditions: 4000,
    totalDeletions: 2000,
    ci: 'passing',
    review: 'approved',
    mergeable: 'clean',
    requestedReviewers: [],
  }, 35)
  assert.equal(legendary.unit.name, 'Azure Dragon')
  assert.equal(formatTierLabel(legendary.level), 'Legendary')
  assert.deepEqual(legendary.achievements, [
    'The creatures wish to join your army.',
    'An ancient evil awakens.',
  ])
  assert.doesNotMatch(formatSizeTooltip(legendary), /with lockfiles/)
  assert.deepEqual(
    creatureEvents({
      title: 'fix: x',
      ci: 'passing',
      review: 'changes_requested',
      mergeable: 'clean',
      requestedReviewers: [],
    }, 5),
    ['Your army suffers heavy losses.'],
  )
})
