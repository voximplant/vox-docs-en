#!/usr/bin/env node

// Style-guide linter for author-written docs prose.
//
// Markdown/MDX is parsed with the remark AST already installed via
// `@mdx-js/mdx` (`unified` + `remark-parse` + `remark-mdx`). Only visible
// prose is checked: text nodes, image alt, and JSX string attributes
// title/subtitle/label/alt, plus a fenced code block's visible `title`.
// Code bodies, inline code, URLs, ESM, and raw HTML are skipped. Frontmatter
// is parsed with `yaml` and only title/subtitle/
// description/headline are checked.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkMdx from 'remark-mdx'
import remarkMath from 'remark-math'
import YAML from 'yaml'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..')
const FRONTMATTER_KEYS = new Set(['title', 'subtitle', 'description', 'headline'])
const VISIBLE_JSX_ATTRS = new Set(['title', 'subtitle', 'label', 'alt'])
const SKIP_NODE_TYPES = new Set([
  'code',
  'inlineCode',
  'html',
  'mdxjsEsm',
  'mdxFlowExpression',
  'mdxTextExpression',
  'definition',
  'footnoteDefinition',
  'yaml',
])

const URL_CHAR = /[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]/

const parser = unified().use(remarkParse).use(remarkMath).use(remarkMdx)

