/**
 * TypeScript highlighter for Web SDK reference signatures.
 *
 * Input may already contain Markdown links, `<br />` line breaks, and
 * `&#160;` indentation. Those regions stay intact. The result is MDX-safe:
 * every `<` and `{` that belongs to the type is emitted as an entity, never
 * as a JSX tag or expression. `$` is emitted as `&#36;`: Fern matches a raw
 * `$...$` pair in the MDX source, including inside spans, and prints the
 * swallowed markup as text. Template text is kept as written. Source
 * backticks stay, escaped like other Markdown punctuation.
 */

const KEYWORDS = new Set([
  'class', 'interface', 'enum', 'type', 'extends', 'implements', 'function',
  'static', 'readonly', 'const', 'typeof', 'keyof', 'new', 'async', 'void',
  'boolean', 'string', 'number', 'null', 'undefined', 'any', 'unknown',
  'never', 'object', 'bigint', 'symbol', 'true', 'false',
  // Real keywords that appear in published Web types (`() => this`).
  'this', 'infer',
]);
const LEADING_KEYWORDS = new Set(['static', 'readonly', 'async', 'function', 'const', 'declare', 'abstract']);
const DECLARATION_INTRODUCERS = new Set(['class', 'interface', 'enum', 'type', 'function', 'const']);
const VALUE_DECLARATIONS = new Set(['function', 'const']);
const SKIPPED = new Set(['ws', 'html', 'entity']);
const CLASS_BY_ROLE = {
  keyword: 'sdk-reference-token-keyword',
  type: 'sdk-reference-token-type',
  member: 'sdk-reference-token-member',
  param: 'sdk-reference-token-param',
  string: 'sdk-reference-token-string',
  number: 'sdk-reference-token-number',
  punctuation: 'sdk-reference-token-punctuation',
};

function escapeTokenText(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('$', '&#36;')
    .replaceAll('{', '&#123;')
    .replaceAll('}', '&#125;')
    .replace(/[\\`*_[\] ]/g, match => (match === ' ' ? match : `\\${match}`));
}

function wrap(role, value) {
  const className = CLASS_BY_ROLE[role];
  if (!className) throw new Error(`Unknown TypeScript token role ${role}`);
  // Fern decodes `&quot;` back to `"` and then curls it, including inside
  // `<code>`. An MDX expression is not a text node, so smartypants never
  // sees the quote, and the rendered HTML keeps an ASCII `"` / `'`.
  if (role === 'string' && /["']/.test(value)) {
    return `<span className="${className}">{${JSON.stringify(value)}}</span>`;
  }
  return `<span className="${className}">${escapeTokenText(value)}</span>`;
}

function readString(source, start) {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === '\\') { index += 2; continue; }
    if (source[index] === quote) return index + 1;
    index++;
  }
  return source.length;
}

function readTemplateEnd(source, start) {
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === '\\') { index += 2; continue; }
    if (source[index] === '`') return index + 1;
    if (source[index] === '$' && source[index + 1] === '{') {
      index = readBalanced(source, index + 2, '}') + 1;
      continue;
    }
    index++;
  }
  return source.length;
}

function readBalanced(source, start, closer) {
  const open = closer === '}' ? '{' : closer === ')' ? '(' : '[';
  let depth = 1;
  let index = start;
  while (index < source.length && depth) {
    const char = source[index];
    if (char === '\\') { index += 2; continue; }
    if (char === '"' || char === '\'') { index = readString(source, index); continue; }
    if (char === '`') { index = readTemplateEnd(source, index); continue; }
    if (char === open) depth++;
    else if (char === closer) depth--;
    if (depth) index++;
  }
  return index;
}

