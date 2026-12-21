/**
 * VoxEngine IR -> MDX pages.
 *
 * Consumes the IR produced by `voxengine-ast.mjs` and returns a list of
 * { path, contents } entries plus a docs.yml navigation fragment. No I/O -
 * the caller is responsible for writing files.
 *
 * Curated sections: `collapse: 'accordion'`, `tabbedClassMethods`, `commonPayloadFields`,
 * `methodPayloads` (see `renderEventEnumSection`, `renderInheritedEventsSection`,
 * `renderTabbedClassMethodsSection`, `lookupMethodPayload`, `renderParameterTable`).
 */

import {
  extractJsDoc,
  renderJsDocText,
  renderExample,
  setSlugMap,
} from './jsdoc-to-mdx.mjs';
import { rewriteLegacyVoximplantDocLinks } from '../../../shared/legacy-doc-links.mjs';
import { getInterfaceFieldsFlat } from './voxengine-ast.mjs';
import { SYMBOL_MEMBER_REFERENCE_DENYLIST, decorateVoxEngineNavigation, isDeniedReferenceSymbol, isDeniedReferenceName } from './reference-model.mjs';
import { shouldHideVendorMember, sanitizeVendorText, sanitizeVendorType } from '../../../shared/int-vendor-filter.mjs';
import { toKebab, toMemberAnchor, SCENARIO_GLOBALS_SLUG } from './slug-utils.mjs';

const VOXENGINE_DIR = 'voxengine';
const VOXENGINE_BASE = '/api-reference/voxengine';

function isDeniedSymbol(symbol) {
  return isDeniedReferenceSymbol(symbol);
}

function visibleEnumValues(en) {
  const key = en?.qualifiedName || en?.name;
  const denied = SYMBOL_MEMBER_REFERENCE_DENYLIST.get(key) || SYMBOL_MEMBER_REFERENCE_DENYLIST.get(en?.name);
  return (en?.values || []).filter((value) => {
    if (denied?.has(value.name)) return false;
    return !shouldHideVendorMember(value);
  });
}

function visibleSymbols(items) {
  return (items || []).filter((item) => !isDeniedSymbol(item) && !shouldHideVendorMember(item));
}

function visibleConstants(ns) {
  return (ns?.constants || []).filter((item) => !shouldHideVendorMember(item));
}

/** Prefix for nested parameter rows (object field expansion). */
const NESTED_PREFIX = '↳ ';

let currentInterfaceMap = new Map();

function collectInterfaceMap(ir) {
  const map = new Map();
  function add(ifc) {
    if (!ifc) return;
    if (ifc.name) map.set(ifc.name, ifc);
    if (ifc.qualifiedName) map.set(ifc.qualifiedName, ifc);
  }
  function walk(ns) {
    for (const ifc of ns.interfaces || []) add(ifc);
    for (const ifc of ns.privateInterfaces || []) add(ifc);
    for (const sub of ns.subNamespaces || []) walk(sub);
  }
  for (const ifc of ir.interfaces || []) add(ifc);
  for (const ifc of ir.privateInterfaces || []) add(ifc);
  for (const ns of ir.namespaces || []) walk(ns);
  return map;
}

const toKebabCase = toKebab;

/**
 * Symbols consumed by a consolidated page (qualified names), for anchor links.
 */
function buildConsumedSymbolsForPage(pageConfig, referenceModel) {
  const consumed = new Set();
  const symbols = referenceModel?.symbols;
  if (!symbols || !pageConfig) return consumed;
  const names = [];
  for (const section of pageConfig.sections || []) {
    if (section.type === 'tabbedEventEnums') {
      for (const tab of section.tabs || []) {
        if (tab.symbol) names.push(tab.symbol);
        if (tab.eventMapInterface) names.push(tab.eventMapInterface);
      }
      continue;
    }
    if (section.type === 'tabbedInterfaces') {
      for (const tab of section.tabs || []) {
        for (const s of tab.symbols || []) names.push(s);
      }
      continue;
    }
    if (section.type === 'inheritedEvents') {
      if (section.eventMapInterface) names.push(section.eventMapInterface);
      continue;
    }
    if (section.type === 'tabbedClassMethods') {
      for (const tab of section.tabs || []) {
        if (tab.symbol) names.push(tab.symbol);
      }
      continue;
    }
    if (section.symbol) {
      if (section.type === 'classMethods' && section.symbol === pageConfig.symbol) {
        // host class is the consolidated page itself
      } else {
        names.push(section.symbol);
      }
    }
    if (section.eventMapInterface) names.push(section.eventMapInterface);
    for (const s of section.symbols || []) names.push(s);
  }
  for (const name of names.filter(Boolean)) {
    const sym = symbols.get(name);
    if (sym) consumed.add(sym.qualifiedName || sym.name);
  }
  return consumed;
}

function symbolToDocUrl(sym, symbols) {
  if (!sym) return null;
  if (sym.slug) return `${VOXENGINE_BASE}/${sym.slug}`;
  if (sym.kind === 'interface' && sym.parentNamespace) {
    const parent = symbols.get(sym.parentNamespace);
    if (parent?.slug) return `${VOXENGINE_BASE}/${parent.slug}/${toKebabCase(sym.name)}`;
  }
  return null;
}

