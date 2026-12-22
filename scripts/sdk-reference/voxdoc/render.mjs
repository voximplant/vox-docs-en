/**
 * Android/Web reference renderer.
 *
 * Reuses the iOS signature, field, and enum-case classes in custom.css.
 * Member targets are Fern heading ids (`### Name [#anchor]`), so On this page
 * and the heading copy-link use the existing anchor exactly once.
 */

import { highlightTypeScript } from './ts-highlight.mjs';
import { renderSwiftType, swiftCallableSignature, swiftPropertySignature, swiftTypeDeclaration } from './swift-highlight.mjs';
import { createDartRenderer, dartLegacyAnchor, dartParameterFlags } from '../platforms/flutter/dart-signature.mjs';

const CONTAINERS = new Set(['ref_folder', 'module']);
const MEMBER_KINDS = new Set(['prop', 'method', 'constructor', 'constants', 'const']);
const CALLABLES = new Set(['constructor', 'method', 'function']);
const PAGE_GROUPS = [
  ['Groups', ['ref_folder', 'module']],
  ['Events', ['events']],
  ['Classes', ['class']],
  ['Interfaces', ['interface']],
  ['Protocols', ['protocol']],
  ['Enumerations', ['enum']],
  ['Types', ['typedef']],
  ['Objects', ['object']],
  ['Functions', ['function', 'method']],
  ['Errors', ['error_class']],
  ['Properties', ['prop']],
  ['Values', ['constants', 'const']],
  ['Constructors', ['constructor']],
  ['Release notes', ['changelog']],
];
const TYPE_KEYWORDS = {
  kotlin: { class: 'class', interface: 'interface', enum: 'enum class', object: 'object' },
  typescript: { class: 'class', interface: 'interface', enum: 'enum', error_class: 'class', events: 'const' },
  java: { class: 'class', interface: 'interface', enum: 'enum' },
};
const JAVA_KEYWORDS = new Set(['void', 'boolean', 'int', 'long', 'double', 'float', 'byte', 'short', 'char']);
const NBSP = '&#160;';

export const segment = value => String(value).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'value';
const last = value => String(value ?? '').split('.').at(-1);
const quote = value => JSON.stringify(String(value));
const label = value => String(value ?? '').replaceAll('`', '\\`').replace(/\r?\n/g, ' ');

export const parameterAnchor = (owner, names) => `${owner.anchor || segment(last(owner.raw?.fqdn || owner.fqdn))}-parameter-${names.map(segment).join('-')}`;

