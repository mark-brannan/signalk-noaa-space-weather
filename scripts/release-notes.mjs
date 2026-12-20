#!/usr/bin/env node
// Gives release-please the note text a user can read. It builds the changelog
// from commit subjects, so a bump of the space-weather package would arrive as
// "bump space-weather from 0.1.6 to 0.1.7", which says nothing about what
// changes on a boat.
//
// For every commit since the last tag, this writes a BEGIN_COMMIT_OVERRIDE
// block into its merged pull request, which release-please reads in place of
// the commit message:
//
//   a space-weather bump   one line per change that ships in the package
//   any other feat/fix     the "Changelog line" of its own pull request
//
// A pull request that already has a block is left alone, so a hand-written
// note wins and a re-run changes nothing.
//
//   node scripts/release-notes.mjs            # write the blocks
//   node scripts/release-notes.mjs --dry-run  # print them
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const PLUGIN = 'mark-brannan/signalk-noaa-space-weather'
const PACKAGE = 'mark-brannan/space-weather'

// The types release-please-config.json shows to a reader.
const HEADER = /^((?:feat|fix|perf)(?:\([^)]+\))?!?): (.+?)(?: \(#(\d+)\))?$/

export function parseSubject(subject) {
  const match = HEADER.exec(subject)
  return match && { prefix: match[1], text: match[2], number: match[3] }
}

export const numberOf = (subject) => /\(#(\d+)\)$/.exec(subject)?.[1]

/** The "Changelog line" a pull request body carries, or null if left blank. */
export function changelogLine(body) {
  const section = /^## Changelog line[^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(
    (body ?? '').replace(/\r\n/g, '\n')
  )
  if (!section) return null
  const line = section[1]
    .split('<!--')
    .map((part, i) => (i ? part.split('-->').slice(1).join('-->') : part))
    .join('')
    .split('\n')
    .filter((l) => !/^\s*- \[[ x]\]/i.test(l))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return line || null
}

/** A change its author says no user can notice. */
export const isNone = (line) => /^none\.?$/i.test(line ?? '')

/** What npm publishes of the space-weather package: dist, built from src, and
 * public. A change to neither never reaches a user. */
export const ships = (files) => files.some((f) => /^(src|public)\//.test(f))

export function overrideBlock(notes) {
  return `BEGIN_COMMIT_OVERRIDE\n${notes.join('\n\n')}\nEND_COMMIT_OVERRIDE`
}

const run = (command, args, input) =>
  execFileSync(command, args, {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024
  }).trim()
const api = (path) => JSON.parse(run('gh', ['api', path]))

function lockedVersion(ref) {
  const lock = JSON.parse(run('git', ['show', `${ref}:package-lock.json`]))
  return lock.packages['node_modules/space-weather']?.version
}

function packageNotes(from, to) {
  const { commits } = api(`repos/${PACKAGE}/compare/v${from}...v${to}`)
  return commits.flatMap(({ commit }) => {
    const change = parseSubject(commit.message.split('\n')[0])
    if (!change?.number) return []
    const pull = `repos/${PACKAGE}/pulls/${change.number}`
    const files = api(`${pull}/files?per_page=100`).map((f) => f.filename)
    if (!ships(files)) return []
    const { body, html_url } = api(pull)
    const line = changelogLine(body)
    if (isNone(line)) return []
    const text = line ?? change.text
    return [`${change.prefix}: ${text} ([details](${html_url}))`]
  })
}

function main() {
  const dryRun = process.argv.includes('--dry-run')
  const tag = run('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*'])
  const commits = run('git', ['log', '--format=%H %s', `${tag}..HEAD`])
  for (const line of commits.split('\n').filter(Boolean)) {
    const sha = line.slice(0, 40)
    const subject = line.slice(41)
    const number = numberOf(subject)
    if (!number) continue

    const from = lockedVersion(`${sha}~1`)
    const to = lockedVersion(sha)
    const change = parseSubject(subject)
    if (from === to && !change) continue

    const { body } = api(`repos/${PLUGIN}/pulls/${number}`)
    if (body?.includes('BEGIN_COMMIT_OVERRIDE')) continue

    const own = changelogLine(body)
    const notes = from && to && from !== to ? packageNotes(from, to) : []
    if (change && own && !isNone(own)) notes.unshift(`${change.prefix}: ${own}`)
    if (!notes.length) continue

    const block = overrideBlock(notes)
    console.log(`#${number}\n${block}\n`)
    if (dryRun) continue
    run(
      'gh',
      ['api', '-X', 'PATCH', `repos/${PLUGIN}/pulls/${number}`, '--input', '-'],
      JSON.stringify({ body: `${body ?? ''}\n\n${block}\n` })
    )
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