function slugifyForAnchor(symbol) {
  const last = String(symbol || '').split('.').pop() || '';
  return last.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function slugifyFullAnchor(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function iconHeadingAnchorId(title) {
  return `-${slugifyFullAnchor(title)}`;
}

function textHeadingAnchorId(title) {
  return String(title || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function qualifiedMemberAnchor(ownerQualifiedName, memberName) {
  const owner = slugifyForAnchor(ownerQualifiedName);
  const member = slugifyForAnchor(memberName);
  return owner && member ? `${owner}-${member}` : owner || member;
}

function renderAnchor(id, attributes = '') {
  if (!id) return '';
  return `<a id="${id}"${attributes ? ` ${attributes}` : ''} />`;
}

function renderAnchors(ids, attributes = '') {
  return [...new Set((ids || []).filter(Boolean))].map((id) => renderAnchor(id, attributes)).join('\n');
}

function renderEventAnchor(eventName, options = {}) {
  const anchorIds = options.anchorIds || [slugifyForAnchor(eventName), iconHeadingAnchorId(eventName)];
  return renderAnchors(options.headingProvidesAnchor ? anchorIds.filter((id) => id !== slugifyForAnchor(eventName)) : anchorIds);
}

function eventAnchorIds(eventEnum, eventName, consolidatedCtx = null) {
  const clean = slugifyForAnchor(eventName);
  const ids = [qualifiedMemberAnchor(eventEnum?.qualifiedName || eventEnum?.name, eventName)];
  if (!consolidatedCtx?.reservedMemberAnchorNames?.has(clean)) {
    ids.push(clean, iconHeadingAnchorId(eventName));
  }
  return [...new Set(ids.filter(Boolean))];
}

function tabIdFor(sectionName, label) {
  const slug = String(label || 'tab')
    .trim()
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `voxengine-${sectionName}-${slug || 'tab'}`;
}

function renderTabAnchorMap(entries) {
  const lines = ['<div data-voxengine-tab-map hidden>'];
  const seen = new Set();
  for (const entry of entries || []) {
    for (const anchor of entry.anchors || []) {
      if (!anchor || seen.has(anchor)) continue;
      seen.add(anchor);
      lines.push(
        `<span data-voxengine-tab-anchor="${anchor}" data-voxengine-tab=${jsxStringAttr(entry.tabId)} data-voxengine-tab-label=${jsxStringAttr(entry.label)} />`,
      );
    }
  }
  lines.push('</div>');
  return lines.join('\n');
}

function uniqueNameCounts(groups, getItems) {
  const counts = new Map();
  for (const group of groups || []) {
    for (const item of getItems(group) || []) {
      const key = slugifyForAnchor(item.name);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return counts;
}

function buildUrlToAnchorMap(ctx) {
  const map = new Map();
  if (!ctx?.consumedSet) return map;
  for (const q of ctx.consumedSet) {
    const url = symbolToDocUrl(ctx.symbols.get(q), ctx.symbols);
    if (!url) continue;
    map.set(url, `#${slugifyForAnchor(q)}`);
  }
  return map;
}

function rewriteInternalDocLinks(markdown, ctx) {
  if (!markdown) return markdown || '';
  let out = String(markdown);
  if (ctx?.consumedUrlRewrites?.size) {
    const full = [...ctx.consumedUrlRewrites.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [url, dest] of full) {
      const esc = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\]\\(${esc}\\)`, 'g'), `](${dest})`);
    }
  }
  if (ctx?.consumedSet?.size) {
    const urlToAnchor = buildUrlToAnchorMap(ctx);
    const entries = [...urlToAnchor.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [url, anchor] of entries) {
      const esc = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\]\\(${esc}\\)`, 'g'), `](${anchor})`);
    }
  }
  return out;
}

function renderConsolidatedDocText(raw, ctx) {
  if (!raw) return '';
  const md = renderJsDocText(raw);
  return ctx ? rewriteInternalDocLinks(md, ctx) : md;
}

function escapeHtmlForCode(str) {
  const ph = '\uE000\uE001';
  const t = String(str || '').replace(/=>/g, ph);
  // Curly braces must be HTML-escaped: when this string lands inside a JSX
  // <code>…</code>, MDX otherwise treats `{` as the start of a JS expression
  // and feeds the rest to acorn. Types like `{ [key: string]: string }` then
  // crash the preview build with "Could not parse expression with acorn".
  return t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;')
    .split(ph)
    .join('=>');
}

/**
 * Split PascalCase / camelCase identifiers for soft breaks.
 */
function softSplitNameTokens(name) {
  return String(name || '')
    .split(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/)
    .filter(Boolean);
}

/**
 * Insert `<wbr />` between grouped tokens so segments stay roughly ≤12 chars.
 * @returns {string|null} null when no beneficial break
 */
function softWrap(name) {
  if (!name || name.length <= 12) return null;
  const tokens = softSplitNameTokens(name);
  if (tokens.length < 2) return null;
  const chunks = [];
  let cur = '';
  for (const t of tokens) {
    if ((cur + t).length <= 12) cur += t;
    else {
      if (cur) chunks.push(cur);
      cur = t;
    }
  }
  if (cur) chunks.push(cur);
  if (chunks.length < 2) return null;
  // Chunks come straight from the raw type/param text (may contain `{`, `}`,
  // `<`, `>` for anonymous object types); escape each one before joining so
  // the `<wbr />` markers we insert don't smuggle unescaped MDX/JSX hazards
  // into the surrounding <code> tag (see escapeHtmlForCode above).
  return chunks.map(escapeHtmlForCode).join('<wbr />');
}

function innerTypeChunkForCell(raw) {
  const p = String(raw || '').trim();
  if (!p) return '';
  const angleProbe = p.replace(/=>/g, '');
  if (/[<>]/.test(angleProbe)) {
    return escapeHtmlForCode(p).replace(/\|/g, '\\|');
  }
  if (p.length <= 12) return escapeHtmlForCode(p);
  return softWrapTypePath(p);
}

function softWrapTypePath(raw) {
  return String(raw || '')
    .split('.')
    .map((segment) => softWrap(segment) || escapeHtmlForCode(segment))
    .join('.<wbr />');
}

/**
 * Markdown backtick type or `<code>...</code>` with optional `<wbr />` breaks.
 */
function compactTypeText(type) {
  return String(type || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderTypeName(type, ctx = null) {
  let raw = sanitizeVendorType(compactTypeText(type));
  if (!raw) return '';
  if (ctx?.simplifySignatures) raw = simplifyTypeAnnotation(raw);
  const angleProbe = raw.replace(/=>/g, '');
  if (raw.includes('|')) {
    const parts = raw.split(/\s*\|\s*/).map((seg) => innerTypeChunkForCell(seg.trim()));
    return `<code>${parts.join(' \\| ')}</code>`;
  }
  if (raw.length <= 12 && !/[<>]/.test(angleProbe)) return `\`${raw}\``;
  if (!/[<>]/.test(angleProbe) && raw.length > 12) {
    const inner = innerTypeChunkForCell(raw);
    return `<code>${inner}</code>`;
  }
  return `<code>${innerTypeChunkForCell(raw)}</code>`;
}

function renderParameterNameCell(name) {
  const n = String(name || '');
  if (!n || n.length <= 12) return `\`${n}\``;
  const last = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : n;
  const pref = n.includes('.') ? n.slice(0, n.lastIndexOf('.') + 1) : '';
  const wrapped = softWrap(last);
  if (!wrapped) return `\`${n}\``;
  return `<code>${escapeHtmlForCode(pref)}${wrapped}</code>`;
}

function renderNestedParameterNameCell(name) {
  const n = String(name || '');
  const wrapped = n
    .split('.')
    .map((segment) => softWrap(segment) || escapeHtmlForCode(segment).replace(/_/g, '_<wbr />'))
    .join('.<wbr />');
  return `<code>${wrapped}</code>`;
}

/**
 * Strip implementation-only generics from method name before `(`.
 * Runs first so standalone type-param `T` in parameters is not confused with method `<T>`.
 */
function stripMethodGenericPrefix(sigText) {
  let s = String(sigText);
  while (/\b[A-Za-z_][\w]*\s*<[^>]*\bextends\b[^>]*>\s*\(/.test(s)) {
    s = s.replace(/\b([A-Za-z_][\w]*)\s*<[^>]*\bextends\b[^>]*>\s*\(/, '$1(');
  }
  while (/\b[A-Za-z_][\w]*\s*<T>\s*\(/.test(s)) {
    s = s.replace(/\b([A-Za-z_][\w]*)\s*<T>\s*\(/, '$1(');
  }
  return s;
}

/**
 * Shared cleanup for consolidated signatures and type cells: private indexed event types,
 * generic `T` in unions / parameter types, callback `(event: _X[T])`.
 */
function simplifyCore(s) {
  let text = String(s);
  // `Grok._VoiceAgentAPIClientEvents[T]`, `OpenAI._RealtimeAPIClientEvents[T]`, bare `_PlayerEvents[T]`, etc.
  text = text.replace(
    /(?:[A-Z][A-Za-z0-9]*\.)*_[A-Z][A-Za-z0-9]*Events?\[T\]/g,
    'object',
  );
  text = text.replace(
    /\(event:\s*(?:[A-Z][A-Za-z0-9]*\.)*_[A-Za-z0-9]+\[T\]\)/g,
    '(event: object)',
  );
  text = text.replace(
    /\b\(event:\s*(?:[A-Z][A-Za-z0-9]*\.)*_[A-Za-z0-9]+\[T\]\)\s*=>/g,
    '(event: object) =>',
  );
  text = text.replace(
    /\b\(event:\s*(?:[A-Z][A-Za-z0-9]*\.)*_[A-Za-z0-9]+Event\)\s*=>/g,
    '(event: object) =>',
  );
  text = text.replace(
    /\bevent:\s*(?:[A-Z][A-Za-z0-9]*\.)*_[A-Za-z0-9]+Event\b/g,
    'event: object',
  );
  text = text.replace(/\bevent:\s*([A-Za-z0-9_.]+)\s*\|\s*T\b/g, 'event: $1 | string');
  text = text.replace(/\| T(?=[\s,)])/g, '| string');
  text = text.replace(/(?<=:\s)T(?=[\s,)])/g, 'string');
  return text;
}

function simplifySignature(raw) {
  if (!raw) return '';
  return simplifyCore(stripMethodGenericPrefix(raw));
}

/** Apply the same private-generic cleanup to standalone type annotations (table cells). */
function simplifyTypeAnnotation(t) {
  let s = simplifyCore(String(t || ''));
  // Looser union tail for cells (e.g. types without trailing comma/paren in truncated snippets)
  s = s.replace(/\s*\|\s*T\b/g, ' | string');
  return s;
}

function normalizeTableDescriptionFromDoc(raw, ctx) {
  let t = renderConsolidatedDocText(raw || '', ctx);
  t = t.replace(/\r\n?/g, '\n').replace(/\n+/g, ' ').replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
  t = t.replace(/^Optional\.\s+/i, '');
  return t;
}

/**
 * Avoid MDX interpreting `<` in prose inside JSX-heavy wrappers (Accordion, Tab).
 */
function escapeLtInMdxInlineProse(text) {
  if (!text) return '';
  return String(text).replace(/</g, '&lt;');
}

function proseForCollapsible(markdown, collapsible) {
  if (!markdown) return '';
  if (!collapsible) return markdown;
  return escapeLtInMdxInlineProse(markdown);
}

/**
 * Resolve `methodPayloads` config for a method or namespace function.
 * Keys in YAML use full FQN (`Grok.VoiceAgentAPIClient.foo`); fallbacks match
 * typings-only forms (`VoiceAgentAPIClient.foo` for nested classes).
 */
function lookupMethodPayload(referenceModel, ownerQualifiedName, methodName) {
  if (!referenceModel?.methodPayloads?.size || !methodName) return null;
  const map = referenceModel.methodPayloads;
  const candidates = [];
  if (ownerQualifiedName) {
    candidates.push(`${ownerQualifiedName}.${methodName}`);
    const lastSeg = ownerQualifiedName.includes('.')
      ? ownerQualifiedName.slice(ownerQualifiedName.lastIndexOf('.') + 1)
      : ownerQualifiedName;
    if (lastSeg && `${lastSeg}.${methodName}` !== candidates[0]) {
      candidates.push(`${lastSeg}.${methodName}`);
    }
  }
  for (const key of candidates) {
    const hit = map.get(key);
    if (hit) return hit;
  }
  return null;
}

function lookupObjectFieldPayload(referenceModel, ownerQualifiedName, fieldName) {
  if (!referenceModel?.objectFieldPayloads?.size || !ownerQualifiedName || !fieldName) return null;
  const map = referenceModel.objectFieldPayloads;
  const exact = map.get(`${ownerQualifiedName}.${fieldName}`);
  if (exact) return exact;
  const lastSeg = ownerQualifiedName.includes('.')
    ? ownerQualifiedName.slice(ownerQualifiedName.lastIndexOf('.') + 1)
    : ownerQualifiedName;
  return map.get(`${lastSeg}.${fieldName}`) || null;
}

function renderMethodPayloadExampleBlock(paramName, example) {
  return [`Example \`${paramName}\`:`, '', '```json', JSON.stringify(example, null, 2), '```', ''].join('\n');
}

function hasMethodPayloadExamples(payload) {
  return payload?.example != null || payload?.examples?.length > 0;
}

function renderMethodPayloadExamplesBlock(paramName, payload) {
  if (payload?.examples?.length) {
    const parts = [`Example \`${paramName}\` messages:`, ''];
    for (const item of payload.examples) {
      parts.push(`**\`${item.title}\`**`, '', '```json', JSON.stringify(item.value, null, 2), '```', '');
    }
    return parts.join('\n');
  }
  return renderMethodPayloadExampleBlock(paramName, payload?.example);
}

function objectFieldDescription(baseDescription, payload, ctx) {
  if (!payload) return baseDescription;
  const extra = payload.description
    ? normalizeTableDescriptionFromDoc(payload.description, ctx)
    : '';
  const link = payload.docsUrl && !baseDescription.includes(payload.docsUrl)
    ? ` See the [partner API reference](${payload.docsUrl}).`.replace(/\|/g, '\\|')
    : '';
  return [baseDescription, extra, link].filter(Boolean).join(' ').trim();
}

function appendObjectFieldRows(lines, parentName, payload, ctx) {
  for (const field of payload?.fields || []) {
    const requiredMark = field.optional ? '✗' : '✓';
    const desc = normalizeTableDescriptionFromDoc(field.description || '', ctx);
    const type = renderTypeName(field.type, ctx);
    const nameCell = `${NESTED_PREFIX}${renderNestedParameterNameCell(`${parentName}.${field.name}`)}`;
    lines.push(`| ${nameCell} | ${type} | ${requiredMark} | ${desc} |`);
  }
}

function renderCommonPayloadFieldsIntro(section, consolidatedCtx) {
  const fields = section.commonPayloadFields;
  if (!fields?.length) return '';
  const title = section.title || 'Events';
  const lines = [
    `**All ${title} callbacks receive these common fields:**`,
    '',
    '| Field | Type | Description |',
    '| --- | --- | --- |',
  ];
  for (const f of fields) {
    const desc = normalizeTableDescriptionFromDoc(f.description || '', consolidatedCtx);
    lines.push(`| \`${f.name}\` | ${renderTypeName(f.type, consolidatedCtx)} | ${desc} |`);
  }
  lines.push('');
  lines.push(
    'Per-event payload tables below show only event-specific fields (and any provider payload enrichment for `data`).',
  );
  lines.push('');
  return lines.join('\n');
}

function renderParameterTable(params, jsDocParams, ctx, nestedExpand = null, methodPayloadHint = null) {
  const lines = ['**Parameters**', ''];
  if (!params?.length) {
    lines.push('This method does not accept parameters.', '');
    return lines.join('\n');
  }
  lines.push('| Parameter | Type | Req. | Description |', '| --- | --- | --- | --- |');
  for (const p of params) {
    const jd = jsDocParams.find((jp) => jp.name === p.name);
    const requiredMark = !p.optional && !p.rest ? '✓' : '✗';
    let desc = normalizeTableDescriptionFromDoc(jd?.text || '', ctx);
    if (!desc && p.name === 'event') desc = 'Event constant or event name to subscribe to.';
    if (!desc && p.name === 'callback') desc = 'Function called when the event is emitted.';
    if (methodPayloadHint && methodPayloadHint.paramName === p.name) {
      const extraRaw = methodPayloadHint.description || '';
      const extra = extraRaw
        ? normalizeTableDescriptionFromDoc(extraRaw, ctx)
        : '';
      const linkPart = methodPayloadHint.docsUrl
        ? ` See the [partner API reference](${methodPayloadHint.docsUrl}).`.replace(/\|/g, '\\|')
        : '';
      desc = [desc, extra, linkPart].filter(Boolean).join(' ').trim();
    }
    const typeCell = renderTypeName(p.type, ctx);
    if (nestedExpand && nestedExpand.paramName === p.name && nestedExpand.fields?.length) {
      const ifaceDoc = normalizeTableDescriptionFromDoc(nestedExpand.interfaceJsDoc || '', ctx);
      if (!desc) {
        const hint = nestedExpand.optionsObjectDescription || 'Options object.';
        desc = ifaceDoc || hint;
      }
    }
    lines.push(`| ${renderParameterNameCell(p.name)} | ${typeCell} | ${requiredMark} | ${desc} |`);
    if (nestedExpand && nestedExpand.paramName === p.name && nestedExpand.fields?.length) {
      for (const field of visibleSymbols(nestedExpand.fields)) {
        const fReq = field.optional ? '✗' : '✓';
        const objectPayload = lookupObjectFieldPayload(ctx?.referenceModel, nestedExpand.interfaceQualifiedName, field.name);
        const fDesc = objectFieldDescription(normalizeTableDescriptionFromDoc(field.jsDoc?.description || '', ctx), objectPayload, ctx);
        const fType = renderTypeName(field.type, ctx);
        const nameCell = `${NESTED_PREFIX}${renderParameterNameCell(field.name)}`;
        lines.push(`| ${nameCell} | ${fType} | ${fReq} | ${fDesc} |`);
        appendObjectFieldRows(lines, field.name, objectPayload, ctx);
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

function renderReturnsTable(returnType, returnDescription, ctx) {
  const rt = String(returnType || 'void').trim() || 'void';
  let desc = '';
  if (returnDescription) {
    desc = normalizeTableDescriptionFromDoc(returnDescription, ctx);
  }
  if (!desc) {
    if (rt === 'void') desc = 'Does not return a value.';
    else if (rt === 'string') desc = 'The requested string value.';
    else if (promiseInnerType(rt)) desc = promiseReturnDescription(rt, ctx);
    else desc = `The requested \`${rt.replace(/`/g, '')}\` value.`;
  }
  const typeCell = renderTypeName(rt, ctx);
  return ['**Returns**', '', '| Type | Description |', '| --- | --- |', `| ${typeCell} | ${desc} |`, ''].join('\n');
}

function promiseInnerType(returnType) {
  const match = /^Promise<(.+)>$/.exec(String(returnType || '').trim());
  return match ? match[1].trim() : '';
}

function promiseReturnDescription(returnType, ctx) {
  const inner = promiseInnerType(returnType);
  if (!inner) return `Resolves to the \`${String(returnType).replace(/`/g, '')}\` value.`;
  const ref = linkKnownType(inner, ctx);
  if (ref) {
    const lower = inner.endsWith('Client') || inner.endsWith('Player') ? ' instance' : ' value';
    return `Resolves to the ${ref}${lower}.`;
  }
  return `Resolves to the \`${inner.replace(/`/g, '')}\` value.`;
}

function linkKnownType(typeName, ctx) {
  const cleaned = String(typeName || '').trim().replace(/\[\]$/, '');
  if (!cleaned || !ctx?.symbols) return '';
  const symbol = ctx.symbols.get(cleaned) || ctx.symbols.get(cleaned.split('.').pop());
  if (!symbol) return '';
  const qn = symbol.qualifiedName || symbol.name;
  if (ctx.consumedSet?.has(qn)) return `[\`${qn}\`](#${slugifyForAnchor(qn)})`;
  const url = symbolToDocUrl(symbol, ctx.symbols);
  return url ? `[\`${qn}\`](${url})` : `\`${qn}\``;
}

function collectInlineInterfaceQualifiers(pageConfig) {
  const inlineSet = new Set();
  if (pageConfig?.inlineSignatureParams) return { inlineAllInterfaces: true, inlineInterfaceQualifiedNames: inlineSet };
  for (const sec of pageConfig?.sections || []) {
    if (sec.type === 'interfaces' && sec.flattenSingle) {
      for (const s of sec.symbols || []) inlineSet.add(s);
    }
  }
  return { inlineAllInterfaces: false, inlineInterfaceQualifiedNames: inlineSet };
}

function buildReservedMemberAnchorNames(pageConfig, referenceModel) {
  const names = new Set();
  const addMethods = (symbolName, includeInherited = true) => {
    const symbol = referenceModel?.symbols?.get(symbolName);
    for (const method of symbol?.members?.methods || []) names.add(slugifyForAnchor(method.name));
    if (includeInherited) {
      for (const method of symbol?.inheritedMembers?.methods || []) names.add(slugifyForAnchor(method.name));
    }
  };
  const addFunctions = (symbolName, allowedNames = null) => {
    const symbol = referenceModel?.symbols?.get(symbolName);
    for (const fn of symbol?.functions || []) {
      if (!allowedNames || allowedNames.has(fn.name)) names.add(slugifyForAnchor(fn.name));
    }
  };

  for (const section of pageConfig?.sections || []) {
    if (section.type === 'classMethods' || section.type === 'inheritedMethods') {
      addMethods(section.symbol, section.includeInherited !== false);
    } else if (section.type === 'tabbedClassMethods') {
      for (const tab of section.tabs || []) addMethods(tab.symbol, tab.includeInherited !== false);
    } else if (section.type === 'namespaceFunctions') {
      addFunctions(section.symbol);
    } else if (section.type === 'tabbedNamespaceFunctions') {
      for (const tab of section.tabs || []) {
        addFunctions(section.symbol, tab.functions?.length ? new Set(tab.functions) : null);
      }
    }
  }
  return names;
}

function buildConsolidatedRenderContext(pageConfig, referenceModel) {
  if (!pageConfig || !referenceModel) return null;
  const { inlineAllInterfaces, inlineInterfaceQualifiedNames } = collectInlineInterfaceQualifiers(pageConfig);
  return {
    useParamTable: pageConfig.paramsLayout === 'table',
    simplifySignatures: pageConfig.simplifySignatures === true,
    consumedSet: buildConsumedSymbolsForPage(pageConfig, referenceModel),
    consumedUrlRewrites: referenceModel.consumedUrlRewrites,
    symbols: referenceModel.symbols,
    pageConfig,
    inlineAllInterfaces,
    inlineInterfaceQualifiedNames,
    referenceModel,
    reservedMemberAnchorNames: buildReservedMemberAnchorNames(pageConfig, referenceModel),
  };
}

function isConsumedSymbol(symbol, referenceModel) {
  if (!symbol || !referenceModel?.consumed) return false;
  const key = symbol.qualifiedName || symbol.name;
  return referenceModel.consumed.has(key);
}

function isRedirectedSymbol(symbol, referenceModel) {
  if (!symbol || !referenceModel?.redirectedSymbols) return false;
  const key = symbol.qualifiedName || symbol.name;
  return referenceModel.redirectedSymbols.has(key);
}

function applyEmptyTypeSlugOverrides(ir, referenceModel) {
  if (!referenceModel?.emptyTypeSlugOverrides?.size) return;
  for (const [name, url] of referenceModel.emptyTypeSlugOverrides) {
    ir.slugMap.set(name, url);
  }
}

/**
 * Public entry point: render every page from the IR.
 *
 * @param {object} ir - output of parseVoxEngineTypings
 * @returns {{ pages: Array<{relativePath: string, contents: string}>, navigation: object }}
 */
export function renderVoxEngineMdx(ir, referenceModel = null) {
  applyEmptyTypeSlugOverrides(ir, referenceModel);
  setSlugMap(ir.slugMap);
  currentInterfaceMap = collectInterfaceMap(ir);

  const pages = [];

  // Top-level classes
  for (const cls of ir.classes) {
    if (isDeniedSymbol(cls)) continue;
    if (isConsumedSymbol(cls, referenceModel)) continue;
    if (isRedirectedSymbol(cls, referenceModel)) continue;
    pages.push({
      relativePath: `${VOXENGINE_DIR}/${toPagePath(cls.slug)}.mdx`,
      contents: renderPageForSymbol(cls, referenceModel, () => renderClassPage(cls, referenceModel)),
    });
  }

  // Top-level enums
  for (const en of ir.enums) {
    if (isDeniedSymbol(en)) continue;
    if (isConsumedSymbol(en, referenceModel)) continue;
    pages.push({
      relativePath: `${VOXENGINE_DIR}/${toPagePath(en.slug)}.mdx`,
      contents: renderPageForSymbol(en, referenceModel, () => renderEnumPage(en, referenceModel)),
    });
  }

  // Namespaces (and everything nested inside them)
  for (const ns of ir.namespaces) {
    if (isDeniedSymbol(ns)) continue;
    pages.push(...renderNamespaceTree(ns, referenceModel));
  }

  const globalsPage = renderGlobalsPage(ir, referenceModel);
  if (globalsPage) pages.push(globalsPage);

  // Build navigation fragment for docs.yml
  const navigation = referenceModel?.navigation
    || decorateVoxEngineNavigation(buildNavigation(ir), referenceModel?.symbols);

  return { pages, navigation };
}

function renderPageForSymbol(symbol, referenceModel, fallback) {
  const pageConfig = referenceModel?.consolidatedByPath?.get(symbol.pagePath);
  return pageConfig ? renderConsolidatedPage(pageConfig, referenceModel) : fallback();
}

function toPagePath(slug) {
  return slug;
}

/**
 * Recursively render a namespace and its public children.
 */
function renderNamespaceTree(ns, referenceModel = null) {
  if (isDeniedSymbol(ns)) return [];

  const pages = [];
  pages.push({
    relativePath: `${VOXENGINE_DIR}/${ns.slug}/index.mdx`,
    contents: renderPageForSymbol(ns, referenceModel, () => renderNamespacePage(ns, referenceModel)),
  });

  for (const cls of ns.classes) {
    if (isDeniedSymbol(cls)) continue;
    if (isConsumedSymbol(cls, referenceModel)) continue;
    if (isRedirectedSymbol(cls, referenceModel)) continue;
    pages.push({
      relativePath: `${VOXENGINE_DIR}/${toPagePath(cls.slug)}.mdx`,
      contents: renderPageForSymbol(cls, referenceModel, () => renderClassPage(cls, referenceModel)),
    });
  }
  for (const en of ns.enums) {
    if (isDeniedSymbol(en)) continue;
    if (isConsumedSymbol(en, referenceModel)) continue;
    pages.push({
      relativePath: `${VOXENGINE_DIR}/${toPagePath(en.slug)}.mdx`,
      contents: renderPageForSymbol(en, referenceModel, () => renderEnumPage(en, referenceModel)),
    });
  }
  for (const sub of ns.subNamespaces) {
    pages.push(...renderNamespaceTree(sub, referenceModel));
  }
  return pages;
}

// ---------------------------------------------------------------------------
// Page templates
// ---------------------------------------------------------------------------

function frontmatter({ title, subtitle }) {
  const lines = ['---', `title: ${yamlEscape(title)}`];
  if (subtitle) lines.push(`subtitle: ${yamlEscape(subtitle)}`);
  lines.push('---');
  return lines.join('\n');
}

function yamlEscape(str) {
  if (!str) return "''";
  const needsQuote = /[:#&*!|>'"{}[\],%@`]/.test(str) || /^\s|\s$/.test(str);
  if (!needsQuote) return str;
  return "'" + String(str).replace(/'/g, "''") + "'";
}

/**
 * Compute both the page subtitle AND whether the description body should be
 * rendered underneath it.
 *
 * When the whole description fits into the subtitle (≤ 160 chars once
 * flattened), rendering the description again in the body duplicates the
 * same content twice. We return `bodyIsRedundant: true` in that case so the
 * caller can skip the body paragraph entirely.
 *
 * For longer descriptions the subtitle carries the first sentence (or a
 * 160-char ellipsis) and the full body is still rendered below.
 */
function computeHeader(jsDoc) {
  if (!jsDoc?.description) {
    return { subtitle: undefined, bodyIsRedundant: false };
  }
  const flat = rewriteLegacyVoximplantDocLinks(sanitizeVendorText(jsDoc.description))
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/<\/?b>/gi, '')
    .replace(/\[([A-Za-z_][A-Za-z0-9_.]*)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!flat) return { subtitle: undefined, bodyIsRedundant: false };

  if (flat.length <= 160) {
    return { subtitle: flat, bodyIsRedundant: true };
  }

  // Long description: pick the first sentence if it fits, otherwise fall
  // back to a word-boundary ellipsis at 160 chars.
  const sentenceEnd = flat.search(/[.!?](\s|$)/);
  let subtitle;
  if (sentenceEnd >= 0 && sentenceEnd < 160) {
    subtitle = flat.slice(0, sentenceEnd + 1);
  } else {
    subtitle = flat.slice(0, 160).replace(/\s+\S*$/, '') + '…';
  }
  return { subtitle, bodyIsRedundant: false };
}

function renderDescription(jsDoc) {
  if (!jsDoc?.description) return '';
  return renderJsDocText(jsDoc.description) + '\n';
}

/**
 * Thin wrapper for places that only need the short one-line subtitle
 * (e.g. a symbol list in a namespace index page). Delegates to the same
 * logic as the page header so they always stay in sync.
 */
function renderSubtitle(jsDoc) {
  return computeHeader(jsDoc).subtitle;
}

function renderExamples(jsDoc) {
  if (!jsDoc?.examples?.length) return '';
  const parts = ['## Examples', ''];
  for (const ex of jsDoc.examples) {
    parts.push(renderExample(ex));
    parts.push('');
  }
  return joinMdxParts(parts);
}

// ---- Curated consolidated pages --------------------------------------------

function renderConsolidatedPage(pageConfig, referenceModel) {
  const ctx = buildConsolidatedRenderContext(pageConfig, referenceModel);
  const parts = [
    frontmatter({ title: pageConfig.title, subtitle: pageConfig.subtitle }),
    '',
  ];

  for (const paragraph of pageConfig.intro || []) {
    parts.push(rewriteInternalDocLinks(String(paragraph || ''), ctx), '');
  }

  if (pageConfig.relatedGuides?.length) {
    parts.push(renderRelatedGuides(pageConfig.relatedGuides), '');
  }

  if (pageConfig.contents?.length) {
    parts.push(renderContentsList(pageConfig.contents), '');
  }

  for (const section of pageConfig.sections || []) {
    parts.push(renderCuratedSection(section, referenceModel, ctx));
  }

  return finalizeMdx(joinMdxParts(parts));
}

function finalizeMdx(text) {
  return text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd() + '\n';
}

function joinMdxParts(parts) {
  return parts
    .filter((part) => part !== null && part !== undefined && part !== false)
    .map((part) => String(part))
    .join('\n');
}

function renderRelatedGuides(cards) {
  const parts = ['## Related guides', '', '<CardGroup cols={2}>'];
  for (const card of cards) {
    parts.push(`  <Card title=${jsxStringAttr(card.title)} icon=${jsxStringAttr(card.icon)} href=${jsxStringAttr(card.href)}>`);
    parts.push(`    ${card.body}`);
    parts.push('  </Card>');
  }
  parts.push('</CardGroup>');
  return parts.join('\n');
}

function renderContentsList(items) {
  const parts = ['## Contents', ''];
  for (const item of items) {
    parts.push(`- <Icon icon=${jsxStringAttr(item.icon)} /> [${item.label}](${item.href}): ${item.description}`);
  }
  return parts.join('\n');
}

function renderCuratedSection(section, referenceModel, consolidatedCtx = null) {
  if (section.hidden === true) return '';
  switch (section.type) {
    case 'usage':
      return renderUsageSection(section, consolidatedCtx);
    case 'namespaceFunctions':
      return renderNamespaceFunctionsSection(section, referenceModel, consolidatedCtx);
    case 'tabbedNamespaceFunctions':
      return renderTabbedNamespaceFunctionsSection(section, referenceModel, consolidatedCtx);
    case 'classMethods':
      return renderClassMethodsSection(section, referenceModel, consolidatedCtx);
    case 'tabbedClassMethods':
      return renderTabbedClassMethodsSection(section, referenceModel, consolidatedCtx);
    case 'inheritedMethods':
      return renderInheritedMethodsSection(section, referenceModel, consolidatedCtx);
    case 'eventEnum':
      return renderEventEnumSection(section, referenceModel, consolidatedCtx);
    case 'tabbedEventEnums':
      return renderTabbedEventEnumsSection(section, referenceModel, consolidatedCtx);
    case 'enumValues':
      return renderEnumValuesSection(section, referenceModel, consolidatedCtx);
    case 'interfaces':
      return renderInterfacesSection(section, referenceModel, consolidatedCtx);
    case 'tabbedInterfaces':
      return renderTabbedInterfacesSection(section, referenceModel, consolidatedCtx);
    case 'inheritedEvents':
      return renderInheritedEventsSection(section, referenceModel, consolidatedCtx);
    default:
      return '';
  }
}

function renderUsageSection(section, consolidatedCtx = null) {
  const parts = [renderHeading(2, section.title), ''];
  if (section.module) {
    parts.push('Add the module before using the namespace:', '');
    parts.push('```js', `require(Modules.${section.module});`, '```', '');
  }
  if (section.body) parts.push(rewriteInternalDocLinks(String(section.body || ''), consolidatedCtx), '');
  return parts.join('\n');
}

function renderNamespaceFunctionsSection(section, referenceModel, consolidatedCtx = null) {
  const ns = getSymbol(referenceModel, section.symbol);
  if (!ns?.functions?.length) return '';
  const parts = [renderHeading(2, section.title), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  const fnCtx =
    consolidatedCtx && section.expandObjectParam === true
      ? { ...consolidatedCtx, expandObjectParamInSection: true }
      : consolidatedCtx;
  for (const fn of sortByName(ns.functions)) {
    parts.push(renderFunction(fn, { icon: 'fa-duotone fa-brackets-curly' }, fnCtx));
  }
  return joinMdxParts(parts);
}

function renderTabbedNamespaceFunctionsSection(section, referenceModel, consolidatedCtx = null) {
  const ns = getSymbol(referenceModel, section.symbol);
  if (!ns?.functions?.length) return '';
  const allFunctions = sortByName(ns.functions || []);
  const parts = [renderHeading(2, section.title), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  const tabEntries = [];
  for (const tab of section.tabs || []) {
    const label = tab.label || 'Functions';
    const tabId = tabIdFor('factory-functions', label);
    const names = new Set(tab.functions || []);
    const functions = names.size ? allFunctions.filter((fn) => names.has(fn.name)) : allFunctions;
    for (const fn of functions) {
      const clean = slugifyForAnchor(fn.name);
      tabEntries.push({
        tabId,
        label,
        anchors: [qualifiedMemberAnchor(section.symbol, fn.name), clean, iconHeadingAnchorId(fn.name)],
      });
    }
  }
  parts.push(renderTabAnchorMap(tabEntries), '');
  parts.push('<Tabs>');
  for (const tab of section.tabs || []) {
    const names = new Set(tab.functions || []);
    const functions = names.size ? allFunctions.filter((fn) => names.has(fn.name)) : allFunctions;
    if (!functions.length) continue;
    const label = tab.label || 'Functions';
    const tabId = tabIdFor('factory-functions', label);
    parts.push(`<Tab title=${jsxStringAttr(label)} id=${jsxStringAttr(tabId)}>`, '');
    if (tab.intro) parts.push(rewriteInternalDocLinks(String(tab.intro || ''), consolidatedCtx), '');
    for (const fn of functions) {
      parts.push(
        renderFunction(
          fn,
          {
            icon: 'fa-duotone fa-brackets-curly',
            anchorIds: [qualifiedMemberAnchor(section.symbol, fn.name), slugifyForAnchor(fn.name)],
          },
          consolidatedCtx,
        ),
      );
    }
    parts.push('</Tab>', '');
  }
  parts.push('</Tabs>', '');
  return joinMdxParts(parts);
}

function renderClassMethodsSection(section, referenceModel, consolidatedCtx = null) {
  const cls = getSymbol(referenceModel, section.symbol);
  if (!cls) return '';
  const parts = [];
  if (section.heading) parts.push(renderHeading(2, section.heading), '');
  parts.push(renderHeading(2, section.title), '');
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  for (const method of sortByName(cls.members?.methods || [])) {
    parts.push(
      renderMethod(
        method,
        { icon: 'fa-duotone fa-function', ownerQualifiedName: cls.qualifiedName },
        consolidatedCtx,
      ),
    );
  }
  if (section.includeInherited !== false && cls.inheritedMembers?.methods?.length) {
    parts.push(renderHeading(2, 'Inherited Methods'), '');
    for (const method of sortByName(cls.inheritedMembers.methods)) {
      parts.push(
        renderMethod(
          method,
          { icon: 'fa-duotone fa-function', ownerQualifiedName: cls.qualifiedName },
          consolidatedCtx,
        ),
      );
    }
  }
  return joinMdxParts(parts);
}

function renderTabbedClassMethodsSection(section, referenceModel, consolidatedCtx = null) {
  const parts = [];
  const h2 = section.title || section.heading || 'Methods';
  parts.push(renderHeading(2, h2), '');
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  const tabModels = [];
  for (const tab of section.tabs || []) {
    const cls = getSymbol(referenceModel, tab.symbol);
    if (!cls) continue;
    const label = tab.label || cls.name;
    const methods = [...sortByName(cls.members?.methods || [])];
    if (tab.includeInherited !== false) methods.push(...sortByName(cls.inheritedMembers?.methods || []));
    tabModels.push({ tab, cls, label, methods, tabId: tabIdFor('client-methods', label) });
  }
  const methodNameCounts = uniqueNameCounts(tabModels, (model) => model.methods);
  const legacyAliases = new Set();
  const tabEntries = [];
  for (const model of tabModels) {
    tabEntries.push({
      tabId: model.tabId,
      label: model.label,
      anchors: [slugifyForAnchor(model.cls.qualifiedName || model.cls.name)],
    });
    for (const method of model.methods) {
      const clean = slugifyForAnchor(method.name);
      const displayTitle = `${model.cls.name}.${method.name}`;
      const anchors = [
        qualifiedMemberAnchor(model.cls.qualifiedName || model.tab.symbol, method.name),
        iconHeadingAnchorId(displayTitle),
      ];
      if (methodNameCounts.get(clean) === 1) anchors.push(clean);
      const legacy = iconHeadingAnchorId(method.name);
      if (!legacyAliases.has(legacy)) {
        anchors.push(legacy);
        legacyAliases.add(legacy);
      }
      tabEntries.push({ tabId: model.tabId, label: model.label, anchors });
    }
  }
  parts.push(renderTabAnchorMap(tabEntries), '');
  parts.push('<Tabs>');
  const emittedLegacyAliases = new Set();
  for (const model of tabModels) {
    const { tab, cls, label, tabId } = model;
    parts.push(`<Tab title=${jsxStringAttr(label)} id=${jsxStringAttr(tabId)}>`, '');
    parts.push(renderAnchor(slugifyForAnchor(cls.qualifiedName || cls.name)), '');
    for (const method of sortByName(cls.members?.methods || [])) {
      const clean = slugifyForAnchor(method.name);
      const displayTitle = `${cls.name}.${method.name}`;
      const anchorIds = [qualifiedMemberAnchor(cls.qualifiedName || tab.symbol, method.name)];
      if (methodNameCounts.get(clean) === 1) anchorIds.push(clean);
      const legacy = iconHeadingAnchorId(method.name);
      if (!emittedLegacyAliases.has(legacy)) {
        anchorIds.push(legacy);
        emittedLegacyAliases.add(legacy);
      }
      parts.push(
        renderMethod(
          method,
          {
            icon: 'fa-duotone fa-function',
            ownerQualifiedName: cls.qualifiedName || tab.symbol,
            displayTitle,
            anchorIds,
          },
          consolidatedCtx,
        ),
      );
    }
    if (tab.includeInherited !== false && cls.inheritedMembers?.methods?.length) {
      parts.push(renderHeading(3, 'Inherited Methods'), '');
      for (const method of sortByName(cls.inheritedMembers.methods)) {
        const clean = slugifyForAnchor(method.name);
        const displayTitle = `${cls.name}.${method.name}`;
        const anchorIds = [qualifiedMemberAnchor(cls.qualifiedName || tab.symbol, method.name)];
        if (methodNameCounts.get(clean) === 1) anchorIds.push(clean);
        const legacy = iconHeadingAnchorId(method.name);
        if (!emittedLegacyAliases.has(legacy)) {
          anchorIds.push(legacy);
          emittedLegacyAliases.add(legacy);
        }
        parts.push(
          renderMethod(
            method,
            {
              icon: 'fa-duotone fa-function',
              ownerQualifiedName: cls.qualifiedName || tab.symbol,
              level: 4,
              displayTitle,
              anchorIds,
            },
            consolidatedCtx,
          ),
        );
      }
    }
    parts.push('</Tab>', '');
  }
  parts.push('</Tabs>', '');
  return joinMdxParts(parts);
}

function renderInheritedMethodsSection(section, referenceModel, consolidatedCtx = null) {
  const cls = getSymbol(referenceModel, section.symbol);
  if (!cls?.inheritedMembers?.methods?.length) return '';
  const parts = [renderHeading(2, section.title), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  if (section.expand === true) {
    for (const method of sortByName(cls.inheritedMembers.methods)) {
      parts.push(renderExpandedInheritedMethod(method, cls.qualifiedName, consolidatedCtx));
    }
  } else {
    for (const method of sortByName(cls.inheritedMembers.methods)) {
      parts.push(
        renderMethod(
          method,
          { icon: 'fa-duotone fa-function', ownerQualifiedName: cls.qualifiedName },
          consolidatedCtx,
        ),
      );
    }
  }
  return joinMdxParts(parts);
}

function renderExpandedInheritedMethod(method, ownerQualifiedName, consolidatedCtx = null) {
  const useTable = !!consolidatedCtx?.useParamTable;
  const simplifySigs = !!consolidatedCtx?.simplifySignatures;
  const methodPayload =
    consolidatedCtx?.referenceModel && ownerQualifiedName
      ? lookupMethodPayload(consolidatedCtx.referenceModel, ownerQualifiedName, method.name)
      : null;
  const payloadHint = methodPayload
    ? {
        paramName: methodPayload.paramName,
        description: methodPayload.description,
        docsUrl: methodPayload.docsUrl,
      }
    : null;
  const parts = [renderHeading(4, method.name, 'fa-duotone fa-function', { headingProvidesAnchor: consolidatedCtx?.pageConfig?.componentHeadingAnchors === true }), ''];
  const fromBase = method.inheritedFrom === 'BasePlayer';
  if (fromBase) {
    parts.push(
      `Inherited from the shared player base. See [Player.${method.name}](${VOXENGINE_BASE}/player#${slugifyForAnchor(method.name)}).`,
      '',
    );
  } else {
    parts.push(`*Inherited from \`${method.inheritedFrom}\`.*`, '');
  }
  if (method.jsDoc?.description) {
    parts.push(
      consolidatedCtx
        ? renderConsolidatedDocText(method.jsDoc.description, consolidatedCtx)
        : renderJsDocText(method.jsDoc.description),
      '',
    );
  }
  if (method.signatures.length === 1) {
    const sig = method.signatures[0];
    const sigText = simplifySigs ? simplifySignature(sig.text) : sig.text;
    parts.push('```ts', sigText, '```', '');
    if (useTable) {
      parts.push(
        renderParameterTable(sig.params, method.jsDoc?.params || [], consolidatedCtx, null, payloadHint),
      );
      parts.push(renderReturnsTable(sig.returnType, method.jsDoc?.returns, consolidatedCtx));
      if (hasMethodPayloadExamples(methodPayload) && methodPayload.paramName) {
        parts.push(renderMethodPayloadExamplesBlock(methodPayload.paramName, methodPayload), '');
      }
    } else {
      if (sig.params.length > 0) {
        parts.push('**Parameters**', '');
        parts.push(renderParamFields(sig.params, method.jsDoc?.params || []));
        parts.push('');
      }
      if (method.jsDoc?.returns) {
        parts.push(`**Returns:** ${renderJsDocText(method.jsDoc.returns)}`, '');
      }
    }
  } else {
    parts.push(
      renderMethod(
        method,
        { icon: 'fa-duotone fa-function', level: 4, ownerQualifiedName },
        consolidatedCtx,
      ),
    );
  }
  parts.push('');
  return joinMdxParts(parts);
}

function findEnumMemberDoc(en, eventKeyName) {
  if (!en?.values) return '';
  const v = en.values.find((x) => x.name === eventKeyName);
  return v?.jsDoc?.description || '';
}

function countEventMapEntries(eventMap) {
  let n = 0;
  for (const property of eventMap?.members?.properties || []) {
    if (eventNameFromComputedProperty(property.name)) n += 1;
  }
  return n;
}

/** @returns {'flat' | 'accordion' | 'details'} */
function eventSectionWrapMode(section, eventCount) {
  if (section.collapse !== 'accordion' || eventCount <= 2) return 'flat';
  const comp = section.collapseComponent || 'accordion';
  if (comp === 'expandable') return 'details';
  return 'accordion';
}

function renderInheritedEventsSection(section, referenceModel, consolidatedCtx = null) {
  const en = getSymbol(referenceModel, section.symbol);
  const eventMap = getSymbol(referenceModel, section.eventMapInterface);
  if (!en?.values?.length || !eventMap?.members?.properties?.length) return '';
  const ownerType = section.ownerType || '';
  const ownerShort = ownerType.includes('.') ? ownerType.slice(ownerType.lastIndexOf('.') + 1) : ownerType;
  const ownerAnchor = slugifyForAnchor(ownerType);
  const commonNames = new Set((section.commonPayloadFields || []).map((f) => f.name));
  const parts = [renderHeading(2, section.title), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');

  const eventCount = countEventMapEntries(eventMap);
  const wrapMode = eventSectionWrapMode(section, eventCount);

  if (section.commonPayloadFields?.length) {
    parts.push(renderCommonPayloadFieldsIntro(section, consolidatedCtx));
  }

  const blocks = [];
  for (const property of eventMap.members.properties) {
    const eventKey = eventNameFromComputedProperty(property.name);
    if (!eventKey) continue;
    const payload = resolveType(referenceModel, property.type, en.parentNamespace);
    const payloadFields = getInterfaceProperties(payload);
    const enumDoc = findEnumMemberDoc(en, eventKey);

    const inner = [];
    if (wrapMode === 'flat') {
      inner.push(
        renderHeading(4, eventKey, 'fa-duotone fa-bolt', {
          displayTitle: `${en.name}.${eventKey}`,
          anchorIds: eventAnchorIds(en, eventKey, consolidatedCtx),
        }),
        '',
      );
    }
    if (enumDoc) {
      inner.push(
        proseForCollapsible(renderConsolidatedDocText(enumDoc, consolidatedCtx), wrapMode !== 'flat'),
        '',
      );
    }
    const enumValueForPayload = (en.values || []).find((v) => v.name === eventKey);
    inner.push(`Event constant: \`${en.name}.${eventKey}\``, '', '**Payload**', '');
    if (consolidatedCtx?.useParamTable && payloadFields.length) {
      // Inherited events need player-field override to display the consumer's
      // ownerType (e.g. Inworld.RealtimeTTSPlayer) instead of the base Player.
      // The unified renderEventPayloadFields path doesn't carry that override,
      // so prefer the manual table when ownerType is set.
      if (enumValueForPayload && !ownerType) {
        inner.push(
          renderEventPayloadFields(payloadFields, enumValueForPayload, referenceModel, consolidatedCtx, {
            omitFieldNames: commonNames,
            eventEnum: en,
          }),
          '',
        );
      } else {
        const lines = ['| Field | Type | Req. | Description |', '| --- | --- | --- | --- |'];
        for (const field of payloadFields) {
          if (commonNames.has(field.name)) continue;
          const requiredMark = field.optional ? '✗' : '✓';
          let typeStr = field.type;
          if (field.name === 'player' && ownerShort) {
            typeStr = ownerShort;
          }
          let desc = normalizeTableDescriptionFromDoc(field.jsDoc?.description || '', consolidatedCtx);
          if (field.name === 'player' && ownerType) {
            desc = `The [${ownerType}](#${ownerAnchor}) instance that emitted the event.`;
          }
          lines.push(
            `| ${renderParameterNameCell(field.name)} | ${renderTypeName(typeStr, consolidatedCtx)} | ${requiredMark} | ${desc} |`,
          );
        }
        lines.push('');
        inner.push(lines.join('\n'));
      }
    } else if (payloadFields.length) {
      inner.push(renderPropertyFields(payloadFields.filter((f) => !commonNames.has(f.name)), { anchors: false }), '');
    }
    const body = joinMdxParts(inner).trimEnd();

    if (wrapMode === 'accordion') {
      blocks.push(`${renderEventAnchor(eventKey, { anchorIds: eventAnchorIds(en, eventKey, consolidatedCtx), headingProvidesAnchor: wrapMode === 'accordion' && consolidatedCtx?.pageConfig?.componentHeadingAnchors === true })}\n<Accordion title=${jsxStringAttr(eventKey)}>\n\n${body}\n</Accordion>`);
    } else if (wrapMode === 'details') {
      blocks.push(`${renderEventAnchor(eventKey, { anchorIds: eventAnchorIds(en, eventKey, consolidatedCtx), headingProvidesAnchor: wrapMode === 'accordion' && consolidatedCtx?.pageConfig?.componentHeadingAnchors === true })}\n<details>\n<summary>${eventKey}</summary>\n\n${body}\n</details>`);
    } else {
      blocks.push(body);
    }
  }

  if (wrapMode === 'accordion') {
    parts.push('<AccordionGroup>');
    for (const b of blocks) parts.push(b);
    parts.push('</AccordionGroup>', '');
  } else {
    parts.push(blocks.join('\n\n'));
  }
  return joinMdxParts(parts);
}

function renderEventEnumSection(section, referenceModel, consolidatedCtx = null) {
  const en = getSymbol(referenceModel, section.symbol);
  if (!en?.values?.length) return '';
  const eventMap = getSymbol(referenceModel, section.eventMapInterface);
  const payloadByEvent = buildPayloadMap(en, eventMap, referenceModel);
  const commonNames = new Set((section.commonPayloadFields || []).map((f) => f.name));
  const headingLevel = section.level || 2;
  const parts = [renderHeading(headingLevel, section.title), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');

  if (section.commonPayloadFields?.length) {
    parts.push(renderCommonPayloadFieldsIntro(section, consolidatedCtx));
  }

  const wrapMode = eventSectionWrapMode(section, en.values.length);
  const blocks = [];

  for (const value of en.values) {
    const payload = payloadByEvent.get(value.name);
    const payloadProperties = getInterfaceProperties(payload);
    const inlineEnumValues = section.inlineEnumValues?.[value.name] || null;
    const anchorIds = section.eventAnchors?.get(value.name) || eventAnchorIds(en, value.name, consolidatedCtx);
    const displayTitle = section.eventDisplayTitles?.get(value.name) || `${en.name}.${value.name}`;

    if (wrapMode === 'flat') {
      const chunk = [];
      chunk.push(
        renderHeading(headingLevel + 1, value.name, 'fa-duotone fa-bolt', {
          displayTitle,
          anchorIds,
        }),
        '',
      );
      if (value.jsDoc?.description) {
        chunk.push(renderConsolidatedDocText(value.jsDoc.description, consolidatedCtx), '');
      }
      for (const enumName of Object.values(inlineEnumValues || {})) {
        chunk.push(`<a id="${slugifyForAnchor(enumName)}" />`, '');
      }
      chunk.push(`Event constant: \`${en.name}.${value.name}\``, '', '**Payload**', '');
      if (payloadProperties.length) {
        chunk.push(
          renderEventPayloadFields(payloadProperties, value, referenceModel, consolidatedCtx, {
            omitFieldNames: commonNames,
            eventEnum: en,
            inlineEnumValues,
          }),
          '',
        );
      }
      blocks.push(joinMdxParts(chunk));
      continue;
    }

    const collapsible = wrapMode !== 'flat';
    const inner = [];
    if (value.jsDoc?.description) {
      inner.push(
        proseForCollapsible(renderConsolidatedDocText(value.jsDoc.description, consolidatedCtx), collapsible),
        '',
      );
    }
    for (const enumName of Object.values(inlineEnumValues || {})) {
      inner.push(`<a id="${slugifyForAnchor(enumName)}" />`, '');
    }
    inner.push(`Event constant: \`${en.name}.${value.name}\``, '', '**Payload**', '');
    if (payloadProperties.length) {
      inner.push(
        renderEventPayloadFields(payloadProperties, value, referenceModel, consolidatedCtx, {
          omitFieldNames: commonNames,
          eventEnum: en,
          inlineEnumValues,
        }),
        '',
      );
    }
    const body = joinMdxParts(inner).trimEnd();
    if (wrapMode === 'accordion') {
      blocks.push(`${renderEventAnchor(value.name, { anchorIds, headingProvidesAnchor: wrapMode === 'accordion' && consolidatedCtx?.pageConfig?.componentHeadingAnchors === true })}\n<Accordion title=${jsxStringAttr(value.name)}>\n\n${body}\n</Accordion>`);
    } else {
      blocks.push(`${renderEventAnchor(value.name, { anchorIds, headingProvidesAnchor: wrapMode === 'accordion' && consolidatedCtx?.pageConfig?.componentHeadingAnchors === true })}\n<details>\n<summary>${value.name}</summary>\n\n${body}\n</details>`);
    }
  }

  if (wrapMode === 'accordion') {
    parts.push('<AccordionGroup>');
    for (const b of blocks) parts.push(b);
    parts.push('</AccordionGroup>', '');
  } else {
    parts.push(blocks.join('\n\n'));
  }

  return joinMdxParts(parts);
}

function renderTabbedEventEnumsSection(section, referenceModel, consolidatedCtx = null) {
  const parts = [renderHeading(2, section.title || 'Events'), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  const tabModels = [];
  for (const tab of section.tabs || []) {
    const label = tab.label || tab.title || tab.symbol || 'Events';
    const en = getSymbol(referenceModel, tab.symbol);
    if (!en?.values?.length) continue;
    tabModels.push({
      tab,
      label,
      en,
      title: tab.title || label,
      tabId: tabIdFor('events', label),
    });
  }
  const eventNameCounts = uniqueNameCounts(tabModels, (model) => model.en.values || []);
  const legacyAliases = new Set();
  const tabEntries = [];
  for (const model of tabModels) {
    model.eventAnchors = new Map();
    model.eventDisplayTitles = new Map();
    tabEntries.push({
      tabId: model.tabId,
      label: model.label,
      anchors: [textHeadingAnchorId(model.title)],
    });
    for (const value of model.en.values || []) {
      const clean = slugifyForAnchor(value.name);
      const displayTitle = `${model.en.name}.${value.name}`;
      const autoHeadingAnchor = iconHeadingAnchorId(displayTitle);
      const flatEvents = eventSectionWrapMode(model.tab, model.en.values.length) === 'flat';
      const explicitAnchors = [qualifiedMemberAnchor(model.en.qualifiedName || model.en.name, value.name)];
      const legacy = iconHeadingAnchorId(value.name);
      const collidesWithMember = consolidatedCtx?.reservedMemberAnchorNames?.has(clean);
      if (!collidesWithMember && !legacyAliases.has(legacy)) {
        explicitAnchors.push(legacy);
        legacyAliases.add(legacy);
      }
      if (!collidesWithMember && eventNameCounts.get(clean) === 1) explicitAnchors.push(clean);
      const anchors = [...explicitAnchors];
      if (flatEvents) anchors.push(autoHeadingAnchor);
      model.eventAnchors.set(value.name, explicitAnchors);
      model.eventDisplayTitles.set(value.name, displayTitle);
      tabEntries.push({ tabId: model.tabId, label: model.label, anchors });
    }
  }
  parts.push(renderTabAnchorMap(tabEntries), '');
  parts.push('<Tabs>');
  for (const model of tabModels) {
    const { tab, label, tabId } = model;
    const body = renderEventEnumSection(
      {
        ...tab,
        type: 'eventEnum',
        title: model.title,
        level: 3,
        tabId,
        eventAnchors: model.eventAnchors,
        eventDisplayTitles: model.eventDisplayTitles,
      },
      referenceModel,
      consolidatedCtx,
    );
    if (!body) continue;
    parts.push(`<Tab title=${jsxStringAttr(label)} id=${jsxStringAttr(tabId)}>`, '', body, '</Tab>', '');
  }
  parts.push('</Tabs>', '');
  return joinMdxParts(parts);
}

function renderEnumValuesSection(section, referenceModel, consolidatedCtx = null) {
  const parts = [renderHeading(2, section.title), ''];
  for (const symbolName of section.symbols || []) {
    const en = getSymbol(referenceModel, symbolName);
    const values = visibleEnumValues(en);
    if (!values.length) continue;
    parts.push(renderHeading(3, en.name, 'fa-duotone fa-list'));
    if (en.jsDoc?.description) parts.push(renderConsolidatedDocText(en.jsDoc.description, consolidatedCtx), '');
    parts.push(
      renderEnumFields(values, consolidatedCtx, {
        ownerQualifiedName: en.qualifiedName || en.name,
        qualifyAnchors: true,
      }),
      '',
    );
  }
  return joinMdxParts(parts);
}

function renderInterfacesSection(section, referenceModel, consolidatedCtx = null) {
  const pageConfig = consolidatedCtx?.pageConfig;
  if (pageConfig?.inlineSignatureParams === true && section.flattenSingle === true) {
    return '';
  }
  const symbols = (section.symbols || []).map((name) => getSymbol(referenceModel, name)).filter(Boolean);
  if (!symbols.length) return '';
  const parts = [renderHeading(2, section.title), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  for (const ifc of symbols) {
    if (!section.flattenSingle || symbols.length > 1) {
      parts.push(renderHeading(3, ifc.name, 'fa-duotone fa-sliders'));
    }
    if (ifc.jsDoc?.description) parts.push(renderConsolidatedDocText(ifc.jsDoc.description, consolidatedCtx), '');
    const properties = [
      ...getInterfaceProperties(ifc),
    ];
    if (properties.length > 0) {
      parts.push(
        consolidatedCtx?.useParamTable
          ? renderInterfacePropertyTable(properties, consolidatedCtx, {
              ownerQualifiedName: ifc.qualifiedName,
              qualifyAnchors: true,
            })
          : renderPropertyFields(properties, {
              ownerQualifiedName: ifc.qualifiedName,
              qualifyAnchors: true,
            }),
        '',
      );
    }
    for (const method of ifc.members?.methods || []) {
      parts.push(
        renderMethod(
          method,
          { icon: 'fa-duotone fa-function', ownerQualifiedName: ifc.qualifiedName },
          consolidatedCtx,
        ),
      );
    }
  }
  return parts.join('\n');
}

function renderInterfacePropertyTable(properties, ctx, options = {}) {
  const ownerQualifiedName = options.ownerQualifiedName ?? null;
  const lines = [
    '| Property | Type | Req. | Description |',
    '| --- | --- | --- | --- |',
  ];
  for (const p of sortByName(visibleSymbols(properties))) {
    const requiredMark = p.optional ? '✗' : '✓';
    const objectPayload = lookupObjectFieldPayload(ctx?.referenceModel, ownerQualifiedName, p.name);
    const desc = objectFieldDescription(normalizeTableDescriptionFromDoc(p.jsDoc?.description || '', ctx), objectPayload, ctx);
    const modifiers = [];
    if (p.readonly) modifiers.push('readonly');
    if (p.static) modifiers.push('static');
    if (p.inheritedFrom) modifiers.push(`inherited from ${p.inheritedFrom}`);
    const modText = modifiers.length ? `_${modifiers.join(', ')}_ ` : '';
    const anchor = options.qualifyAnchors
      ? qualifiedMemberAnchor(options.ownerQualifiedName, p.name)
      : slugifyForAnchor(p.name);
    const nameCell = `${options.anchors === false ? '' : `${renderAnchor(anchor)} `}${renderParameterNameCell(p.name)}`;
    lines.push(
      `| ${nameCell} | ${renderTypeName(p.type, ctx)} | ${requiredMark} | ${modText}${desc} |`,
    );
    appendObjectFieldRows(lines, p.name, objectPayload, ctx);
  }
  lines.push('');
  return lines.join('\n');
}

function renderEventPayloadFields(properties, enumValue, referenceModel, consolidatedCtx = null, options = {}) {
  const omit =
    options.omitFieldNames instanceof Set ? options.omitFieldNames : new Set(options.omitFieldNames || []);
  const providerPayload = lookupProviderPayload(referenceModel, enumValue, options.eventEnum);
  const providerPayloadIsTodo = isTodoProviderPayload(providerPayload);
  const rows = [];
  let exampleJson = null;

  for (const property of properties) {
    const hasProvider = property.name === 'data' && providerPayload;
    if (omit.has(property.name) && !hasProvider) continue;

    if (property.name === 'data' && providerPayload) {
      rows.push(...buildProviderPayloadDataRows(property, providerPayload, providerPayloadIsTodo));
      if (providerPayload.example && !providerPayloadIsTodo) exampleJson = providerPayload.example;
    } else {
      let description = property.jsDoc?.description || '';
      const inlineEnumName = options.inlineEnumValues?.[property.name];
      if (inlineEnumName) {
        description = appendSentence(
          description,
          renderInlineEnumValuesDescription(inlineEnumName, referenceModel, consolidatedCtx),
        );
      }
      rows.push({
        name: property.name,
        type: property.type,
        optional: property.optional,
        description,
      });
    }
  }

  if (!rows.length) {
    return (
      '*No event-specific payload columns are listed here; this callback still receives the common `client` and `data` fields. For `data`, see the partner documentation for the exact JSON shape.*\n\n'
    );
  }

  if (consolidatedCtx?.useParamTable) {
    const lines = ['| Field | Type | Req. | Description |', '| --- | --- | --- | --- |'];
    for (const row of rows) {
      const requiredMark = row.optional ? '✗' : '✓';
      const desc = normalizeTableDescriptionFromDoc(row.description || '', consolidatedCtx);
      const displayType = compactEventLocalPayloadType(row.type, enumValue);
      lines.push(
        `| ${renderParameterNameCell(row.name)} | ${renderTypeName(displayType, consolidatedCtx)} | ${requiredMark} | ${desc} |`,
      );
    }
    lines.push('');
    let out = lines.join('\n');
    if (exampleJson) {
      out += `\nExample \`data\`:\n\n\`\`\`json\n${JSON.stringify(exampleJson, null, 2)}\n\`\`\`\n\n`;
    }
    return out;
  }

  const blocks = rows
    .map((row) =>
      renderFieldBlock({
        name: row.name,
        type: row.type,
        required: !row.optional,
        description: row.description ? renderConsolidatedDocText(row.description, consolidatedCtx) : '',
      }),
    )
    .join('\n\n');
  if (!exampleJson) return blocks;
  return `${blocks}\n\nExample \`data\`:\n\n\`\`\`json\n${JSON.stringify(exampleJson, null, 2)}\n\`\`\``;
}

function compactEventLocalPayloadType(type, enumValue) {
  const raw = String(type || '');
  const eventName = enumValue?.name;
  if (!eventName) return raw;
  return raw.replace(new RegExp(`\\b${eventName}Event\\.`, 'g'), '');
}

function lookupProviderPayload(referenceModel, enumValue, eventEnum) {
  if (!referenceModel?.providerPayloads?.size || !enumValue) return null;
  const map = referenceModel.providerPayloads;
  const candidates = providerPayloadCandidates(enumValue, eventEnum);
  for (const key of candidates) {
    const hit = map.get(key);
    if (hit) return hit;
  }
  return null;
}

function providerPayloadCandidates(enumValue, eventEnum) {
  const candidates = [];
  const publicEnumName = eventEnum?.qualifiedName || eventEnum?.name || '';
  if (publicEnumName && enumValue.name) {
    candidates.push(`${publicEnumName}.${enumValue.name}`);
    if (eventEnum?.parentNamespace && eventEnum.name?.endsWith('Events')) {
      const providerSurface = eventEnum.name.replace(/Events$/, '');
      candidates.push(`${eventEnum.parentNamespace}.${providerSurface}.${enumValue.name}`);
    }
  }

  const raw = stripQuotes(enumValue.value);
  if (raw && rawNamespaceMatches(raw, eventEnum)) candidates.push(raw);
  return [...new Set(candidates)];
}

function rawNamespaceMatches(raw, eventEnum) {
  const parent = eventEnum?.parentNamespace || '';
  if (!parent) return true;
  const rawTop = String(raw).split('.')[0];
  const enumTop = String(parent).split('.')[0];
  return rawTop === enumTop;
}

function isTodoProviderPayload(payload) {
  if (!payload) return false;
  const values = [
    payload.description,
    ...(payload.fields || []).flatMap((field) => [field.type, field.description]),
  ];
  return values.some((value) => /\bTODO\b/i.test(String(value || '')));
}

function buildProviderPayloadDataRows(property, providerPayload, providerPayloadIsTodo = false) {
  if (providerPayloadIsTodo) {
    const docs = providerPayload.docsUrl
      ? ` See the [partner event documentation](${providerPayload.docsUrl}) for the full payload shape.`
      : ' See the partner documentation for the full payload shape.';
    return [
      {
        name: property.name,
        type: property.type,
        optional: property.optional,
        description: `This event payload is provider-specific.${docs}`,
      },
    ];
  }
  return [
    {
      name: property.name,
      type: property.type,
      optional: property.optional,
      description: providerPayload.description
        ? `${providerPayload.description} See the [partner event documentation](${providerPayload.docsUrl}).`
        : `See the [partner event documentation](${providerPayload.docsUrl}).`,
    },
    ...(providerPayload.fields || []).map((field) => ({
      name: `data.${field.name}`,
      type: field.type,
      optional: false,
      description: field.description || '',
    })),
  ];
}

function appendSentence(base, sentence) {
  const left = String(base || '').trim();
  const right = String(sentence || '').trim();
  if (!left) return right;
  if (!right) return left;
  return `${left}${/[.!?]$/.test(left) ? '' : '.'} ${right}`;
}

function renderInlineEnumValuesDescription(enumName, referenceModel, consolidatedCtx) {
  const en = getSymbol(referenceModel, enumName);
  const visibleValues = visibleEnumValues(en);
  if (!visibleValues.length) return '';
  const values = visibleValues.map((value) => `\`${value.name}\``).join(', ');
  const link = linkKnownType(en.qualifiedName || en.name, consolidatedCtx);
  return link ? `Allowed values are listed in ${link}: ${values}.` : `Allowed values: ${values}.`;
}

function getInterfaceProperties(ifc) {
  if (!ifc) return [];
  const byName = new Map();
  for (const property of [
    ...(ifc.inheritedMembers?.properties || []),
    ...(ifc.members?.properties || []),
  ]) {
    byName.set(property.name, property);
  }
  return [...byName.values()];
}

function buildPayloadMap(en, eventMap, referenceModel) {
  const payloadByEvent = new Map();
  if (!eventMap?.members?.properties?.length) return payloadByEvent;

  for (const property of eventMap.members.properties) {
    const eventName = eventNameFromComputedProperty(property.name);
    if (!eventName) continue;
    const payload = resolveType(referenceModel, property.type, en.parentNamespace);
    if (payload) payloadByEvent.set(eventName, payload);
  }

  return payloadByEvent;
}

function eventNameFromComputedProperty(name) {
  const match = /^\[(?:[A-Za-z0-9_]+\.)*([A-Za-z0-9_]+)\]$/.exec(name);
  return match?.[1];
}

function resolveType(referenceModel, type, parentNamespace) {
  const clean = String(type || '').replace(/\[\]$/, '').replace(/<.*$/, '').trim();
  if (!clean) return null;
  if (parentNamespace && !clean.includes('.')) {
    const qualified = `${parentNamespace}.${clean}`;
    const qHit = referenceModel.symbols.get(qualified);
    if (qHit) return qHit;
  }
  return referenceModel.symbols.get(clean) || null;
}

function unwrapPromiseType(typeStr) {
  let t = String(typeStr || '').trim();
  const m = /^Promise\s*<\s*([^>]+)\s*>$/.exec(t);
  if (m) return m[1].trim();
  return t;
}

function stripOptionalTypeAnnotation(typeStr) {
  let t = String(typeStr || '').trim();
  if (t.endsWith('| undefined')) t = t.replace(/\s*\|\s*undefined\s*$/, '').trim();
  return t;
}

function buildInlineObjectTypeLiteral(fields, ctx) {
  const parts = fields.map((f) => {
    const opt = f.optional ? '?' : '';
    const t = ctx?.simplifySignatures ? simplifyTypeAnnotation(f.type) : f.type;
    return `  ${f.name}${opt}: ${t};`;
  });
  return `{\n${parts.join('\n')}\n}`;
}

function extractClassDisplayNameFromReturn(returnType) {
  const inner = unwrapPromiseType(stripOptionalTypeAnnotation(returnType));
  const seg = inner.split('.').pop() || inner;
  return seg.replace(/[^A-Za-z0-9_]/g, '') || 'instance';
}

function optionsObjectFallbackDescription(returnType) {
  const name = extractClassDisplayNameFromReturn(returnType);
  return `Options object for creating the ${name} instance.`;
}

function tryBuildFactoryInlineExpansion(fn, sig, consolidatedCtx) {
  if (!consolidatedCtx?.useParamTable || sig.params.length !== 1) return null;
  const p = sig.params[0];
  const ifaceSym = resolveType(consolidatedCtx.referenceModel, p.type, fn.parentNamespace);
  if (!ifaceSym || ifaceSym.kind !== 'interface') return null;
  const qn = ifaceSym.qualifiedName;
  const wantInlineSig =
    consolidatedCtx.inlineAllInterfaces || consolidatedCtx.inlineInterfaceQualifiedNames?.has(qn);
  const wantNested =
    wantInlineSig || consolidatedCtx.expandObjectParamInSection === true;
  if (!wantNested) return null;
  const fields = visibleSymbols(getInterfaceFieldsFlat(ifaceSym));
  if (!fields.length) return null;
  let sigText = null;
  let clarifierLine = null;
  if (wantInlineSig) {
    const inlineBody = buildInlineObjectTypeLiteral(fields, consolidatedCtx);
    const rest = p.rest ? '...' : '';
    const q = p.optional ? '?' : '';
    const ret = consolidatedCtx.simplifySignatures ? simplifyTypeAnnotation(sig.returnType) : sig.returnType;
    sigText = `${fn.name}(${rest}${p.name}${q}: ${inlineBody}): ${ret}`;
    const last = ifaceSym.qualifiedName.includes('.')
      ? ifaceSym.qualifiedName.slice(ifaceSym.qualifiedName.lastIndexOf('.') + 1)
      : ifaceSym.qualifiedName;
    const pref = ifaceSym.qualifiedName.includes('.')
      ? ifaceSym.qualifiedName.slice(0, ifaceSym.qualifiedName.lastIndexOf('.') + 1)
      : '';
    const sw = softWrap(last);
    const clarifierInner = sw ? `${escapeHtmlForCode(pref)}${sw}` : escapeHtmlForCode(ifaceSym.qualifiedName);
    clarifierLine =
      p.optional || p.rest
        ? `The optional \`${p.name}\` object is typed as <code>${clarifierInner}</code>.`
        : `The required \`${p.name}\` object is typed as <code>${clarifierInner}</code>.`;
  }
  const nested = {
    paramName: p.name,
    fields,
    interfaceQualifiedName: qn,
    interfaceJsDoc: ifaceSym.jsDoc?.description || '',
    optionsObjectDescription: optionsObjectFallbackDescription(sig.returnType),
  };
  return { sigText, clarifierLine, nested };
}

function getSymbol(referenceModel, symbolName) {
  return referenceModel?.symbols?.get(symbolName);
}

function stripQuotes(value) {
  return String(value || '').replace(/^['"]|['"]$/g, '');
}

function renderDeprecationCallout(jsDoc) {
  if (!jsDoc?.deprecated) return '';
  const text = typeof jsDoc.deprecated === 'string' ? jsDoc.deprecated : 'This symbol is deprecated.';
  // Leading blank line isolates the callout from any preceding heading so
  // MDX parses the JSX block standalone.
  return `\n<Warning title="Deprecated">\n${renderJsDocText(text)}\n</Warning>\n\n`;
}

// ---- Class page -----------------------------------------------------------

function renderClassPage(cls, referenceModel = null) {
  const seeAlso = referenceModel?.emptyTypeSeeAlso?.get(cls.qualifiedName || cls.name);
  const { subtitle, bodyIsRedundant } = computeHeader(cls.jsDoc);
  const parts = [
    frontmatter({ title: cls.name, subtitle }),
    '',
    renderDeprecationCallout(cls.jsDoc),
    bodyIsRedundant && !seeAlso ? '' : renderDescription(cls.jsDoc),
    seeAlso ? renderEmptyTypeSeeAlso(cls, seeAlso) : '',
  ];

  if (cls.extends) parts.push(`**Extends:** \`${cls.extends}\``, '');
  if (cls.implements?.length) parts.push(`**Implements:** ${cls.implements.map((i) => `\`${i}\``).join(', ')}`, '');

  if (cls.members.constructors.length > 0) {
    parts.push('## Constructor', '');
    for (const ctor of cls.members.constructors) {
      parts.push(renderConstructor(cls.name, ctor));
    }
  }

  if (cls.members.methods.length > 0) {
    parts.push('## Methods', '');
    for (const m of sortByName(cls.members.methods)) {
      parts.push(renderMethod(m));
    }
  }

  if (cls.inheritedMembers?.methods?.length > 0) {
    parts.push('## Inherited Methods', '');
    for (const m of sortByName(cls.inheritedMembers.methods)) {
      parts.push(renderMethod(m));
    }
  }

  if (cls.members.properties.length > 0) {
    parts.push('## Properties', '');
    parts.push(renderPropertyFields(cls.members.properties, { ownerQualifiedName: cls.qualifiedName }));
    parts.push('');
  }

  if (cls.members.accessors.length > 0) {
    parts.push('## Accessors', '');
    parts.push(renderAccessorFields(cls.members.accessors, { ownerQualifiedName: cls.qualifiedName }));
    parts.push('');
  }

  parts.push(renderExamples(cls.jsDoc));
  return finalizeMdx(joinMdxParts(parts));
}

function renderEmptyTypeSeeAlso(cls, seeAlso) {
  return joinMdxParts([
    '## See also',
    '',
    `<Card title=${jsxStringAttr(seeAlso.targetName)} icon=${jsxStringAttr('list')} href=${jsxStringAttr(seeAlso.href)}>`,
    `  ${cls.name} is a branded type with no members. Browse the available values on ${seeAlso.targetName}.`,
    '</Card>',
    '',
  ]);
}

function renderConstructor(className, ctor) {
  const paramList = ctor.params
    .map((p) => `${p.rest ? '...' : ''}${p.name}${p.optional ? '?' : ''}: ${p.type}`)
    .join(', ');
  const sig = `new ${className}(${paramList})`;
  const parts = [`\`\`\`ts\n${sig}\n\`\`\``, ''];
  if (ctor.jsDoc?.description) parts.push(renderJsDocText(ctor.jsDoc.description), '');
  if (ctor.params.length > 0) {
    parts.push('**Parameters**', '');
    parts.push(renderParamFields(ctor.params, ctor.jsDoc?.params || []));
    parts.push('');
  }
  return parts.join('\n');
}

function renderMethod(method, options = {}, consolidatedCtx = null) {
  const level = options.level || 3;
  const icon = options.icon;
  const ownerQualifiedName = options.ownerQualifiedName || null;
  const useTable = !!consolidatedCtx?.useParamTable;
  const simplifySigs = !!consolidatedCtx?.simplifySignatures;
  const methodPayload =
    consolidatedCtx?.referenceModel && ownerQualifiedName
      ? lookupMethodPayload(consolidatedCtx.referenceModel, ownerQualifiedName, method.name)
      : null;
  const payloadHint = methodPayload
    ? {
        paramName: methodPayload.paramName,
        description: methodPayload.description,
        docsUrl: methodPayload.docsUrl,
      }
    : null;

  const parts = [
    renderHeading(level, method.name, icon, {
      displayTitle: options.displayTitle,
      anchorIds: options.anchorIds,
      headingProvidesAnchor: consolidatedCtx?.pageConfig?.componentHeadingAnchors === true,
    }),
    '',
  ];
  if (method.static) parts.push('*Static method.*', '');
  if (method.inheritedFrom) parts.push(`*Inherited from \`${method.inheritedFrom}\`.*`, '');
  parts.push(renderDeprecationCallout(method.jsDoc));
  if (method.jsDoc?.description) {
    parts.push(
      consolidatedCtx
        ? renderConsolidatedDocText(method.jsDoc.description, consolidatedCtx)
        : renderJsDocText(method.jsDoc.description),
      '',
    );
  }

  if (method.signatures.length === 1) {
    const sig = method.signatures[0];
    const sigText = simplifySigs ? simplifySignature(sig.text) : sig.text;
    parts.push('```ts', sigText, '```', '');
    if (useTable) {
      parts.push(
        renderParameterTable(sig.params, method.jsDoc?.params || [], consolidatedCtx, null, payloadHint),
      );
      parts.push(renderReturnsTable(sig.returnType, method.jsDoc?.returns, consolidatedCtx));
      if (hasMethodPayloadExamples(methodPayload) && methodPayload.paramName) {
        parts.push(renderMethodPayloadExamplesBlock(methodPayload.paramName, methodPayload), '');
      }
    } else {
      if (sig.params.length > 0) {
        parts.push('**Parameters**', '');
        parts.push(renderParamFields(sig.params, method.jsDoc?.params || []));
        parts.push('');
      }
      if (method.jsDoc?.returns) {
        parts.push(`**Returns:** ${renderJsDocText(method.jsDoc.returns)}`, '');
      }
    }
  } else {
    parts.push('<Tabs>');
    method.signatures.forEach((sig, i) => {
      parts.push(`<Tab title="Overload ${i + 1}">`);
      const sigText = simplifySigs ? simplifySignature(sig.text) : sig.text;
      parts.push('```ts', sigText, '```', '');
      if (useTable) {
        parts.push(
          renderParameterTable(sig.params, method.jsDoc?.params || [], consolidatedCtx, null, payloadHint),
        );
        parts.push(renderReturnsTable(sig.returnType, method.jsDoc?.returns, consolidatedCtx));
      } else if (sig.params.length > 0) {
        parts.push('', '**Parameters**', '', renderParamFields(sig.params, method.jsDoc?.params || []));
      }
      parts.push('</Tab>');
    });
    parts.push('</Tabs>', '');
    if (useTable && hasMethodPayloadExamples(methodPayload) && methodPayload.paramName) {
      parts.push(renderMethodPayloadExamplesBlock(methodPayload.paramName, methodPayload), '');
    }
    if (!useTable && method.jsDoc?.returns) {
      parts.push(`**Returns:** ${renderJsDocText(method.jsDoc.returns)}`, '');
    }
  }

  if (method.jsDoc?.examples?.length) {
    parts.push('**Example:**', '');
    for (const ex of method.jsDoc.examples) {
      parts.push(renderExample(ex), '');
    }
  }

  return joinMdxParts(parts);
}

function renderTabbedInterfacesSection(section, referenceModel, consolidatedCtx = null) {
  const parts = [renderHeading(2, section.title || 'Parameter types'), ''];
  if (section.intro) parts.push(rewriteInternalDocLinks(String(section.intro || ''), consolidatedCtx), '');
  const tabModels = [];
  const tabEntries = [];
  for (const tab of section.tabs || []) {
    const symbols = (tab.symbols || []).map((name) => getSymbol(referenceModel, name)).filter(Boolean);
    if (!symbols.length) continue;
    const label = tab.label || 'Types';
    const tabId = tabIdFor('parameter-types', label);
    tabModels.push({ tab, symbols, label, tabId });
    for (const ifc of symbols) {
      const anchors = [slugifyForAnchor(ifc.qualifiedName || ifc.name)];
      if (symbols.length > 1) anchors.push(iconHeadingAnchorId(ifc.name));
      for (const property of getInterfaceProperties(ifc)) {
        anchors.push(qualifiedMemberAnchor(ifc.qualifiedName || ifc.name, property.name));
      }
      tabEntries.push({ tabId, label, anchors });
    }
  }
  parts.push(renderTabAnchorMap(tabEntries), '');
  parts.push('<Tabs>');
  for (const model of tabModels) {
    const { tab, symbols, label, tabId } = model;
    parts.push(`<Tab title=${jsxStringAttr(label)} id=${jsxStringAttr(tabId)}>`, '');
    if (tab.intro) parts.push(rewriteInternalDocLinks(String(tab.intro || ''), consolidatedCtx), '');
    for (const ifc of symbols) {
      parts.push(renderSingleInterfaceInSection(ifc, symbols.length > 1, consolidatedCtx, { anchorInterface: true }));
    }
    parts.push('</Tab>', '');
  }
  parts.push('</Tabs>', '');
  return joinMdxParts(parts);
}

function renderSingleInterfaceInSection(ifc, showHeading, consolidatedCtx = null, options = {}) {
  const parts = [];
  const interfaceAnchor = slugifyForAnchor(ifc.qualifiedName || ifc.name);
  if (showHeading) {
    parts.push(renderHeading(3, ifc.name, 'fa-duotone fa-sliders', { anchorIds: [interfaceAnchor] }));
  } else if (options.anchorInterface) {
    parts.push(renderAnchor(interfaceAnchor), '');
  }
  if (ifc.jsDoc?.description) parts.push(renderConsolidatedDocText(ifc.jsDoc.description, consolidatedCtx), '');
  const properties = [...getInterfaceProperties(ifc)];
  if (properties.length > 0) {
    parts.push(
      consolidatedCtx?.useParamTable
        ? renderInterfacePropertyTable(properties, consolidatedCtx, {
            ownerQualifiedName: ifc.qualifiedName,
            qualifyAnchors: true,
          })
        : renderPropertyFields(properties, {
            ownerQualifiedName: ifc.qualifiedName,
            qualifyAnchors: true,
          }),
      '',
    );
  }
  for (const method of ifc.members?.methods || []) {
    parts.push(
      renderMethod(
        method,
        { level: showHeading ? 4 : 3, icon: 'fa-duotone fa-function', ownerQualifiedName: ifc.qualifiedName },
        consolidatedCtx,
      ),
    );
  }
  return joinMdxParts(parts);
}

// ---- <ParamField> primitive -----------------------------------------------
//
// Fern's `<ParamField>` renders a styled field block (name + type badge +
// description) that wraps gracefully on long types and long descriptions,
// avoiding the 3-column table's horizontal-scroll problem.
//
// Important: the component's label attribute is `path=` (not `name=`). The
// other documented props are `type`, `required`, `default`, `deprecated`.
// Passing `name=` is silently ignored, which hid every field name in the
// first preview iteration.
//
// Note: `<ResponseField>` has a similar shape but fails to render on
// standalone MDX pages ("Something went wrong!"), so we stick to ParamField
// for every field kind (method params, enum values, properties, accessors).

function renderHeading(level, title, icon, options = {}) {
  const marker = '#'.repeat(level);
  const displayTitle = options.displayTitle || title;
  const defaultAnchorIds = icon ? [slugifyForAnchor(title)] : [];
  // Current Fern supplies the visible method/function title as its heading id.
  // Opt in per page to avoid emitting that same id on a preceding legacy anchor.
  const ids = options.anchorIds === undefined ? defaultAnchorIds : options.anchorIds;
  const headingId = textHeadingAnchorId(displayTitle);
  const anchors = renderAnchors(options.headingProvidesAnchor ? ids.filter((id) => id !== headingId) : ids);
  const heading = icon
    ? `${marker} <Icon icon=${jsxStringAttr(icon)} /> ${displayTitle}`
    : `${marker} ${displayTitle}`;
  return anchors ? `${anchors}\n${heading}` : heading;
}

function renderFieldBlock({
  name,
  type,
  description = '',
  required = false,
  defaultValue,
  modifiers = [],
  anchorIds = [],
}) {
  const attrs = [`path=${jsxStringAttr(name)}`];
  if (type) attrs.push(`type=${jsxStringAttr(type)}`);
  if (required) attrs.push('required');
  if (defaultValue !== undefined && defaultValue !== null && defaultValue !== '') {
    attrs.push(`default=${jsxStringAttr(defaultValue)}`);
  }

  const body = [];
  if (modifiers.length) body.push(`_${modifiers.join(', ')}_`);
  const cleaned = description ? description.trim() : '';
  if (cleaned) body.push(cleaned);

  const anchors = renderAnchors(anchorIds);
  const field = !body.length
    ? `<ParamField ${attrs.join(' ')} />`
    : `<ParamField ${attrs.join(' ')}>\n${body.join('\n\n')}\n</ParamField>`;
  return anchors ? `${anchors}\n${field}` : field;
}

/**
 * Safely emit a JSX string attribute: JSON.stringify escapes backslashes and
 * double quotes, and the result is a JSX-legal quoted string even when the
 * value contains TS syntax like `Array<string>` or `{ [key: string]: any }`.
 */
function jsxStringAttr(value) {
  return JSON.stringify(String(value).replace(/\r\n?/g, '\n')).replace(/\\"/g, '&quot;');
}

// ---- Field-block section builders -----------------------------------------

function namedTypeToken(typeText) {
  let raw = String(typeText || '').trim();
  if (!raw) return null;
  const wrapped = /^(?:Promise|Partial|Readonly|Required)\s*<\s*([\s\S]+)\s*>$/.exec(raw);
  if (wrapped) raw = wrapped[1].trim();
  if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(raw)) return raw;
  return null;
}

function resolveInterfaceByType(typeText) {
  const name = namedTypeToken(typeText);
  if (!name) return null;
  const hit = currentInterfaceMap.get(name);
  return hit?.kind === 'interface' ? hit : null;
}

function interfaceHasIndexSignature(ifc) {
  return getInterfaceFieldsFlat(ifc).some((property) => property.index);
}

function indexSignatureKeyName(property) {
  const match = /^\[([^:\]]+)\s*:/.exec(String(property.name || ''));
  return (match?.[1] || 'key').trim();
}

function renderIndexSignatureExpansion(prefix, ifc) {
  const blocks = [];
  for (const property of getInterfaceFieldsFlat(ifc)) {
    if (!property.index) continue;
    const nestedName = `${prefix}[${indexSignatureKeyName(property)}]`;
    const valueType = sanitizeVendorType(property.type) || property.type;
    blocks.push(
      renderFieldBlock({
        name: nestedName,
        type: valueType,
        description: property.jsDoc?.description ? renderJsDocText(property.jsDoc.description) : '',
        modifiers: ['index signature'],
      }),
    );
    const valueIfc = resolveInterfaceByType(property.type);
    if (!valueIfc) continue;
    for (const field of visibleSymbols(getInterfaceFieldsFlat(valueIfc))) {
      blocks.push(
        renderFieldBlock({
          name: `${nestedName}.${field.name}`,
          type: sanitizeVendorType(field.type) || field.type,
          required: !field.optional,
          description: field.jsDoc?.description ? renderJsDocText(field.jsDoc.description) : '',
          modifiers: field.optional ? ['optional'] : [],
        }),
      );
    }
  }
  return blocks;
}

/**
 * Expand only index-signature interfaces (and one hop into a property typed
 * as one). Avoids dumping every interface used as a method parameter.
 */
function renderTypeShapeExpansion(prefix, typeText) {
  const ifc = resolveInterfaceByType(typeText);
  if (!ifc) return [];
  if (interfaceHasIndexSignature(ifc)) {
    return renderIndexSignatureExpansion(prefix, ifc);
  }
  const blocks = [];
  for (const property of getInterfaceFieldsFlat(ifc)) {
    const nested = resolveInterfaceByType(property.type);
    if (!nested || !interfaceHasIndexSignature(nested)) continue;
    const nestedName = `${prefix}.${property.name}`;
    blocks.push(
      renderFieldBlock({
        name: nestedName,
        type: sanitizeVendorType(property.type) || property.type,
        required: !property.optional,
        description: property.jsDoc?.description ? renderJsDocText(property.jsDoc.description) : '',
        modifiers: property.optional ? ['optional'] : [],
      }),
    );
    blocks.push(...renderIndexSignatureExpansion(nestedName, nested));
  }
  return blocks;
}

function fallbackIndexTypeDescription(jsDocText, typeText) {
  if (jsDocText) return renderJsDocText(jsDocText);
  const ifc = resolveInterfaceByType(typeText);
  if (ifc && interfaceHasIndexSignature(ifc) && ifc.jsDoc?.description) {
    return renderJsDocText(ifc.jsDoc.description);
  }
  return '';
}

function renderParamFields(params, jsDocParams) {
  if (!params.length) return '';
  const blocks = [];
  for (const p of params) {
    const jd = jsDocParams.find((jp) => jp.name === p.name);
    const modifiers = [];
    if (p.rest) modifiers.push('rest parameter');
    blocks.push(
      renderFieldBlock({
        name: p.name,
        type: p.type,
        required: !p.optional && !p.rest,
        defaultValue: p.default,
        description: fallbackIndexTypeDescription(jd?.text, p.type),
        modifiers,
      }),
    );
    blocks.push(...renderTypeShapeExpansion(p.name, p.type));
  }
  return blocks.join('\n\n');
}

function renderPropertyFields(properties, options = {}) {
  const visible = visibleSymbols(properties);
  if (!visible.length) return '';
  return sortByName(visible)
    .map((p) => {
      const modifiers = [];
      if (p.readonly) modifiers.push('readonly');
      if (p.static) modifiers.push('static');
      if (p.optional) modifiers.push('optional');
      if (p.inheritedFrom) modifiers.push(`inherited from ${p.inheritedFrom}`);
      const anchor = options.qualifyAnchors
        ? qualifiedMemberAnchor(options.ownerQualifiedName, p.name)
        : slugifyForAnchor(p.name);
      return renderFieldBlock({
        name: p.name,
        type: p.type,
        description: p.jsDoc?.description ? renderJsDocText(p.jsDoc.description) : '',
        modifiers,
        anchorIds: options.anchors === false ? [] : [anchor],
      });
    })
    .join('\n\n');
}

function renderAccessorFields(accessors, options = {}) {
  if (!accessors.length) return '';
  return sortByName(accessors)
    .map((a) => {
      const anchor = options.qualifyAnchors
        ? qualifiedMemberAnchor(options.ownerQualifiedName, a.name)
        : slugifyForAnchor(a.name);
      return renderFieldBlock({
        name: a.name,
        type: a.type,
        description: a.jsDoc?.description ? renderJsDocText(a.jsDoc.description) : '',
        modifiers: [`${a.accessorKind} accessor`],
        anchorIds: options.anchors === false ? [] : [anchor],
      });
    })
    .join('\n\n');
}

// ---- Enum page ------------------------------------------------------------

function renderEnumPage(en, referenceModel) {
  const values = visibleEnumValues(en);
  const descriptions = referenceModel?.config?.enumValueDescriptions?.[en.qualifiedName || en.name];
  const header = computeHeader(en.jsDoc);
  const subtitle = header.subtitle || `${values.length} values`;
  const parts = [
    frontmatter({ title: en.name, subtitle }),
    '',
    renderDeprecationCallout(en.jsDoc),
    header.bodyIsRedundant ? '' : renderDescription(en.jsDoc),
    '## Values',
    '',
    renderEnumFields(values, null, { ownerQualifiedName: en.qualifiedName, descriptions }),
    '',
    renderExamples(en.jsDoc),
  ];
  return finalizeMdx(joinMdxParts(parts));
}

function renderEnumFields(values, consolidatedCtx = null, options = {}) {
  if (consolidatedCtx?.useParamTable) {
    const lines = ['| Name | Type | Description |', '| --- | --- | --- |'];
    for (const v of values) {
      const desc = normalizeTableDescriptionFromDoc(v.jsDoc?.description || '', consolidatedCtx);
      const valCell = renderTypeName(String(v.value), consolidatedCtx);
      const anchor = options.qualifyAnchors
        ? qualifiedMemberAnchor(options.ownerQualifiedName, v.name)
        : slugifyForAnchor(v.name);
      const anchorHtml = options.anchors === false ? '' : `${renderAnchor(anchor)} `;
      lines.push(`| ${anchorHtml}\`${v.name}\` | ${valCell} | ${desc} |`);
    }
    lines.push('');
    return lines.join('\n');
  }
  return values
    .map((v) =>
      renderFieldBlock({
        name: v.name,
        type: v.value,
        description: renderJsDocText(options.descriptions?.[v.name] ?? v.jsDoc?.description ?? ''),
        anchorIds: options.anchors === false ? [] : [
          options.qualifyAnchors
            ? qualifiedMemberAnchor(options.ownerQualifiedName, v.name)
            : slugifyForAnchor(v.name),
        ],
      }),
    )
    .join('\n\n');
}

// ---- Namespace page -------------------------------------------------------

function renderNamespacePage(ns, referenceModel = null) {
  const { subtitle, bodyIsRedundant } = computeHeader(ns.jsDoc);
  const parts = [
    frontmatter({ title: ns.name, subtitle }),
    '',
    renderDeprecationCallout(ns.jsDoc),
    bodyIsRedundant ? '' : renderDescription(ns.jsDoc),
  ];
  const relatedGuides = referenceModel?.config?.namespaceRelatedGuides?.[ns.qualifiedName || ns.name];
  if (relatedGuides?.length) {
    parts.push(renderRelatedGuides(relatedGuides), '');
  }

  const constants = visibleConstants(ns);
  if (constants.length > 0) {
    parts.push(renderNamespaceConstants(constants));
  }

  const classes = visibleSymbols(ns.classes);
  const enums = visibleSymbols(ns.enums);
  const subNamespaces = visibleSymbols(ns.subNamespaces);
  if (classes.length > 0) {
    parts.push('## Classes', '');
    parts.push(renderSymbolList(classes));
  }
  if (enums.length > 0) {
    parts.push('## Enums', '');
    parts.push(renderSymbolList(enums));
  }
  if (subNamespaces.length > 0) {
    parts.push('## Sub-namespaces', '');
    parts.push(renderSymbolList(subNamespaces));
  }

  if (ns.functions.length > 0) {
    parts.push('## Functions', '');
    for (const fn of sortByName(visibleSymbols(ns.functions))) {
      parts.push(renderFunction(fn));
    }
  }

  if (ns.interfaces.length > 0) {
    parts.push('## Types', '');
    for (const ifc of sortByName(visibleSymbols(ns.interfaces))) {
      parts.push(renderInterface(ifc));
    }
  }

  if (ns.typeAliases.length > 0) {
    parts.push('## Type aliases', '');
    for (const ta of sortByName(visibleSymbols(ns.typeAliases))) {
      parts.push(renderTypeAlias(ta));
    }
  }

  parts.push(renderExamples(ns.jsDoc));
  return finalizeMdx(joinMdxParts(parts));
}

function renderSymbolList(items) {
  return sortByName(items)
    .map((s) => {
      const oneLine = renderSubtitle(s.jsDoc) || '';
      const route = s.slug && s.kind === 'namespace'
        ? namespaceIndexHref(s)
        : s.slug
          ? `/api-reference/voxengine/${s.slug}`
          : '';
      const link = route ? `[${s.name}](${route})` : `\`${s.name}\``;
      return oneLine ? `- ${link} — ${oneLine}` : `- ${link}`;
    })
    .join('\n');
}

function namespaceHasSidebarChildren(ns) {
  const items = [
    ...(ns.classes || []),
    ...(ns.enums || []),
    ...(ns.subNamespaces || []),
  ];
  return items.some((item) => !isDeniedSymbol(item) && !shouldHideVendorMember(item));
}

function namespaceIndexHref(ns) {
  if (!ns?.slug) return '';
  const base = `/api-reference/voxengine/${ns.slug}`;
  return namespaceHasSidebarChildren(ns) ? `${base}/overview` : base;
}

function renderNamespaceConstants(constants) {
  const lines = [
    '## Constants',
    '',
    '| Name | Type | Description |',
    '| --- | --- | --- |',
  ];
  for (const constant of constants) {
    const desc = normalizeTableDescriptionFromDoc(constant.jsDoc?.description || '', null);
    const typeCell = renderTypeName(String(constant.type || ''));
    const anchor = toMemberAnchor(constant.name);
    const nameCell = `${anchor ? `${renderAnchor(anchor)} ` : ''}${renderParameterNameCell(constant.name)}`;
    lines.push(`| ${nameCell} | ${typeCell} | ${desc} |`);
  }
  lines.push('');
  return lines.join('\n');
}

function renderFunction(fn, options = {}, consolidatedCtx = null) {
  const level = options.level || 3;
  const icon = options.icon;
  const useTable = !!consolidatedCtx?.useParamTable;
  const simplifySigs = !!consolidatedCtx?.simplifySignatures;
  const methodPayload =
    consolidatedCtx?.referenceModel && fn.qualifiedName
      ? (consolidatedCtx.referenceModel.methodPayloads?.get(fn.qualifiedName)
        || lookupMethodPayload(consolidatedCtx.referenceModel, fn.parentNamespace, fn.name))
      : null;
  const payloadHint = methodPayload
    ? {
        paramName: methodPayload.paramName,
        description: methodPayload.description,
        docsUrl: methodPayload.docsUrl,
      }
    : null;
  const parts = [
    renderHeading(level, fn.name, icon, {
      displayTitle: options.displayTitle,
      anchorIds: options.anchorIds,
      headingProvidesAnchor: consolidatedCtx?.pageConfig?.componentHeadingAnchors === true,
    }),
    '',
  ];
  parts.push(renderDeprecationCallout(fn.jsDoc));
  if (fn.jsDoc?.description) {
    parts.push(
      consolidatedCtx
        ? renderConsolidatedDocText(fn.jsDoc.description, consolidatedCtx)
        : renderJsDocText(fn.jsDoc.description),
      '',
    );
  }
  const sig = fn.signatures[0];
  const factoryExp = tryBuildFactoryInlineExpansion(fn, sig, consolidatedCtx);
  const sigText =
    factoryExp?.sigText != null
      ? factoryExp.sigText
      : simplifySigs
        ? simplifySignature(sig.text)
        : sig.text;
  parts.push('```ts', sigText, '```', '');
  if (factoryExp?.clarifierLine) parts.push(factoryExp.clarifierLine, '');
  if (useTable) {
    parts.push(
      renderParameterTable(
        sig.params,
        fn.jsDoc?.params || [],
        consolidatedCtx,
        factoryExp?.nested || null,
        payloadHint,
      ),
    );
    parts.push(renderReturnsTable(sig.returnType, fn.jsDoc?.returns, consolidatedCtx));
    if (hasMethodPayloadExamples(methodPayload) && methodPayload.paramName) {
      parts.push(renderMethodPayloadExamplesBlock(methodPayload.paramName, methodPayload), '');
    }
  } else {
    if (sig.params.length > 0) {
      parts.push('**Parameters**', '');
      parts.push(renderParamFields(sig.params, fn.jsDoc?.params || []));
      parts.push('');
    }
    if (fn.jsDoc?.returns) parts.push(`**Returns:** ${renderJsDocText(fn.jsDoc.returns)}`, '');
  }
  return joinMdxParts(parts);
}

function renderInterface(ifc) {
  const parts = [`### ${ifc.name}`, ''];
  if (ifc.extends?.length) parts.push(`*Extends:* ${ifc.extends.map((e) => `\`${e}\``).join(', ')}`, '');
  if (ifc.jsDoc?.description) parts.push(renderJsDocText(ifc.jsDoc.description), '');
  if (ifc.members.properties.length > 0) {
    parts.push(
      renderPropertyFields(ifc.members.properties, {
        ownerQualifiedName: ifc.qualifiedName,
        qualifyAnchors: true,
      }),
    );
    parts.push('');
  }
  if (ifc.inheritedMembers?.properties?.length > 0) {
    parts.push('#### Inherited fields', '');
    parts.push(
      renderPropertyFields(ifc.inheritedMembers.properties, {
        ownerQualifiedName: ifc.qualifiedName,
        qualifyAnchors: true,
      }),
    );
    parts.push('');
  }
  if (ifc.members.methods.length > 0) {
    for (const m of ifc.members.methods) {
      parts.push(renderMethod(m));
    }
  }
  if (ifc.inheritedMembers?.methods?.length > 0) {
    parts.push('#### Inherited methods', '');
    for (const m of ifc.inheritedMembers.methods) {
      parts.push(renderMethod(m));
    }
  }
  return joinMdxParts(parts);
}

function renderTypeAlias(ta, options = {}) {
  const level = options.level || 3;
  const parts = [
    renderHeading(level, ta.name, options.icon, {
      anchorIds: options.anchorIds,
    }),
    '',
  ];
  if (ta.jsDoc?.description) parts.push(renderJsDocText(ta.jsDoc.description), '');
  parts.push('```ts', `type ${ta.name} = ${sanitizeVendorType(ta.definition) || ta.definition}`, '```', '');
  return joinMdxParts(parts);
}

function occupiedGlobalTypeNames(ir) {
  const names = new Set();
  for (const item of [...(ir.classes || []), ...(ir.enums || []), ...(ir.namespaces || [])]) {
    if (item?.name) names.add(item.name);
  }
  return names;
}

function isHiddenGlobalTypeAlias(ta, occupied) {
  if (!ta?.name) return true;
  if (occupied.has(ta.name)) return true;
  if (isDeniedReferenceName(ta.name, ta.qualifiedName)) return true;
  if (ta.name === 'IVRPrompt' || ta.name.startsWith('IVR')) return true;
  return isDeniedSymbol(ta) || shouldHideVendorMember(ta);
}

function renderGlobalsPage(ir, referenceModel = null) {
  const pageCfg = referenceModel?.config?.globalFunctionsPage;
  if (!pageCfg?.slug) return null;

  const occupied = occupiedGlobalTypeNames(ir);
  const functions = sortByName(
    visibleSymbols(ir.functions || []).filter((fn) => !isDeniedReferenceName(fn.name, fn.qualifiedName)),
  );
  const types = sortByName(
    visibleSymbols(ir.typeAliases || []).filter((ta) => !isHiddenGlobalTypeAlias(ta, occupied)),
  );
  if (!functions.length && !types.length) return null;

  const parts = [
    frontmatter({ title: pageCfg.title || 'Scenario globals', subtitle: pageCfg.subtitle }),
    '',
  ];

  if (functions.length) {
    parts.push('## Functions', '');
    for (const fn of functions) {
      parts.push(
        renderFunction(fn, {
          level: 3,
          icon: 'fa-duotone fa-function',
          anchorIds: [toMemberAnchor(fn.name)],
        }),
      );
    }
  }

  if (types.length) {
    parts.push('## Type aliases', '');
    for (const ta of types) {
      parts.push(
        renderTypeAlias(ta, {
          level: 3,
          icon: 'fa-duotone fa-code',
          anchorIds: [toMemberAnchor(ta.name)],
        }),
      );
    }
  }

  return {
    relativePath: `${VOXENGINE_DIR}/${pageCfg.slug || SCENARIO_GLOBALS_SLUG}.mdx`,
    contents: finalizeMdx(joinMdxParts(parts)),
  };
}

function sortByName(items) {
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// Navigation fragment (docs.yml section for VoxEngine)
// ---------------------------------------------------------------------------

/**
 * Build the docs.yml navigation object for the VoxEngine tree.
 *
 * Structure:
 *   section: VoxEngine
 *   slug: voxengine
 *   contents:
 *     - page: Overview
 *       path: docs/pages/api-reference/voxengine/overview.mdx
 *     - page: ACDRequest
 *       path: ...
 *     - section: AI
 *       slug: ai
 *       contents:
 *         - page: Overview
 *           path: ...
 *         - page: DialogflowInstance
 *           path: ...
 */
function buildNavigation(ir) {
  const contents = [];

  // Overview is hand-written - assume it already exists.
  contents.push({
    page: 'Overview',
    path: 'docs/pages/api-reference/voxengine/overview.mdx',
  });

  // Combine classes + enums + namespaces, sort alphabetically by name.
  const topItems = [
    ...ir.classes.map((c) => ({ kind: 'class', ir: c })),
    ...ir.enums.map((e) => ({ kind: 'enum', ir: e })),
    ...ir.namespaces.map((n) => ({ kind: 'namespace', ir: n })),
  ].sort((a, b) => a.ir.name.localeCompare(b.ir.name));

  for (const { kind, ir: node } of topItems) {
    if (isDeniedSymbol(node)) continue;
    if (kind === 'namespace') {
      contents.push(buildNamespaceNavNode(node));
    } else {
      contents.push({
        page: node.name,
        path: `docs/pages/api-reference/voxengine/${node.slug}.mdx`,
      });
    }
  }

  return {
    section: 'VoxEngine',
    slug: 'voxengine',
    contents,
  };
}

function buildNamespaceNavNode(ns) {
  const items = [
    ...ns.classes.map((c) => ({ kind: 'class', ir: c })),
    ...ns.enums.map((e) => ({ kind: 'enum', ir: e })),
    ...ns.subNamespaces.map((n) => ({ kind: 'namespace', ir: n })),
  ]
    .filter(({ ir: node }) => !isDeniedSymbol(node))
    .sort((a, b) => a.ir.name.localeCompare(b.ir.name));

  const childNodes = items.map(({ kind, ir: node }) =>
    kind === 'namespace'
      ? buildNamespaceNavNode(node)
      : {
          page: node.name,
          path: `docs/pages/api-reference/voxengine/${node.slug}.mdx`,
        },
  );

  if (childNodes.length === 0) {
    return {
      page: ns.name,
      path: `docs/pages/api-reference/voxengine/${ns.slug}/index.mdx`,
      slug: ns.slug.split('/').pop(),
    };
  }

  return {
    section: ns.name,
    slug: ns.slug.split('/').pop(),
    contents: [
      {
        page: 'Overview',
        path: `docs/pages/api-reference/voxengine/${ns.slug}/index.mdx`,
      },
      ...childNodes,
    ],
  };
}