/** Read source Markdown links, including URLs with balanced parentheses. */
export function* markdownLinks(text) {
  const pattern = /!?\[[^\]\n]*\]\(/g;
  for (let match; (match = pattern.exec(text));) {
    const start = pattern.lastIndex;
    let depth = 1;
    let end = start;
    while (end < text.length && depth) {
      if (text[end] === '\\') { end += 2; continue; }
      if (text[end] === '(') depth++;
      if (text[end] === ')') depth--;
      if (depth) end++;
    }
    if (depth) continue;
    const raw = text.slice(start, end);
    const title = /^(\S+)(\s+["'][\s\S]*["'])$/.exec(raw);
    yield {
      index: match.index,
      label: match[0].slice(match[0].indexOf('[') + 1, -2),
      start,
      end,
      target: title ? title[1] : raw,
      title: title?.[2] || '',
    };
    pattern.lastIndex = end + 1;
  }
}

function mapSignature(text, formatText, formatLink) {
  let result = '';
  let cursor = 0;
  for (const link of markdownLinks(text)) {
    result += formatText(text.slice(cursor, link.index)) + formatLink(link);
    cursor = link.end + 1;
  }
  return result + formatText(text.slice(cursor));
}

function plainType(value) {
  return mapSignature(String(value ?? ''), text => text, link => link.label);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('{', '&#123;')
    .replaceAll('}', '&#125;');
}

function escapeMd(value) {
  return escapeHtml(value).replace(/[\\`*_[\]]/g, '\\$&');
}

function keyword(word) {
  return `<span className="sdk-reference-token-keyword">${word}</span>`;
}

function attribute(text) {
  return `<span className="sdk-reference-token-attribute">${escapeMd(text)}</span>`;
}

function typeHtml(value) {
  return mapSignature(String(value ?? ''), escapeMd, link => `[${escapeMd(link.label)}](${link.target})`);
}

function token(className, text) {
  return `<span className="${className}">${text}</span>`;
}

/** Java declarations keep `Type name` order. `?` and a missing optional flag are not requiredness. */
function javaTypeToken(text) {
  const plain = plainType(text).trim();
  if (!plain) return { plain: '', html: '' };
  if (JAVA_KEYWORDS.has(plain)) return { plain, html: keyword(plain) };
  const html = typeHtml(text);
  if (html.includes('](')) return { plain, html };
  return { plain, html: token('sdk-reference-token-type', html) };
}

function javaParameterPiece(type, name) {
  const typed = javaTypeToken(type);
  const plain = typed.plain ? `${typed.plain} ${name}` : name;
  const html = typed.html
    ? `${typed.html}${NBSP}${token('sdk-reference-token-param', escapeMd(name))}`
    : token('sdk-reference-token-param', escapeMd(name));
  return { plain, html };
}

function javaCallableSignature(node) {
  const pieces = (node.params || []).map(parameter => javaParameterPiece((parameter.types || []).filter(Boolean).join(' | '), parameter.title));
  const list = joinParameters(pieces.map(piece => ({ plain: piece.plain, html: piece.html, source: piece.plain })));
  const head = [];
  const headHtml = [];
  if (node.attributes?.static) {
    head.push('static');
    headHtml.push(keyword('static'));
  }
  if (node.kind !== 'constructor') {
    const typed = javaTypeToken((node.returns || []).filter(Boolean).join(' | '));
    if (typed.plain) {
      head.push(typed.plain);
      headHtml.push(typed.html);
    }
  }
  const name = node.title;
  const plain = `${head.join(' ')}${head.length ? ' ' : ''}${name}(${list.plain})`.trim();
  const html = `${headHtml.join(NBSP)}${headHtml.length ? NBSP : ''}${token('sdk-reference-token-member', escapeMd(name))}${token('sdk-reference-token-punctuation', '(')}${list.html}${token('sdk-reference-token-punctuation', ')')}`;
  return {
    plain,
    html,
    parameters: (node.params || []).map(parameter => ({ parameter, extracted: null })),
  };
}

function javaPropertySignature(node) {
  if (node.kind === 'const') return { plain: node.title, html: escapeMd(node.title), extracted: null, optionalInSignature: false };
  const head = [];
  const headHtml = [];
  if (node.attributes?.static) {
    head.push('static');
    headHtml.push(keyword('static'));
  }
  const typed = javaTypeToken((node.types?.length ? node.types : node.returns || []).filter(Boolean).join(' | '));
  if (typed.plain) {
    head.push(typed.plain);
    headHtml.push(typed.html);
  }
  const plain = `${head.join(' ')}${head.length ? ' ' : ''}${node.title}`.trim();
  const html = `${headHtml.join(NBSP)}${headHtml.length ? NBSP : ''}${token('sdk-reference-token-member', escapeMd(node.title))}`;
  return { plain, html, extracted: null, optionalInSignature: false };
}

const ONE_TIME_KEY_FORMULA = 'MD5(oneTimeKey+"|"+MD5(user+":voximplant.com:"+password))';
const USERNAME_EXAMPLE = 'username@appname.accname.voximplant.com';

/** Wrap two verified prose literals. Formula quotes are syntax, so they stay
 *  inside the code span. The username quotes only mark an example, so they
 *  stay outside the delimiters. Call this on text that is not already code.
 */
function normalizeCopyableLiterals(text) {
  return text
    .replaceAll(ONE_TIME_KEY_FORMULA, '`' + ONE_TIME_KEY_FORMULA + '`')
    .replaceAll('"' + USERNAME_EXAMPLE + '"', '"' + '`' + USERNAME_EXAMPLE + '`' + '"');
}

/** Escape source prose, preserving fenced/inline examples and Markdown crosslinks. */
export function safeMdx(raw = '') {
  const source = String(raw ?? '')
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<\/?br\s*\/?\s*>/gi, '\n')
    .replace(/<\/?(?:p|div)\s*>/gi, '\n\n')
    .replace(/<\/?(?:b|strong)>/gi, '**')
    .replace(/<code>([^`]*?)<\/code>/gi, '`$1`');
  let result = '';
  let cursor = 0;
  const protectedParts = /(^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\2[ \t]*$)|(`+[^`\n]*`+)/gm;
  const escape = text => normalizeCopyableLiterals(text)
    .replace(/(?<![ \t])[ \t](?=\r?\n)/g, '')
    .replaceAll('<', '&lt;').replaceAll('{', '\\{').replaceAll('}', '\\}');
  for (const match of source.matchAll(protectedParts)) {
    result += escape(source.slice(cursor, match.index)) + match[0];
    cursor = match.index + match[0].length;
  }
  return (result + escape(source.slice(cursor))).trim();
}

function readSentence(text, start) {
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (char === '[' || char === '(') depth++;
    else if ((char === ']' || char === ')') && depth) depth--;
    else if (char === '.' && depth === 0 && (index + 1 === text.length || /\s/.test(text[index + 1]))) {
      return { expression: text.slice(start, index).trim(), end: index + 1 };
    }
  }
  return null;
}

function parseDefaultToken(value, type) {
  const token = value.trim();
  if (!token || /\bif\b/i.test(token) || /\botherwise\b/i.test(token)) return null;
  if (/^(?:true|false|null)$/.test(token)) return { plain: token, html: keyword(token) };
  if (/^-?\d+(?:\.\d+)?$/.test(token)) {
    const literal = /^Float\??$/.test(type) ? `${token}f`
      : /^Double\??$/.test(type) && !token.includes('.') ? `${token}.0` : token;
    return { plain: literal, html: literal };
  }
  if (token === 'an empty string') return { plain: '""', html: '""' };
  const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
  if (link && /^[A-Za-z_][\w.]*$/.test(link[1])) return { plain: link[1], html: `[${escapeMd(link[1])}](${link[2]})` };
  // Only a String type can turn a documented file name into a string literal.
  if (/^String\??$/.test(type) && /^[\w-]+\.[\w.-]+$/.test(token)) {
    const quoted = JSON.stringify(token);
    return { plain: quoted, html: escapeMd(quoted) };
  }
  if (/^[A-Z]\w*(?:\.[A-Za-z_]\w*)*$/.test(token)) return { plain: token, html: escapeMd(token) };
  return null;
}

function parseDefaultExpression(value, type) {
  const direct = parseDefaultToken(value, type);
  if (direct) return direct;
  // Keep a size note such as `(640x480)` out of the signature. A conditional
  // note such as `(if supported)` makes the sentence not a default.
  const match = /^(.*\S)\s+\(([^()\n]*)\)$/.exec(value.trim());
  if (!match || !/^[\d.x×\s-]+$/.test(match[2])) return null;
  const parsed = parseDefaultToken(match[1], type);
  return parsed && { ...parsed, preserveProse: true };
}

function cleanProse(description, start, end) {
  const before = description.slice(0, start);
  const after = description.slice(end);
  const left = before.trimEnd();
  const right = after.trimStart();
  const whitespace = before.slice(left.length) + after.slice(0, after.length - right.length);
  const spacer = /\n[ \t]*\n/.test(whitespace) ? '\n\n' : ' ';
  const removed = [left, right].filter(Boolean).join(spacer).trim();
  return removed || description;
}

/**
 * Move only an unambiguous documented initializer into a signature.
 * `false`, `0`, and `""` are real defaults. Conditional prose and
 * "an empty list" stay in the description: Kotlin has more than one
 * empty-list expression, and nullable is not a default.
 * When the sentence is the whole description, `prose` stays intact.
 */
export function extractDocumentedDefault(description, type = '', { propertyValue = false } = {}) {
  if (!description) return null;
  const candidates = [];
  const consider = (start, expressionStart, parsed) => {
    if (!parsed) return;
    candidates.push({ start, expressionStart, ...parsed });
  };
  for (const prefix of ['The default value is ', 'Default ', ...(propertyValue ? ['The value is '] : [])]) {
    let from = 0;
    while (from < description.length) {
      const start = description.indexOf(prefix, from);
      if (start < 0) break;
      const sentence = readSentence(description, start + prefix.length);
      from = start + prefix.length;
      if (!sentence) continue;
      if (prefix !== 'The default value is ' && !/^-?\d+(?:\.\d+)?$/.test(sentence.expression)) continue;
      const parsed = parseDefaultExpression(sentence.expression, type);
      if (!parsed) continue;
      consider(start, start + prefix.length, { ...parsed, end: sentence.end });
      break;
    }
  }
  const byDefault = /(?:\[([^\]]+)\]\(([^)\s]+)\)|([A-Za-z_][\w.]*)) by default\./g;
  for (const match of description.matchAll(byDefault)) {
    if (match.index && !/[.!?]\s+$|\n\s*$/.test(description.slice(0, match.index))) continue;
    const parsed = match[1]
      ? parseDefaultToken(`[${match[1]}](${match[2]})`, type)
      : parseDefaultToken(match[3], type);
    consider(match.index, match.index, parsed && { ...parsed, end: match.index + match[0].length });
  }
  candidates.sort((left, right) => left.start - right.start);
  const found = candidates[0];
  if (!found) return null;
  const prose = found.preserveProse ? description : cleanProse(description, found.start, found.end);
  return { plain: found.plain, html: found.html, prose };
}

function formatAnnotation(value) {
  const text = String(value ?? '').trim();
  const match = /^([A-Za-z_][\w.]*)(?:\((.*)\))?$/.exec(text);
  if (!match) return `@${text}`;
  if (match[1] === 'Throws' && /^[A-Z][\w.]*(?:,\s*[A-Z][\w.]*)*$/.test(match[2] || '')) {
    return `@Throws(${match[2].split(',').map(type => `${type.trim()}::class`).join(', ')})`;
  }
  if (match[2] == null && ['RequiresApi', 'Suppress'].includes(match[1])) return `@${match[1]}(…)`;
  return match[2] == null ? `@${match[1]}` : `@${match[1]}(${match[2]})`;
}

function joinParameters(parts) {
  const plain = parts.map(part => part.plain).join(', ');
  const sources = parts.map(part => part.source ?? part.plain);
  if (parts.length < 2 || plain.length <= 80) {
    return { plain, html: parts.map(part => part.html).join(', '), source: sources.join(', ') };
  }
  return {
    plain: `\n    ${parts.map(part => part.plain).join(',\n    ')}\n`,
    html: `<br />&#160;&#160;&#160;&#160;${parts.map(part => part.html).join(',<br />&#160;&#160;&#160;&#160;')}<br />`,
    source: `<br />&#160;&#160;&#160;&#160;${sources.join(',<br />&#160;&#160;&#160;&#160;')}<br />`,
  };
}

