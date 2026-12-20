import { describe, expect, it } from 'vitest'
import {
  changelogLine,
  isNone,
  numberOf,
  overrideBlock,
  parseSubject,
  ships
} from '../scripts/release-notes.mjs'

describe('changelogLine', () => {
  const template = (line: string) =>
    `## What and why\n\nWords.\n\n## Changelog line\n\n<!--\nOne line.\n-->\n${line}\n- [x] patch\n- [ ] minor\n\n## Checks\n\n- [x] tests\n`

  it('reads the line and drops the comment and the checkboxes', () => {
    expect(changelogLine(template('The storm alert moved.'))).toBe(
      'The storm alert moved.'
    )
  })

  it('joins a wrapped line, and reads GitHub line endings', () => {
    expect(
      changelogLine(template('The storm\nalert moved.').replace(/\n/g, '\r\n'))
    ).toBe('The storm alert moved.')
  })

  it('reads a section that ends the body', () => {
    expect(changelogLine('## Changelog line\n\nLast.')).toBe('Last.')
  })

  it('is null when blank, missing, or there is no body', () => {
    expect(changelogLine(template(''))).toBeNull()
    expect(changelogLine('## What and why\n\nWords.')).toBeNull()
    expect(changelogLine(null)).toBeNull()
  })
})

describe('parseSubject', () => {
  it('keeps the type, scope and breaking mark', () => {
    expect(parseSubject('feat(map)!: draw it (#52)')).toEqual({
      prefix: 'feat(map)!',
      text: 'draw it',
      number: '52'
    })
  })

  it('is null for a type the changelog hides', () => {
    expect(parseSubject('chore(deps): bump space-weather (#373)')).toBeNull()
    expect(numberOf('chore(deps): bump space-weather (#373)')).toBe('373')
  })
})

it('takes "none" as no note, and a sentence that starts with it as one', () => {
  expect(isNone('none')).toBe(true)
  expect(isNone('None.')).toBe(true)
  expect(isNone('None of the alerts sound twice.')).toBe(false)
  expect(isNone(null)).toBe(false)
})

it('counts only what the package publishes as shipping', () => {
  expect(ships(['src/parse.ts', 'test/parse.test.ts'])).toBe(true)
  expect(ships(['public/geo.js'])).toBe(true)
  expect(ships(['scripts/goldens.mjs', '.github/workflows/ci.yml'])).toBe(false)
})

it('separates notes by a blank line, so each is its own commit', () => {
  expect(overrideBlock(['fix: a', 'feat: b'])).toBe(
    'BEGIN_COMMIT_OVERRIDE\nfix: a\n\nfeat: b\nEND_COMMIT_OVERRIDE'
  )
})