function readMarkdownLink(source, index) {
  if (source[index] !== '[') return null;
  let labelEnd = index + 1;
  while (labelEnd < source.length && source[labelEnd] !== '\n') {
    if (source[labelEnd] === '\\') { labelEnd += 2; continue; }
    // A bare `]` or a `[` that is not itself a link means this `[` opens a
    // tuple or array, not a Markdown link. Keep scanning only across a real
    // nested link so its URL parentheses cannot be mistaken for the closer.
    if (source[labelEnd] === ']') {
      if (source[labelEnd + 1] === '(') break;
      return null;
    }
    if (source[labelEnd] === '[') {
      const nested = readMarkdownLink(source, labelEnd);
      if (!nested) return null;
      labelEnd = nested.end;
      continue;
    }
    labelEnd++;
  }
  if (source[labelEnd] !== ']' || source[labelEnd + 1] !== '(') return null;
  const targetStart = labelEnd + 2;
  let depth = 1;
  let cursor = targetStart;
  while (cursor < source.length && depth) {
    if (source[cursor] === '\\') { cursor += 2; continue; }
    if (source[cursor] === '(') depth++;
    else if (source[cursor] === ')') depth--;
    if (depth) cursor++;
  }
  if (depth) return null;
  const raw = source.slice(targetStart, cursor);
  const title = /^(\S+)(\s+["'][\s\S]*["'])$/.exec(raw);
  return {
    end: cursor + 1,
    label: source.slice(index + 1, labelEnd),
    target: title ? title[1] : raw,
    title: title?.[2] || '',
  };
}

function readTag(source, index) {
  const match = /^<\/?(?:br|span)\b[^>\n]*>/i.exec(source.slice(index));
  return match ? { end: index + match[0].length, value: match[0] } : null;
}

function readEntity(source, index) {
  const match = /^&(?:#\d+|#x[\da-fA-F]+|[a-zA-Z]+);/.exec(source.slice(index));
  return match ? { end: index + match[0].length, value: match[0] } : null;
}

function pushInterpolation(tokens, source, index) {
  tokens.push({ kind: 'punct', value: '${', role: 'punctuation' });
  const expressionStart = index + 2;
  const expressionEnd = readBalanced(source, expressionStart, '}');
  const inner = highlightTypeScript(source.slice(expressionStart, expressionEnd), 'type');
  if (inner) tokens.push({ kind: 'html', value: inner });
  tokens.push({ kind: 'punct', value: '}', role: 'punctuation' });
  return expressionEnd + 1;
}

function pushTemplate(tokens, source, start) {
  tokens.push({ kind: 'string', value: '`' });
  let index = start + 1;
  let buffer = '';
  const flush = () => {
    if (buffer) tokens.push({ kind: 'string', value: buffer });
    buffer = '';
  };
  while (index < source.length) {
    if (source[index] === '\\') {
      buffer += source.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (source[index] === '`') {
      flush();
      tokens.push({ kind: 'string', value: '`' });
      return index + 1;
    }
    if (source[index] === '$' && source[index + 1] === '{') {
      flush();
      index = pushInterpolation(tokens, source, index);
      continue;
    }
    buffer += source[index];
    index++;
  }
  flush();
  return index;
}

function tokenize(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (char === '&') {
      const entity = readEntity(source, index);
      if (entity) { tokens.push({ kind: 'entity', value: entity.value }); index = entity.end; continue; }
    }
    if (char === '<') {
      const tag = readTag(source, index);
      if (tag) { tokens.push({ kind: 'html', value: tag.value }); index = tag.end; continue; }
    }
    if (char === '[') {
      const link = readMarkdownLink(source, index);
      if (link) {
        tokens.push({ kind: 'link', label: link.label, target: link.target, title: link.title });
        index = link.end;
        continue;
      }
    }
    if (char === '`') { index = pushTemplate(tokens, source, index); continue; }
    // VoxDoc prints a template literal type without its source backticks
    // (`${string}/${string}`). Keep that text, and keep real backticks when
    // the source still has them.
    if (char === '$' && source[index + 1] === '{') { index = pushInterpolation(tokens, source, index); continue; }
    if (char === '"' || char === '\'') {
      const end = readString(source, index);
      tokens.push({ kind: 'string', value: source.slice(index, end) });
      index = end;
      continue;
    }
    const space = /^\s+/.exec(source.slice(index));
    if (space) { tokens.push({ kind: 'ws', value: space[0] }); index += space[0].length; continue; }
    if (source.startsWith('...', index)) { tokens.push({ kind: 'punct', value: '...', role: 'punctuation' }); index += 3; continue; }
    if (source.startsWith('=>', index)) { tokens.push({ kind: 'punct', value: '=>', role: 'punctuation' }); index += 2; continue; }
    if (source.startsWith('?.', index)) { tokens.push({ kind: 'punct', value: '?.', role: 'punctuation' }); index += 2; continue; }
    const number = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(source.slice(index));
    if (number) { tokens.push({ kind: 'number', value: number[0] }); index += number[0].length; continue; }
    const ident = /^[A-Za-z_$][\w$]*/.exec(source.slice(index));
    if (ident) {
      const value = ident[0];
      tokens.push({ kind: 'ident', value, role: KEYWORDS.has(value) ? 'keyword' : undefined });
      index += value.length;
      continue;
    }
    tokens.push({ kind: 'punct', value: char, role: 'punctuation' });
    index++;
  }
  return tokens;
}

function significantIndex(tokens, index) {
  let cursor = index;
  while (cursor < tokens.length && SKIPPED.has(tokens[cursor].kind)) cursor++;
  return cursor;
}

function classify(tokens, mode) {
  if (mode === 'signature') {
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (SKIPPED.has(token.kind)) continue;
      if (token.role === 'keyword' && LEADING_KEYWORDS.has(token.value)) continue;
      if (token.kind === 'ident') token.role = 'member';
      break;
    }
  } else if (mode === 'declaration') {
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token.role !== 'keyword' || !DECLARATION_INTRODUCERS.has(token.value)) continue;
      const next = tokens[significantIndex(tokens, index + 1)];
      if (next?.kind === 'ident' && next.role !== 'keyword') {
        next.role = VALUE_DECLARATIONS.has(token.value) ? 'member' : 'type';
      }
    }
  }
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.kind !== 'ident' || token.role) continue;
    const next = tokens[significantIndex(tokens, index + 1)];
    if (next?.kind === 'punct' && next.value === ':') { token.role = 'param'; continue; }
    if (next?.kind === 'punct' && next.value === '?') {
      const after = tokens[significantIndex(tokens, significantIndex(tokens, index + 1) + 1)];
      if (after?.kind === 'punct' && after.value === ':') { token.role = 'param'; continue; }
    }
    token.role = /^[A-Z]/.test(token.value) ? 'type' : 'member';
  }
}