function parameterPieces(parameter, language) {
  const optional = language === 'typescript' && parameter.optional === true ? '?' : '';
  const type = (parameter.types || []).join(' | ') || (language === 'kotlin' ? 'Any' : 'unknown');
  const extracted = language === 'kotlin' ? extractDocumentedDefault(parameter.description, plainType(type)) : null;
  const defPlain = extracted ? ` = ${extracted.plain}` : '';
  const defHtml = extracted ? ` = ${extracted.html}` : '';
  return {
    parameter,
    extracted,
    plain: `${parameter.title}${optional}: ${plainType(type)}${defPlain}`,
    html: `${escapeMd(parameter.title)}${optional}: ${typeHtml(type)}${defHtml}`,
    source: `${parameter.title}${optional}: ${type}${defPlain}`,
  };
}

function dartRenderer() {
  return createDartRenderer({ plainType, typeHtml, escapeMd, keyword });
}

function callableSignature(node, language) {
  if (language === 'java') return javaCallableSignature(node);
  if (language === 'swift') return swiftCallableSignature(node);
  if (language === 'dart') return dartRenderer().callableSignature(node);
  const returns = (node.returns || []).join(' | ');
  const type = (node.types || []).join(' | ');
  const structured = `(${(node.params || []).map(parameter => {
    const parameterType = parameter.types?.join(' | ') || (language === 'kotlin' ? 'Any' : 'unknown');
    return `${parameter.title}: ${parameterType}`;
  }).join(', ')}) => ${returns}`;
  if (node.types?.length && (node.types.length !== 1 || type !== structured)) {
    const lines = node.types.map(value => `${node.title}: ${plainType(value)}`);
    return {
      plain: lines.join('\n'),
      html: language === 'typescript'
        ? node.types.map(value => highlightTypeScript(`${node.title}: ${value}`, 'signature')).join('<br />')
        : node.types.map(value => `${escapeMd(node.title)}: ${typeHtml(value)}`).join('<br />'),
      parameters: (node.params || []).map(parameter => ({ parameter, extracted: null })),
    };
  }
  const parameters = (node.params || []).map(parameter => parameterPieces(parameter, language));
  const list = joinParameters(parameters);
  const returnPlain = returns ? `: ${plainType(returns)}` : '';
  const returnHtml = returns ? `: ${typeHtml(returns)}` : '';
  const annotations = language === 'kotlin' ? (node.annotations || []).map(formatAnnotation) : [];
  let plainHead = '';
  let htmlHead = '';
  // Kotlin only. The artifact title is the owner class (`CallSettings`, `Image`).
  // Java already prints `node.title`. Do not invent a `constructor` keyword.
  if (language === 'kotlin' && node.kind === 'constructor') {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(node.title || ''))) {
      throw new Error(`Kotlin constructor title is not a source class name at ${node.fqdn || 'unknown'}`);
    }
  } else if (language === 'kotlin') {
    plainHead = 'fun';
    htmlHead = keyword('fun');
  } else if (node.kind === 'function') {
    plainHead = 'function';
    htmlHead = keyword('function');
  }
  if (language === 'typescript' && node.attributes?.static) {
    plainHead = plainHead ? `static ${plainHead}` : 'static';
    htmlHead = htmlHead ? `${keyword('static')} ${htmlHead}` : keyword('static');
  }
  const name = node.title;
  const optional = language === 'typescript' && node.optional === true ? '?' : '';
  const invocation = `${name}${optional}(${list.plain})${returnPlain}`;
  const plainBody = name && plainHead ? `${plainHead} ${invocation}` : `${plainHead}${invocation}`;
  const invocationHtml = `${name ? escapeMd(name) : ''}${optional}(${list.html})${returnHtml}`;
  const htmlBody = htmlHead && name ? `${htmlHead} ${invocationHtml}` : `${htmlHead}${invocationHtml}`;
  const invocationSource = `${name}${optional}(${list.source})${returns ? `: ${returns}` : ''}`;
  const sourceBody = name && plainHead ? `${plainHead} ${invocationSource}` : `${plainHead}${invocationSource}`;
  return {
    plain: [...annotations, plainBody].join('\n'),
    html: language === 'typescript'
      ? highlightTypeScript(sourceBody, 'signature')
      : [...annotations.map(annotation => attribute(annotation)), htmlBody].join('<br />'),
    parameters,
  };
}