function casedWord(match, replacement) {
  if (match === match.toUpperCase()) return replacement.toUpperCase()
  if (match[0] === match[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1)
  return replacement
}

const RULES = [
  {
    id: 'no-inbound-outbound',
    regex: /\binbound\b/gi,
    suggest: (match) => `use "${casedWord(match, 'incoming')}"`,
  },
  {
    id: 'no-inbound-outbound',
    regex: /\boutbound\b/gi,
    suggest: (match) => `use "${casedWord(match, 'outgoing')}"`,
  },
  {
    id: 'no-asr-in-prose',
    regex: /\bASR\b/g,
    suggest: () => 'use "speech-to-text" or "STT" (write "a speech-to-text …" or "an STT …"), or wrap the VoxEngine module name in backticks (`Modules.ASR` / `ASR`)',
  },
  {
    id: 'no-speech-synthesis-in-prose',
    regex: /\bspeech synthesis\b/gi,
    suggest: (match) => `use "${casedWord(match, 'text-to-speech')}" (keep the article grammatical: "a text-to-speech …")`,
  },
]

export function shouldCheckPage(relFromPages) {
  const norm = String(relFromPages || '').replace(/\\/g, '/').replace(/^\.?\//, '')
  if (!/\.mdx?$/i.test(norm)) return false
  return !EXCLUDED_PAGE_PREFIXES.some((prefix) => norm.startsWith(prefix))
}

function normalize(source) {
  return String(source || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

function offsetToLineCol(source, offset) {
  let line = 1
  let column = 1
  const end = Math.max(0, Math.min(offset, source.length))
  for (let i = 0; i < end; i += 1) {
    if (source[i] === '\n') {
      line += 1
      column = 1
    } else {
      column += 1
    }
  }
  return { line, column }
}

function snippetAt(source, index, length) {
  const start = Math.max(0, index - 32)
  const end = Math.min(source.length, index + length + 32)
  const text = source.slice(start, end).replace(/\s+/g, ' ').trim()
  const prefix = start > 0 ? '…' : ''
  const suffix = end < source.length ? '…' : ''
  return `${prefix}${text}${suffix}`
}

function isUrlToken(text, index, length) {
  let start = index
  let end = index + length
  while (start > 0 && URL_CHAR.test(text[start - 1])) start -= 1
  while (end < text.length && URL_CHAR.test(text[end])) end += 1
  const token = text.slice(start, end)
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(token)) return true
  if (token.startsWith('/') || token.startsWith('#/') || token.startsWith('./') || token.startsWith('../')) return true
  if (/^www\./i.test(token)) return true
  return (token.match(/\//g) || []).length >= 2
}

function addViolation(violations, seen, violation) {
  const key = `${violation.rule}\0${violation.index}\0${violation.match}`
  if (seen.has(key)) return
  seen.add(key)
  violations.push(violation)
}

function scanText(text, baseOffset, source, file, violations, seen) {
  if (!text) return
  for (const rule of RULES) {
    const regex = new RegExp(rule.regex.source, rule.regex.flags)
    let match = regex.exec(text)
    while (match) {
      if (!isUrlToken(text, match.index, match[0].length)) {
        const index = baseOffset + match.index
        const point = offsetToLineCol(source, index)
        addViolation(violations, seen, {
          file,
          line: point.line,
          column: point.column,
          rule: rule.id,
          match: match[0],
          index,
          length: match[0].length,
          snippet: snippetAt(source, index, match[0].length),
          suggestion: rule.suggest(match[0]),
        })
      }
      match = regex.exec(text)
    }
  }
}

function maskCodeAndUrls(text) {
  let masked = text.replace(
    /(^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2\3[ \t]*(?=\n|$)/g,
    (block) => block.replace(/[^\n]/g, ' '),
  )
  masked = masked.replace(/``[\s\S]*?``|`[^`\n]*`/g, (span) => ' '.repeat(span.length))
  masked = masked.replace(/(!?\[[^\]]*\]\()([^)\n]*)(\))/g, (full, open, url, close) => (
    open + ' '.repeat(url.length) + close
  ))
  return masked
}

function scanPlain(text, baseOffset, source, file, violations, seen) {
  const masked = maskCodeAndUrls(text)
  scanText(masked, baseOffset, source, file, violations, seen)
}

function quotedAttributeValue(raw) {
  const match = raw.match(/^[^\s=]+\s*=\s*(['"])([\s\S]*)\1\s*$/)
  if (!match) return null
  const quoteAt = raw.indexOf(match[1])
  return { value: match[2], offset: quoteAt + 1 }
}

function expressionString(raw) {
  const trimmed = raw.trim()
  const pad = raw.indexOf(trimmed)
  const match = trimmed.match(/^(?:\{\s*)?(['"])([\s\S]*)\1(?:\s*\})?$/)
  if (!match) return null
  const quoteAt = trimmed.lastIndexOf(match[1], trimmed.length - 1)
  const openingQuote = trimmed.indexOf(match[1])
  if (openingQuote < 0 || openingQuote >= quoteAt) return null
  return { value: trimmed.slice(openingQuote + 1, quoteAt), offset: pad + openingQuote + 1 }
}

function scanFenceTitle(node, source, file, violations, seen) {
  const start = node.position?.start?.offset
  const end = node.position?.end?.offset
  if (start == null || end == null) return
  const raw = source.slice(start, end)
  const newline = raw.indexOf('\n')
  const info = newline >= 0 ? raw.slice(0, newline) : raw
  const titles = /\btitle\s*=\s*(['"])([\s\S]*?)\1/g
  let match
  while ((match = titles.exec(info))) {
    const quoteAt = match[0].indexOf(match[1])
    scanText(match[2], start + match.index + quoteAt + 1, source, file, violations, seen)
  }
}

function walk(node, source, file, violations, seen) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'code') {
    scanFenceTitle(node, source, file, violations, seen)
    return
  }
  if (SKIP_NODE_TYPES.has(node.type)) return

  if (node.type === 'image' || node.type === 'imageReference') {
    const start = node.position?.start?.offset
    const end = node.position?.end?.offset
    const alt = typeof node.alt === 'string' ? node.alt : ''
    if (alt && start != null && end != null) {
      const raw = source.slice(start, end)
      const rel = raw.indexOf(alt)
      if (rel >= 0) scanText(alt, start + rel, source, file, violations, seen)
    }
    return
  }

  if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
    for (const attr of node.attributes || []) {
      if (!attr || attr.type === 'mdxJsxExpressionAttribute') continue
      if (!VISIBLE_JSX_ATTRS.has(String(attr.name || ''))) continue
      const start = attr.position?.start?.offset
      const end = attr.position?.end?.offset
      if (start == null || end == null) continue
      const raw = source.slice(start, end)
      if (typeof attr.value === 'string') {
        if (attr.name === 'title' && /\.(?:js|ts|jsx|tsx|py|json|sh|yaml|yml)$/i.test(attr.value)) continue;
        const quoted = quotedAttributeValue(raw)
        if (quoted) scanText(quoted.value, start + quoted.offset, source, file, violations, seen)
        else scanText(attr.value, start, source, file, violations, seen)
      } else if (attr.value && attr.value.type === 'mdxJsxAttributeValueExpression') {
        const expr = String(attr.value.value || '').trim()
        const literal = expressionString(expr)
        if (!literal) continue
        const rel = raw.indexOf(expr)
        const base = rel >= 0 ? start + rel : start
        scanText(literal.value, base + literal.offset, source, file, violations, seen)
      }
    }
  }

  if (node.type === 'text') {
    const start = node.position?.start?.offset
    const end = node.position?.end?.offset
    if (start != null && end != null) scanText(source.slice(start, end), start, source, file, violations, seen)
    else if (typeof node.value === 'string') scanText(node.value, 0, source, file, violations, seen)
    return
  }

  for (const child of node.children || []) walk(child, source, file, violations, seen)
}

function lintMdxAst(source, file, violations, seen, { allowPlainFallback = false } = {}) {
  let tree
  try {
    tree = parser.parse(source)
  } catch (error) {
    if (allowPlainFallback) {
      scanPlain(source, 0, source, file, violations, seen)
      return false
    }
    const line = error?.line || error?.position?.start?.line || 1
    const column = error?.column || error?.position?.start?.column || 1
    addViolation(violations, seen, {
      file,
      line,
      column,
      rule: 'mdx-parse-error',
      match: '',
      index: 0,
      length: 0,
      snippet: String(error?.message || error).split('\n')[0],
      suggestion: 'fix the MDX syntax so visible prose can be linted',
    })
    return false
  }
  walk(tree, source, file, violations, seen)
  return true
}

function splitFrontmatter(source) {
  const match = source.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?=\n|$)/)
  if (!match) return { masked: source, yamlText: null, yamlOffset: 0 }
  const yamlText = match[1]
  const yamlOffset = match[0].indexOf('\n') + 1
  const maskedBlock = match[0].replace(/[^\n]/g, ' ')
  return {
    masked: maskedBlock + source.slice(match[0].length),
    yamlText,
    yamlOffset,
  }
}

function buildOffsetMap(value, raw) {
  const map = new Array(value.length)
  let vi = 0
  let ri = 0
  if (raw.startsWith('"') || raw.startsWith('\'')) ri = 1
  const header = /^(?:>[+-]?|\|[+-]?)[^\n]*\n/.exec(raw)
  if (header) ri = header[0].length
  let guard = 0
  const limit = value.length + raw.length + 8
  while (vi < value.length && ri < raw.length && guard < limit) {
    guard += 1
    if (raw[ri] === value[vi]) {
      map[vi] = ri
      vi += 1
      ri += 1
      continue
    }
    if (value[vi] === ' ' && raw[ri] === '\n') {
      map[vi] = ri
      vi += 1
      ri += 1
      while (ri < raw.length && (raw[ri] === ' ' || raw[ri] === '\t')) ri += 1
      continue
    }
    if (raw[ri] === ' ' || raw[ri] === '\t' || raw[ri] === '\n') {
      ri += 1
      continue
    }
    if (raw[ri] === '\\' && ri + 1 < raw.length) {
      const decoded = raw[ri + 1] === 'n' ? '\n' : raw[ri + 1] === 't' ? '\t' : raw[ri + 1]
      if (decoded === value[vi]) {
        map[vi] = ri + 1
        vi += 1
        ri += 2
        continue
      }
    }
    ri += 1
  }
  return map
}

function nthIndex(haystack, needle, occurrence) {
  let from = 0
  for (let i = 0; i <= occurrence; i += 1) {
    const at = haystack.indexOf(needle, from)
    if (at < 0) return -1
    if (i === occurrence) return at
    from = at + needle.length
  }
  return -1
}

function occurrenceAt(haystack, needle, index) {
  let count = 0
  let from = 0
  while (from <= index) {
    const at = haystack.indexOf(needle, from)
    if (at < 0 || at > index) return count
    if (at === index) return count
    count += 1
    from = at + needle.length
  }
  return count
}

function translateFragmentViolations(fragmentViolations, value, raw, rawFileOffset, source, file, violations, seen) {
  const map = buildOffsetMap(value, raw)
  for (const violation of fragmentViolations) {
    let rawIndex = map[violation.index]
    if (rawIndex == null && violation.match) {
      rawIndex = nthIndex(raw, violation.match, occurrenceAt(value, violation.match, violation.index))
    }
    if (rawIndex == null || rawIndex < 0) continue
    const index = rawFileOffset + rawIndex
    const point = offsetToLineCol(source, index)
    addViolation(violations, seen, {
      ...violation,
      file,
      line: point.line,
      column: point.column,
      index,
      snippet: snippetAt(source, index, violation.length || violation.match.length),
    })
  }
}

function isApiSymbol(value) {
  const trimmed = value.trim()
  if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(trimmed)) return false
  if (/[a-z][A-Z]/.test(trimmed) || /[A-Z][a-z]+[A-Z]/.test(trimmed)) return true
  if (trimmed.includes('.')) return true
  return /^[A-Z][A-Z0-9_]*$/.test(trimmed) && trimmed.length <= 12
}

function lintScalar(value, raw, rawFileOffset, source, file, violations, seen) {
  if (typeof value !== 'string' || !value.trim() || isApiSymbol(value)) return
  const local = []
  const localSeen = new Set()
  lintMdxAst(value, file, local, localSeen, { allowPlainFallback: true })
  translateFragmentViolations(local, value, raw, rawFileOffset, source, file, violations, seen)
}

function scalarRaw(scalar, yamlText) {
  if (!scalar?.range) return { raw: String(scalar?.value ?? ''), offset: 0 }
  return {
    raw: yamlText.slice(scalar.range[0], scalar.range[1]),
    offset: scalar.range[0],
  }
}

function walkYaml(node, key, forceProse, yamlText, baseOffset, source, file, violations, seen, options) {
  if (!node) return
  if (YAML.isAlias(node)) return
  if (YAML.isMap(node)) {
    for (const pair of node.items || []) {
      const childKey = pair?.key && typeof pair.key.value === 'string' ? pair.key.value : null
      if (childKey && options.skipKeys.has(childKey)) continue
      const nextForce = forceProse || (childKey != null && options.forceKeys.has(childKey))
      walkYaml(pair.value, childKey, nextForce, yamlText, baseOffset, source, file, violations, seen, options)
    }
    return
  }
  if (YAML.isSeq(node)) {
    for (const item of node.items || []) {
      walkYaml(item, key, forceProse, yamlText, baseOffset, source, file, violations, seen, options)
    }
    return
  }
  if (!YAML.isScalar(node) || typeof node.value !== 'string') return
  if (!forceProse && !options.proseKeys.has(key)) return
  const { raw, offset } = scalarRaw(node, yamlText)
  lintScalar(node.value, raw, baseOffset + offset, source, file, violations, seen)
}

function lintYamlProse(yamlText, baseOffset, source, file, violations, seen, options) {
  let doc
  try {
    doc = YAML.parseDocument(yamlText)
  } catch (error) {
    addViolation(violations, seen, {
      file,
      line: 1,
      column: 1,
      rule: 'yaml-parse-error',
      match: '',
      index: baseOffset,
      length: 0,
      snippet: String(error?.message || error).split('\n')[0],
      suggestion: 'fix the YAML so visible prose can be linted',
    })
    return
  }
  for (const error of doc.errors || []) {
    addViolation(violations, seen, {
      file,
      line: error.linePos?.[0]?.line || 1,
      column: error.linePos?.[0]?.col || 1,
      rule: 'yaml-parse-error',
      match: '',
      index: baseOffset,
      length: 0,
      snippet: String(error.message || error).split('\n')[0],
      suggestion: 'fix the YAML so visible prose can be linted',
    })
  }
  walkYaml(doc.contents, null, false, yamlText, baseOffset, source, file, violations, seen, options)
}

function sortViolations(violations) {
  return violations.sort((a, b) => (
    a.file.localeCompare(b.file)
    || a.line - b.line
    || a.column - b.column
    || a.rule.localeCompare(b.rule)
    || a.index - b.index
  ))
}

export function checkMarkdown(source, file = 'document.mdx') {
  const normalized = normalize(source)
  const violations = []
  const seen = new Set()
  const { masked, yamlText, yamlOffset } = splitFrontmatter(normalized)
  if (yamlText != null) {
    lintYamlProse(yamlText, yamlOffset, normalized, file, violations, seen, {
      proseKeys: FRONTMATTER_KEYS,
      skipKeys: new Set(),
      forceKeys: new Set(),
    })
  }
  lintMdxAst(masked, file, violations, seen)
  return sortViolations(violations)
}

export function checkVoxengineConfig(source, file = VOXENGINE_CONFIG) {
  const normalized = normalize(source)
  const violations = []
  const seen = new Set()
  lintYamlProse(normalized, 0, normalized, file, violations, seen, {
    proseKeys: CONFIG_PROSE_KEYS,
    skipKeys: CONFIG_SKIP_KEYS,
    forceKeys: CONFIG_FORCE_PROSE_KEYS,
  })
  return sortViolations(violations)
}

function walkFiles(dir, out) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else if (entry.isFile()) out.push(full)
  }
}

export function collectViolations(repoRoot = REPO_ROOT) {
  const violations = []
  const config = YAML.parse(fs.readFileSync(path.join(repoRoot, 'fern/docs.yml'), 'utf8'))
  const files = new Set()
  function visit(nodes) { for (const node of nodes || []) { if (node.path) files.add(node.path); visit(node.contents) } }
  for (const tab of config.navigation || []) if (['overview', 'voice-ai', 'platform', 'sdk', 'help'].includes(tab.tab)) visit(tab.layout)
  for (const file of files) {
    if (!file.endsWith('.mdx')) throw new Error(`Routed author page must be MDX: ${file}`)
    const full = path.resolve(repoRoot, 'fern', file)
    const relPage = path.relative(path.join(repoRoot, 'fern', 'pages'), full)
    if (relPage.startsWith('..') || path.isAbsolute(relPage) || !/^(overview|voice-ai|platform|sdk|help)[\\/]/.test(relPage)) throw new Error(`Out-of-scope author page: ${file}`)
    if (!fs.existsSync(full)) throw new Error(`Routed author page missing: ${file}`)
    violations.push(...checkMarkdown(fs.readFileSync(full, 'utf8'), path.relative(repoRoot, full)))
  }
  return sortViolations(violations)
}

export function formatViolation(violation) {
  const shown = violation.match ? `"${violation.match}" in "${violation.snippet}"` : violation.snippet
  return `${violation.file}:${violation.line}:${violation.column}: ${violation.rule}: ${shown}\n  suggest: ${violation.suggestion}`
}

function isDirectRun() {
  const entry = process.argv[1]
  if (!entry) return false
  const self = fileURLToPath(import.meta.url)
  const resolved = path.resolve(entry)
  if (process.platform === 'win32') return resolved.toLowerCase() === path.resolve(self).toLowerCase()
  return resolved === path.resolve(self)
}

if (isDirectRun()) {
  const violations = collectViolations()
  if (violations.length === 0) {
    console.log('Style guide: 0 violations.')
  } else {
    for (const violation of violations) console.error(formatViolation(violation))
    console.error(`\n${violations.length} style guide violation(s).`)
    process.exitCode = 1
  }
}

export { RULES }