function renderLink(token) {
  const target = token.target.replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('{', '%7B').replaceAll('}', '%7D');
  return `<span className="sdk-reference-token-type">[${escapeTokenText(token.label)}](${target}${token.title})</span>`;
}

function renderWhitespace(value) {
  // A raw space between adjacent spans is dropped when Fern serializes the
  // signature. `&#160;` is not collapsible whitespace in that source, and the
  // published HTML keeps it as a real separator (`interface Call`).
  if (/^ +$/.test(value)) return '&#160;'.repeat(value.length);
  return value;
}

function renderToken(token) {
  if (token.kind === 'ws') return renderWhitespace(token.value);
  if (token.kind === 'html' || token.kind === 'entity') return token.value;
  if (token.kind === 'link') return renderLink(token);
  return wrap(token.role || token.kind, token.value);
}

export function highlightTypeScript(source, mode = 'type') {
  if (source == null || source === '') return '';
  if (mode !== 'type' && mode !== 'signature' && mode !== 'declaration') {
    throw new Error(`Unknown TypeScript highlight mode ${mode}`);
  }
  const tokens = tokenize(String(source));
  classify(tokens, mode);
  return tokens.map(renderToken).join('');
}

/** True when highlighted MDX cannot be read as a JSX tag or expression. */
export function highlightedMdxIsSafe(html) {
  const stripped = String(html)
    .replace(/<span className="sdk-reference-token-(?:keyword|type|member|param|string|number|punctuation)">/g, '')
    .replace(/<\/span>/g, '')
    .replace(/\{(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\}/g, '')
    .replace(/<br\s*\/?>/gi, '')
    .replace(/&#(?:160|123|125);/g, '')
    .replace(/&(?:lt|gt|amp);/g, '');
  // A raw `$` is a KaTeX delimiter in Fern MDX. `&#36;` is the published
  // dollar and is removed before this check.
  return !/[<{]/.test(stripped) && !String(html).replaceAll('&#36;', '').includes('$');
}