function propertySignature(node, language) {
  if (language === 'java') return javaPropertySignature(node);
  if (language === 'swift') return swiftPropertySignature(node);
  if (language === 'dart') return dartRenderer().propertySignature(node);
  const type = (node.types?.length ? node.types : node.returns || []).join(' | ');
  const typePlain = type ? plainType(type) : '';
  const companion = String(node.fqdn || '').includes('.companion_');
  const extracted = language === 'kotlin' && node.kind === 'prop'
    ? extractDocumentedDefault(node.description, typePlain, { propertyValue: companion && node.attributes?.readonly === true })
    : null;
  const defPlain = extracted ? ` = ${extracted.plain}` : '';
  const defHtml = extracted ? ` = ${extracted.html}` : '';
  if (language === 'kotlin' && node.kind === 'prop' && typeof node.attributes?.readonly === 'boolean') {
    const word = node.attributes.readonly ? 'val' : 'var';
    const plain = `${word} ${node.title}${typePlain ? `: ${typePlain}` : ''}${defPlain}`;
    const html = `${keyword(word)} ${escapeMd(node.title)}${type ? `: ${typeHtml(type)}` : ''}${defHtml}`;
    return { plain, html, extracted, readonlyInSignature: true };
  }
  if (language === 'typescript' && (node.kind === 'prop' || node.kind === 'method')) {
    const readonly = node.attributes?.readonly === true;
    const optional = node.optional === true ? '?' : '';
    const plain = `${readonly ? 'readonly ' : ''}${node.title}${optional}${typePlain ? `: ${typePlain}` : ''}${defPlain}`;
    const source = `${readonly ? 'readonly ' : ''}${node.title}${optional}${type ? `: ${type}` : ''}${defPlain}`;
    return {
      plain,
      html: highlightTypeScript(source, 'signature'),
      extracted,
      readonlyInSignature: readonly,
      optionalInSignature: node.optional === true,
    };
  }
  if (language === 'typescript' && node.kind === 'const') {
    const plain = `const ${node.title}${typePlain ? `: ${typePlain}` : ''}${defPlain}`;
    const source = `const ${node.title}${type ? `: ${type}` : ''}${defPlain}`;
    return {
      plain,
      html: highlightTypeScript(source, 'declaration'),
      extracted,
      optionalInSignature: false,
    };
  }
  const optional = language === 'typescript' && node.optional === true ? '?' : '';
  const literal = typePlain.startsWith('"') || typePlain.startsWith("'");
  const separator = typePlain ? (literal ? ' = ' : ': ') : '';
  const plain = `${node.title}${optional}${separator}${typePlain}${defPlain}`;
  const html = language === 'typescript'
    ? highlightTypeScript(`${node.title}${optional}${type ? `${separator}${type}` : ''}${defPlain}`, 'signature')
    : `${escapeMd(node.title)}${optional}${separator ? `${separator}${typeHtml(type)}` : ''}${defHtml}`;
  return {
    plain,
    html,
    extracted,
    optionalInSignature: optional === '?',
  };
}

function typeDeclaration(node, language, declarationKeywords) {
  if (language === 'swift') return swiftTypeDeclaration(node);
  if (language === 'dart') {
    const hooked = dartRenderer().typeDeclaration(node);
    if (hooked) return hooked;
  }
  if (language === 'typescript' && node.kind === 'error_class') {
    const source = `class ${node.title} extends Error`;
    return { plain: source, html: highlightTypeScript(source, 'declaration') };
  }
  if (node.kind === 'typedef') {
    const type = (node.types || []).join(' | ');
    const plain = `type ${node.title}${type ? ` = ${plainType(type)}` : ''}`;
    const source = `type ${node.title}${type ? ` = ${type}` : ''}`;
    const html = language === 'typescript'
      ? highlightTypeScript(source, 'declaration')
      : `${keyword('type')} ${escapeMd(node.title)}${type ? ` = ${typeHtml(type)}` : ''}`;
    return { plain, html };
  }
  const custom = declarationKeywords?.[node.kind];
  const words = custom || TYPE_KEYWORDS[language]?.[node.kind];
  if (!words) return null;
  const source = `${words} ${node.title}`;
  return {
    plain: source,
    html: !custom && language === 'typescript'
      ? highlightTypeScript(source, 'declaration')
      : `${words.split(' ').map(keyword).join(' ')} ${escapeMd(node.title)}`,
  };
}

export function plainDeclaration(node, language, declarationKeywords) {
  if (CALLABLES.has(node.kind)) return callableSignature(node, language).plain;
  const typed = typeDeclaration(node, language, declarationKeywords);
  if (typed && !MEMBER_KINDS.has(node.kind)) return typed.plain;
  return propertySignature(node, language).plain;
}

function renderSignatureBlock(html, { compact = false } = {}) {
  if (!html) return '';
  const compactClass = compact ? ' sdk-reference-signature-compact' : '';
  return `<div className="sdk-reference-signature sdk-reference-typed${compactClass}">\n\n${html}\n\n</div>\n\n`;
}

function requirementLabel(parameter, language, isDirect) {
  if (language === 'dart') return dartParameterFlags(parameter).optional ? 'Optional' : '';
  // Web parameters are optional only when the artifact says so. `Required`
  // is an Android label; TypeScript rows never print it.
  if (language === 'typescript') return parameter.optional === true ? 'Optional' : '';
  if (parameter.optional === true) return 'Optional';
  if (parameter.optional === false) return 'Required';
  // The Android exporter only writes `optional` for Kotlin parameters with
  // defaults. Do not copy this convention to nested shapes or to Web.
  if (language === 'kotlin' && isDirect && parameter.types?.length) return 'Required';
  return '';
}

function attributeObject(node) {
  const attributes = node?.attributes;
  return attributes && typeof attributes === 'object' && !Array.isArray(attributes) ? attributes : {};
}

function platformTags(node) {
  const platform = attributeObject(node).platform;
  if (!platform || typeof platform !== 'object' || Array.isArray(platform)) return [];
  const tags = [];
  if (Object.prototype.hasOwnProperty.call(platform, 'ios')) tags.push(renderTag('iOS', 'platform'));
  if (Object.prototype.hasOwnProperty.call(platform, 'android')) tags.push(renderTag('Android', 'platform'));
  return tags;
}

function renderTag(text, tone) {
  return `<span className="sdk-reference-tag sdk-reference-tag-${tone}">${escapeHtml(text)}</span>`;
}

function renderTagGroup(tags) {
  return tags.length ? `<span className="sdk-reference-tags">${tags.join(' ')}</span>` : '';
}

function deprecationReason(value) {
  if (value == null || value === false || value === true) return '';
  return String(value).trim();
}

function legacyMemberAnchor(node, anchor, language) {
  if (language !== 'dart') return '';
  return dartLegacyAnchor(node, anchor);
}

