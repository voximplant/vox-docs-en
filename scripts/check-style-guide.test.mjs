import test from 'node:test'
import assert from 'node:assert/strict'
import {
  checkMarkdown,
  checkVoxengineConfig,
  shouldCheckPage,
} from './check-style-guide.mjs'

function at(violations, source, line, match, rule) {
  const text = source.split('\n')[line - 1]
  const column = text.indexOf(match) + 1
  assert.ok(column > 0, `line ${line} does not contain ${match}: ${text}`)
  const hit = violations.find((violation) => (
    violation.line === line
    && violation.column === column
    && violation.rule === rule
    && violation.match === match
  ))
  assert.ok(
    hit,
    `missing ${rule} "${match}" at ${line}:${column}\n${violations.map((violation) => (
      `${violation.line}:${violation.column} ${violation.rule} ${violation.match}`
    )).join('\n')}`,
  )
  assert.match(hit.suggestion, /.+/)
  assert.match(hit.snippet, /.+/ )
  return hit
}

function lineNumber(source, needle) {
  const line = source.split('\n').findIndex((entry) => entry.includes(needle))
  assert.ok(line >= 0, `missing line ${needle}`)
  return line + 1
}

test('flags visible prose and ignores urls, code, slugs, and identifiers', () => {
  const fence = '```'
  const source = [
    '---',
    'title: Inbound calls',
    'subtitle: Outbound overview',
    'description: Use ASR and speech synthesis',
    'slug: inbound-calls',
    'canonical: https://example.com/inbound-calls',
    '---',
    '',
    '# Outbound setup',
    '',
    'Place an inbound call.',
    '',
    'See [outbound routing](/inbound-calls) and /realtime-asr.',
    '',
    'Visit https://example.com/docs/inbound-calls and /outbound-calls.',
    '',
    `${fence}js title="Inbound scenario"`,
    'const inbound = true',
    'const outbound = false',
    'Modules.ASR',
    'speech synthesis',
    fence,
    '',
    'Use `Modules.ASR` and `outboundProxy` near InboundAudioStats createASR ASRModelList.',
    '',
    'Compare inbound/outbound routing.',
    '',
    '![inbound diagram](/images/outbound-flow.png)',
    '',
    '<Card title="Inbound calls" href="/inbound-calls" icon="phone">',
    '  Answer an outbound call with ASR and speech synthesis.',
    '</Card>',
    '',
    '<Note title={"Outbound note"} href="/outbound-calls" />',
    '',
  ].join('\n')

  const violations = checkMarkdown(source, 'fixture.mdx')
  const direction = 'no-inbound-outbound'
  const asr = 'no-asr-in-prose'
  const speech = 'no-speech-synthesis-in-prose'

  at(violations, source, lineNumber(source, 'title: Inbound calls'), 'Inbound', direction)
  at(violations, source, lineNumber(source, 'subtitle: Outbound overview'), 'Outbound', direction)
  at(violations, source, lineNumber(source, 'description: Use ASR'), 'ASR', asr)
  at(violations, source, lineNumber(source, 'description: Use ASR'), 'speech synthesis', speech)
  at(violations, source, lineNumber(source, '# Outbound setup'), 'Outbound', direction)
  at(violations, source, lineNumber(source, 'Place an inbound call.'), 'inbound', direction)
  at(violations, source, lineNumber(source, 'See [outbound routing]'), 'outbound', direction)
  at(violations, source, lineNumber(source, 'Compare inbound/outbound'), 'inbound', direction)
  at(violations, source, lineNumber(source, 'Compare inbound/outbound'), 'outbound', direction)
  at(violations, source, lineNumber(source, '![inbound diagram]'), 'inbound', direction)
  at(violations, source, lineNumber(source, '<Card title="Inbound calls"'), 'Inbound', direction)
  at(violations, source, lineNumber(source, 'Answer an outbound call'), 'outbound', direction)
  at(violations, source, lineNumber(source, 'Answer an outbound call'), 'ASR', asr)
  at(violations, source, lineNumber(source, 'Answer an outbound call'), 'speech synthesis', speech)
  at(violations, source, lineNumber(source, 'title={"Outbound note"}'), 'Outbound', direction)
  at(violations, source, lineNumber(source, 'title="Inbound scenario"'), 'Inbound', direction)

  const linkLine = lineNumber(source, 'See [outbound routing]')
  assert.deepEqual(
    violations.filter((violation) => violation.line === linkLine).map((violation) => violation.match),
    ['outbound'],
  )

  const silentNeedles = [
    'slug: inbound-calls',
    'canonical: https://example.com/inbound-calls',
    'Visit https://example.com/docs/inbound-calls',
    'const inbound = true',
    'Modules.ASR',
    'Use `Modules.ASR`',
  ]
  for (const needle of silentNeedles) {
    const line = lineNumber(source, needle)
    const hits = violations.filter((violation) => violation.line === line)
    assert.deepEqual(hits, [], `false positive on ${needle}: ${JSON.stringify(hits)}`)
  }

  assert.equal(violations.filter((violation) => violation.rule === direction).length, 12)
  assert.equal(violations.filter((violation) => violation.rule === asr).length, 2)
  assert.equal(violations.filter((violation) => violation.rule === speech).length, 2)
  assert.equal(violations.length, 16)
})

test('supports Fern math and skips code filename titles while checking visible prose', () => {
  const source = '$$\n\\\\frac{1}{2}\n$$\n\n<Code title="place-outbound-call.js" />\n\nAn outbound call.\n'
  const violations = checkMarkdown(source, 'math.mdx')
  assert.equal(violations.filter((v) => v.rule === 'mdx-parse-error').length, 0)
  assert.equal(violations.filter((v) => v.rule === 'no-inbound-outbound').length, 1)
})