function displayedSignaturePlain(node, language) {
  if (!node) return '';
  if (CALLABLES.has(node.kind)) return callableSignature(node, language).plain || '';
  if (node.kind === 'prop' || node.kind === 'const' || node.kind === 'constants') return propertySignature(node, language).plain || '';
  return '';
}

/** Dart and Swift only. The word `static` in the displayed signature is the modifier; Objective-C `+` is not. */
function staticKeywordVisible(node, language) {
  if ((language !== 'dart' && language !== 'swift') || !node?.attributes?.static) return false;
  return /\bstatic\b/.test(displayedSignaturePlain(node, language));
}

function wantsStaticBadge(node, language) {
  return (language === 'dart' || language === 'swift') && Boolean(node?.attributes?.static) && !staticKeywordVisible(node, language);
}

function memberTags(node, language) {
  const tags = [];
  if (language === 'swift' && node) {
    const attributes = attributeObject(node);
    if (attributes.optional === true) tags.push(renderTag('Optional', 'optional'));
    if (attributes.deprecated) tags.push(renderTag('Deprecated', 'deprecated'));
  } else if (node && (language === 'typescript' || language === 'java')) {
    const attributes = attributeObject(node);
    if (attributes.deprecated === true) tags.push(renderTag('Deprecated', 'deprecated'));
    if (attributes.since) tags.push(renderTag(`Since ${attributes.since}`, 'since'));
    if (language === 'typescript' && node.optional === true) tags.push(renderTag('Optional', 'optional'));
    tags.push(...platformTags(node));
  }
  if (wantsStaticBadge(node, language)) tags.push(renderTag('Static', 'static'));
  return renderTagGroup(tags);
}

function renderPageTags(node, language) {
  if (language === 'swift') {
    const attributes = attributeObject(node);
    const tags = [];
    if (attributes.deprecated) tags.push(renderTag('Deprecated', 'deprecated'));
    if (tags.length && wantsStaticBadge(node, language)) tags.push(renderTag('Static', 'static'));
    let html = '';
    if (tags.length) html += `<div className="sdk-reference-tags sdk-reference-page-tags">${tags.join(' ')}</div>\n\n`;
    const reason = deprecationReason(attributes.deprecated);
    if (reason) html += `<div className="sdk-reference-callout">\n\n<Warning>\n\n${safeMdx(reason)}\n\n</Warning>\n\n</div>\n\n`;
    return html;
  }
  if (language !== 'typescript' && language !== 'java') return '';
  const attributes = attributeObject(node);
  const tags = [];
  if (attributes.deprecated) tags.push(renderTag('Deprecated', 'deprecated'));
  if (attributes.since) tags.push(renderTag(`Since ${attributes.since}`, 'since'));
  const platforms = platformTags(node);
  let html = '';
  if (tags.length || platforms.length) {
    const body = tags.join('') + (tags.length && platforms.length ? ' ' : '') + platforms.join(' ');
    html += `<div className="sdk-reference-tags sdk-reference-page-tags">${body}</div>\n\n`;
  }
  const reason = deprecationReason(attributes.deprecated);
  if (reason) html += `<div className="sdk-reference-callout">\n\n<Warning>\n\n${safeMdx(reason)}\n\n</Warning>\n\n</div>\n\n`;
  return html;
}

function renderParameter(parameter, owner, language, parents, extracted) {
  const names = [...parents, parameter.title];
  const type = (parameter.types?.length ? parameter.types : parameter.returns || []).join(' | ');
  const requirement = requirementLabel(parameter, language, parents.length === 0);
  const prose = extracted ? extracted.prose : (parameter.description || '');
  const nested = (parameter.params || [])
    .map(child => renderParameter(child, owner, language, names, null))
    .join('');
  const id = quote(parameterAnchor(owner, names));
  if (language === 'java') {
    const tags = [];
    if (parameter.attributes?.since) tags.push(renderTag(`Since ${parameter.attributes.since}`, 'since'));
    const typed = javaTypeToken(type);
    const typeSpan = typed.html ? ` <span className="sdk-reference-field-type">${typed.html}</span>` : '';
    let body = `<div className="sdk-reference-field-header">\n\n<div className="sdk-reference-field-main">\n\n**${escapeMd(parameter.title)}**${typeSpan}\n\n</div>\n\n`;
    if (tags.length) body += `${renderTagGroup(tags)}\n\n`;
    body += '</div>\n\n';
    if (prose.trim()) body += `<div className="sdk-reference-field-description">\n\n${safeMdx(prose)}\n\n</div>\n\n`;
    return `<div className="sdk-reference-field sdk-reference-field-row" id=${id}>\n\n${body}</div>\n\n${nested}`;
  }
  if (language === 'swift' || language === 'dart') {
    const tags = [];
    const attributes = parameter.attributes && !Array.isArray(parameter.attributes) ? parameter.attributes : {};
    if (attributes.since) tags.push(renderTag(`Since ${attributes.since}`, 'since'));
    if (language === 'dart' && requirement === 'Optional') tags.push(renderTag('Optional', 'optional'));
    const renderedType = language === 'swift' ? renderSwiftType(type) : typeHtml(type);
    const typeSpan = type ? ` <span className="sdk-reference-field-type">${renderedType}</span>` : '';
    let body = `<div className="sdk-reference-field-header">\n\n<div className="sdk-reference-field-main">\n\n**${escapeMd(parameter.title)}**${typeSpan}\n\n</div>\n\n`;
    if (tags.length) body += `${renderTagGroup(tags)}\n\n`;
    body += '</div>\n\n';
    if (prose.trim()) body += `<div className="sdk-reference-field-description">\n\n${safeMdx(prose)}\n\n</div>\n\n`;
    return `<div className="sdk-reference-field sdk-reference-field-row" id=${id}>\n\n${body}</div>\n\n${nested}`;
  }
  if (language === 'typescript') {
    const tags = [];
    if (parameter.attributes?.since) tags.push(renderTag(`Since ${parameter.attributes.since}`, 'since'));
    if (requirement === 'Optional') tags.push(renderTag('Optional', 'optional'));
    const typeSpan = type ? ` <span className="sdk-reference-field-type">${highlightTypeScript(type, 'type')}</span>` : '';
    let body = `<div className="sdk-reference-field-header">\n\n<div className="sdk-reference-field-main">\n\n**${escapeMd(parameter.title)}**${typeSpan}\n\n</div>\n\n`;
    if (tags.length) body += `${renderTagGroup(tags)}\n\n`;
    body += '</div>\n\n';
    if (prose.trim()) body += `<div className="sdk-reference-field-description">\n\n${safeMdx(prose)}\n\n</div>\n\n`;
    return `<div className="sdk-reference-field sdk-reference-field-row" id=${id}>\n\n${body}</div>\n\n${nested}`;
  }
  // Kotlin only. Required/Optional already come from requirementLabel.
  // The shared tag classes are the pills; this does not print Required for TypeScript.
  if (language === 'kotlin') {
    const tags = [];
    if (requirement === 'Required' || requirement === 'Optional') tags.push(renderTag(requirement, requirement.toLowerCase()));
    const typeSpan = type ? ` <span className="sdk-reference-field-type">${typeHtml(type)}</span>` : '';
    let body = `<div className="sdk-reference-field-header">\n\n<div className="sdk-reference-field-main">\n\n**${escapeMd(parameter.title)}**${typeSpan}\n\n</div>\n\n`;
    if (tags.length) body += `${renderTagGroup(tags)}\n\n`;
    body += '</div>\n\n';
    if (prose.trim()) body += `<div className="sdk-reference-field-description">\n\n${safeMdx(prose)}\n\n</div>\n\n`;
    if (parameter.attributes?.since) body += `**Since:** ${safeMdx(parameter.attributes.since)}\n\n`;
    return `<div className="sdk-reference-field sdk-reference-field-row" id=${id}>\n\n${body}</div>\n\n${nested}`;
  }
  let body = `**${escapeMd(parameter.title)}**`;
  if (type) body += ` <span className="sdk-reference-field-type">${typeHtml(type)}</span>`;
  if (requirement) body += ` ${requirement}`;
  body += '\n\n';
  if (prose.trim()) body += `${safeMdx(prose)}\n\n`;
  if (parameter.attributes?.since) body += `**Since:** ${safeMdx(parameter.attributes.since)}\n\n`;
  return `<div className="sdk-reference-field sdk-reference-field-row" id=${id}>\n\n${body}</div>\n\n${nested}`;
}

function renderParameters(parameters, owner, language) {
  if (!parameters.length) return '';
  return `**Parameters**\n\n${parameters.map(spec => renderParameter(spec.parameter, owner, language, [], spec.extracted)).join('')}`;
}

function renderMeta(node, language, flags = {}) {
  const parts = [];
  const attributes = node.attributes || {};
  if (language === 'swift' && attributes.deprecated && !flags.pageTags) {
    const reason = deprecationReason(attributes.deprecated);
    if (reason) parts.push(`<Warning>\n\n${safeMdx(reason)}\n\n</Warning>\n\n`);
  } else {
    const deprecated = deprecationReason(attributes.deprecated);
    if (deprecated && !flags.deprecatedInBadge) parts.push(`**Deprecated:** ${safeMdx(deprecated)}`);
  }
  if (node.optional && !flags.optionalInSignature) parts.push('**Optional.**');
  if (attributes.readonly && !flags.readonlyInSignature) parts.push('**Read-only.**');
  if (attributes.static && !flags.staticInSignature && !flags.staticInBadge && !staticKeywordVisible(node, language)) {
    parts.push('**Static.**');
  }
  if (attributes.since && !flags.sinceInBadge) parts.push(`**Since:** ${safeMdx(attributes.since)}`);
  if (node.annotations?.length && !flags.annotationsInSignature) {
    parts.push(`**Annotations:** ${node.annotations.map(item => `\`${label(item)}\``).join(', ')}`);
  }
  if (flags.showReturns && node.returns?.length) parts.push(`**Returns:** ${node.returns.map(value => safeMdx(value)).join(' | ')}`);
  if (attributes.throws?.length) parts.push(`**Throws**\n\n${attributes.throws.map(value => safeMdx(value)).join('\n\n')}`);
  if (attributes.see) parts.push(`**See also**\n\n${safeMdx(attributes.see)}`);
  return parts.length ? `${parts.join('\n\n')}\n\n` : '';
}

function withoutRenderedDefaults(description, specs) {
  let text = description || '';
  for (const spec of specs) {
    if (!spec?.extracted) continue;
    const type = plainType((spec.parameter.types || []).join(' | '));
    const found = extractDocumentedDefault(text, type);
    if (found && found.plain === spec.extracted.plain && found.prose !== text) text = found.prose;
  }
  return text;
}

function typescriptMetaFlags(node, language, extra = {}) {
  return {
    ...extra,
    sinceInBadge: (language === 'typescript' || language === 'java') && Boolean(node.attributes?.since),
    deprecatedInBadge: Boolean(extra.pageTags) && (language === 'typescript' || language === 'java') && Boolean(node.attributes?.deprecated),
  };
}

function renderCallable(node, language, owner, { summaryFirst = false, pageTags = '', staticInBadge = false } = {}) {
  const signature = callableSignature(node, language);
  const description = withoutRenderedDefaults(node.description || '', signature.parameters);
  const parts = [];
  const summary = description.trim() ? `${safeMdx(description)}\n\n` : '';
  if (summaryFirst && summary) parts.push(summary);
  parts.push(renderSignatureBlock(signature.html));
  if (pageTags) parts.push(pageTags);
  if (!summaryFirst && summary) parts.push(summary);
  parts.push(renderMeta(node, language, typescriptMetaFlags(node, language, {
    pageTags,
    staticInBadge,
    optionalInSignature: language === 'typescript' && node.optional === true,
    staticInSignature: Boolean((language === 'typescript' || language === 'java') && node.attributes?.static),
    annotationsInSignature: language === 'kotlin' && Boolean(node.annotations?.length),
  })));
  parts.push(renderParameters(signature.parameters, owner, language));
  return parts.join('');
}

function renderProperty(node, language, owner, { summaryFirst = false, compact = true, pageTags = '', staticInBadge = false } = {}) {
  const signature = propertySignature(node, language);
  const description = signature.extracted ? signature.extracted.prose : (node.description || '');
  const parts = [];
  const summary = description.trim() ? `${safeMdx(description)}\n\n` : '';
  if (summaryFirst && summary) parts.push(summary);
  parts.push(renderSignatureBlock(signature.html, { compact }));
  if (pageTags) parts.push(pageTags);
  if (!summaryFirst && summary) parts.push(summary);
  parts.push(renderMeta(node, language, typescriptMetaFlags(node, language, {
    pageTags,
    staticInBadge,
    readonlyInSignature: signature.readonlyInSignature,
    optionalInSignature: signature.optionalInSignature,
    ...(language === 'java' ? { staticInSignature: Boolean(node.attributes?.static) } : {}),
  })));
  if (node.params?.length && !CALLABLES.has(node.kind)) {
    parts.push(renderParameters(node.params.map(parameter => ({ parameter, extracted: null })), owner, language));
  }
  return parts.join('');
}

function undatedReleaseAnchor(text) {
  const version = /^(\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?)$/.exec(String(text).trim())?.[1];
  return version ? `release-${version.replaceAll('.', '-')}` : '';
}

function renderContent(content, options = {}) {
  const seen = options.seenAnchors || ((options.releaseAnchors || options.changelogHeading) ? new Set() : null);
  // A whitespace-only continuation line is a blank line inside a list item.
  // Keep that break as <br /> so the changelog has no trailing spaces.
  function cleanTrailing(text) {
    if (!options.cleanTrailingWhitespace) return text;
    return text.split('\n').map((line, index) => {
      if (index > 0 && /^[ \t]+$/.test(line)) return '  <br />';
      return line.replace(/[ \t]+$/, '');
    }).join('\n');
  }
  let out = '';
  for (const block of content || []) {
    if (block.kind === 'content_block') out += renderContent(block.content, { ...options, seenAnchors: seen });
    else if (block.kind === 'content_top') out += `${cleanTrailing(safeMdx(block.text))}\n\n`;
    else if (block.kind === 'content_header') {
      const custom = options.changelogHeading?.(block.text);
      if (custom) {
        if (seen.has(custom.anchor)) throw new Error(`Duplicate changelog release anchor ${custom.anchor}`);
        seen.add(custom.anchor);
        out += `<a className="sdk-reference-anchor" id="${custom.anchor}" />\n\n## ${safeMdx(custom.text)}\n\n`;
      } else {
        const anchor = options.releaseAnchors ? undatedReleaseAnchor(block.text) : '';
        if (anchor) {
          if (seen.has(anchor)) throw new Error(`Duplicate changelog release anchor ${anchor}`);
          seen.add(anchor);
          out += `<a className="sdk-reference-anchor" id="${anchor}" />\n\n`;
        }
        out += `## ${safeMdx(block.text)}\n\n`;
      }
    }
    else if (block.kind === 'content_text') {
      const raw = String(block.text || '');
      const match = options.releaseAnchors ? raw.match(/^## \[([0-9][^\]\s]+)\]/) : null;
      if (match) {
        const anchor = `release-${match[1].replaceAll('.', '-')}`;
        if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(anchor)) throw new Error(`Unsafe changelog release anchor ${anchor}`);
        if (seen.has(anchor)) throw new Error(`Duplicate changelog release anchor ${anchor}`);
        seen.add(anchor);
        out += `<a className="sdk-reference-anchor" id="${anchor}" />\n\n`;
      }
      out += `${cleanTrailing(safeMdx(block.text))}\n\n`;
    }
    else if (block.kind === 'content_list') out += `${block.text.map(value => `- ${cleanTrailing(safeMdx(value).replaceAll('\n', '\n  '))}`).join('\n')}\n\n`;
    else throw new Error(`Unknown changelog content kind ${block.kind}`);
  }
  return out;
}

function recordLink(record) {
  return `[${label(record.raw.title)}](${record.url})`;
}

function renderPageIndex(records, groupings = PAGE_GROUPS, level = 3) {
  const groups = [];
  for (const [title, kinds] of groupings) {
    const entries = records.filter(record => kinds.includes(record.raw.kind));
    if (!entries.length) continue;
    groups.push(`${'#'.repeat(level)} ${title}\n\n${entries.map(record => `- ${recordLink(record)}`).join('\n')}`);
  }
  return groups.length ? `<div className="sdk-reference-index">\n\n${groups.join('\n\n')}\n\n</div>\n\n` : '';
}

function headingText(value) {
  const text = String(value ?? '');
  return /^[\w$.]+$/.test(text) ? text : escapeMd(text);
}

function headingLine(level, text, anchor, tagsHtml = '') {
  // Keep the native heading for Fern's TOC and a real permalink for Astro,
  // whose server-rendered heading does not handle clipboard clicks.
  // Badges stay outside the heading so Since/Optional never enter On this page.
  const permalink = `<a className="sdk-reference-permalink" href="#${encodeURIComponent(anchor)}" aria-label="Copy link to ${escapeHtml(text)}" title="Copy link" />\n`
    + `<span className="sr-only" role="status" />\n`;
  if (!tagsHtml) {
    return `<div className="sdk-reference-member-title">\n\n`
      + `${'#'.repeat(level)} ${headingText(text)} [#${anchor}]\n\n`
      + `${permalink}\n</div>\n\n`;
  }
  return `<div className="sdk-reference-member-title">\n\n`
    + `${'#'.repeat(level)} ${headingText(text)} [#${anchor}]\n\n`
    + `<div className="sdk-reference-member-actions">\n\n${tagsHtml}\n${permalink}\n</div>\n\n</div>\n\n`;
}

/** Source FQDN marker written by the Android doc exporter, not a name heuristic. */
function isCompanion(record) {
  return record.raw?.kind === 'prop' && String(record.raw.fqdn || '').includes('.companion_');
}

function renderEnumCase(record, language) {
  const node = record.raw;
  const signature = propertySignature(node, language);
  const showSignature = signature.plain !== node.title;
  const description = signature.extracted ? signature.extracted.prose : (node.description || '');
  const legacy = legacyMemberAnchor(node, record.anchor, language).trimEnd();
  const parts = [legacy, headingLine(3, node.title, record.anchor, memberTags(node, language)).trimEnd()].filter(Boolean);
  if (showSignature) parts.push(renderSignatureBlock(signature.html, { compact: true }).trimEnd());
  if (description.trim()) parts.push(safeMdx(description));
  const meta = renderMeta(node, language, typescriptMetaFlags(node, language, {
    readonlyInSignature: signature.readonlyInSignature,
    optionalInSignature: signature.optionalInSignature,
    staticInBadge: wantsStaticBadge(node, language),
  })).trimEnd();
  if (meta) parts.push(meta);
  if (node.params?.length) parts.push(renderParameters(node.params.map(parameter => ({ parameter, extracted: null })), record, language).trimEnd());
  return `<div className="sdk-reference-enum-case sdk-reference-typed">\n\n${parts.filter(Boolean).join('\n\n')}\n\n</div>\n\n`;
}

function renderOverloadGroup(group, language, { constructors = false } = {}) {
  let out = constructors ? '' : headingLine(3, 'Overloads', group.anchor);
  group.entries.forEach((entry, index) => {
    const name = constructors ? `Overload ${index + 1}` : `${entry.raw.title} (${index + 1})`;
    out += headingLine(3, name, entry.anchor, memberTags(entry.raw, language));
    out += renderCallable(entry.raw, language, entry, { staticInBadge: wantsStaticBadge(entry.raw, language) });
  });
  return out;
}

function renderMember(member, language) {
  if (member.entries) return renderOverloadGroup(member, language);
  const node = member.raw;
  if (node.kind === 'const' || node.kind === 'constants') return renderEnumCase(member, language);
  const heading = node.kind === 'constructor' && language !== 'java' ? 'constructor' : node.title;
  const staticInBadge = wantsStaticBadge(node, language);
  let out = legacyMemberAnchor(node, member.anchor, language) + headingLine(3, heading, member.anchor, memberTags(node, language));
  out += CALLABLES.has(node.kind)
    ? renderCallable(node, language, member, { staticInBadge })
    : renderProperty(node, language, member, { staticInBadge });
  return out;
}

function renderMembers(record, model) {
  const overloads = model.overloadGroups.filter(group => group.page === record);
  const overloadEntries = new Set(overloads.flatMap(group => group.entries));
  const members = record.children.filter(child => !child.isPage && !overloadEntries.has(child));
  for (const group of overloads) members.push({ ...group, raw: group.entries[0].raw });
  const sections = [
    ['Constructors', member => member.raw.kind === 'constructor'],
    ['Methods', member => member.raw.kind === 'method'],
    ['Properties', member => member.raw.kind === 'prop' && !isCompanion(member)],
    ['Companion', member => isCompanion(member)],
    ['Values', member => member.raw.kind === 'const' || member.raw.kind === 'constants'],
  ];
  let out = '';
  for (const [title, include] of sections) {
    const entries = members.filter(include);
    if (!entries.length) continue;
    if (title === 'Constructors' && entries.length === 1) {
      const [entry] = entries;
      out += '<a id="constructors" className="sdk-reference-anchor" />\n\n';
      const legacy = legacyMemberAnchor(entry.raw, entry.anchor, model.config.language);
      if (legacy) out += legacy;
      out += headingLine(2, title, entry.anchor, memberTags(entry.raw, model.config.language));
      out += entry.entries ? renderOverloadGroup(entry, model.config.language, { constructors: true })
        : renderCallable(entry.raw, model.config.language, entry, { staticInBadge: wantsStaticBadge(entry.raw, model.config.language) });
      continue;
    }
    const heading = title === 'Values' && record.raw.kind === 'events' && model.config.eventMemberHeading
      ? model.config.eventMemberHeading
      : title;
    out += `## ${heading}\n\n`;
    for (const entry of entries) out += renderMember(entry, model.config.language);
  }
  return out;
}

function finish(text) {
  return `${text.trimEnd()}\n`;
}

export function renderPage(record, model) {
  const node = record.raw;
  const language = model.config.language;
  let out = `---\ntitle: ${quote(node.title)}\nsubtitle: ${quote(`${model.config.title} API reference`)}\n---\n\n`;
  const contentOptions = {
    releaseAnchors: model.config.releaseAnchors === true,
    changelogHeading: model.config.hooks?.changelogHeading,
    cleanTrailingWhitespace: language === 'dart' || language === 'swift' || language === 'java',
  };
  if (node.kind === 'changelog') return finish(out + renderContent(node.content, contentOptions));
  const declaration = typeDeclaration(node, language, model.config.declarationKeywords);
  const pageTags = renderPageTags(node, language);
  const staticInBadge = pageTags.includes('sdk-reference-tag-static');
  const pageFlags = typescriptMetaFlags(node, language, { pageTags, staticInBadge });
  if (declaration && !MEMBER_KINDS.has(node.kind)) {
    if (node.description) out += `${safeMdx(node.description)}\n\n`;
    out += renderSignatureBlock(declaration.html);
    if (pageTags) out += pageTags;
    out += renderMeta(node, language, pageFlags);
    if (language === 'swift' && node.params?.length) {
      out += renderParameters(node.params.map(parameter => ({ parameter, extracted: null })), record, language);
    }
    if (language === 'dart' && model.config.hooks?.typedefParameters && node.kind === 'typedef' && node.params?.length) {
      out += renderParameters(node.params.map(parameter => ({ parameter, extracted: null })), record, language);
    }
  } else if (CALLABLES.has(node.kind)) {
    out += renderCallable(node, language, record, { summaryFirst: true, pageTags, staticInBadge });
  } else if (CONTAINERS.has(node.kind)) {
    if (node.description) out += `${safeMdx(node.description)}\n\n`;
    if (pageTags) out += pageTags;
    out += renderMeta(node, language, pageFlags);
    if (node.content) out += renderContent(node.content);
  } else {
    out += renderProperty(node, language, record, { summaryFirst: true, compact: false, pageTags, staticInBadge });
  }
  const childPages = record.children.filter(child => child.isPage);
  if (childPages.length) {
    out += `## ${CONTAINERS.has(node.kind) ? 'API' : 'Nested types'}\n\n`;
    out += renderPageIndex(childPages);
  }
  out += renderMembers(record, model);
  return finish(out);
}

export function renderOverview(model) {
  const { config } = model;
  const isWeb = config.language === 'typescript';
  const title = config.title;
  // Android and Web omit overviewLinks and keep the quickstart below.
  // An explicit array, including [], never borrows that quickstart.
  if (Array.isArray(config.overviewLinks)) {
    const groupings = [[config.moduleGroupLabel || (isWeb ? 'Modules' : 'Packages'), ['module', 'ref_folder']], ...PAGE_GROUPS.slice(1)];
    const links = config.overviewLinks.filter(Boolean);
    const linkLine = links.length ? `${links.join(' · ')}\n\n` : '';
    return finish(`---\ntitle: ${quote(title)}\nsubtitle: ${quote(`API reference for the Voximplant ${title}`)}\n---\n\n`
      + linkLine
      + renderPageIndex(model.roots, groupings, 2));
  }
  const platform = isWeb ? 'web' : 'android';
  const migrationGuide = isWeb ? 'web-sdk-migration-guide' : 'android-migration-guide';
  const groupings = [[isWeb ? 'Modules' : 'Packages', ['module', 'ref_folder']], ...PAGE_GROUPS.slice(1)];
  const changelogLink = isWeb ? '' : ' · [Changelog](/api-reference/androidsdk3/changelog)';
  return finish(`---\ntitle: ${quote(title)}\nsubtitle: ${quote(`API reference for the Voximplant ${title}`)}\n---\n\n`
    + `[Quickstart](/sdk/${platform}/getting-started) · [Migration guide](/sdk/migration-and-authorization/${migrationGuide})${changelogLink}\n\n`
    + renderPageIndex(model.roots, groupings, 2));
}
