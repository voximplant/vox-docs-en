/**
 * International-docs vendor filter shared by the VoxEngine and Management API
 * generators. Hide matching surfaces; fail validation when a new match is not
 * in `reviewed_hidden`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const INT_VENDOR_FILTER_PATH = path.join(__dirname, 'int-vendor-filter.yml');

let cached = null;

export function loadIntVendorFilter(filePath = INT_VENDOR_FILTER_PATH) {
  if (cached && filePath === INT_VENDOR_FILTER_PATH) return cached;
  const config = YAML.parse(fs.readFileSync(filePath, 'utf-8')) || {};
  const patterns = (config.patterns || []).map((item) => String(item || '').trim()).filter(Boolean);
  const reviewedHidden = new Set(
    (config.reviewed_hidden || []).map((item) => String(item || '').trim().toLowerCase()).filter(Boolean),
  );
  const compiled = patterns.map((pattern) => ({
    pattern,
    collapsed: collapseForMatch(pattern),
  }));
  const loaded = { patterns, reviewedHidden, compiled };
  if (filePath === INT_VENDOR_FILTER_PATH) cached = loaded;
  return loaded;
}

function tokensOf(value) {
  return String(value || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function tokenWindows(tokens) {
  const windows = new Set();
  for (let i = 0; i < tokens.length; i++) {
    let acc = '';
    for (let j = i; j < tokens.length; j++) {
      acc += tokens[j];
      windows.add(acc);
    }
  }
  return windows;
}

function collapseForMatch(value) {
  return tokensOf(value).join('');
}

let documentRegexes = null;

function getDocumentRegexes(filter) {
  if (documentRegexes && filter === loadIntVendorFilter()) return documentRegexes;
  const regexes = filter.patterns.map((pattern) => {
    const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (pattern.length >= 6 || pattern.includes('-')) {
      return new RegExp(escaped, 'i');
    }
    return new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, 'i');
  });
  if (filter === loadIntVendorFilter()) documentRegexes = regexes;
  return regexes;
}

export function documentMentionsVendor(text, filter = loadIntVendorFilter()) {
  const hay = String(text || '');
  if (!hay) return false;
  return getDocumentRegexes(filter).some((re) => re.test(hay));
}

export function matchesVendorPattern(text, filter = loadIntVendorFilter()) {
  const tokens = tokensOf(text);
  if (!tokens.length) return false;
  const windows = tokenWindows(tokens);
  return filter.compiled.some((entry) => {
    if (!entry.collapsed) return false;
    if (windows.has(entry.collapsed)) return true;
    return tokens.some((token) => token.startsWith(entry.collapsed));
  });
}

export function isReviewedHidden(id, filter = loadIntVendorFilter()) {
  const raw = String(id || '').trim();
  if (!raw) return false;
  if (filter.reviewedHidden.has(raw.toLowerCase())) return true;
  return raw.split(/[./_]/).some((segment) => filter.reviewedHidden.has(segment.toLowerCase()));
}

export function isVendorDeniedName(name, qualifiedName = '') {
  return matchesVendorPattern(name) || matchesVendorPattern(qualifiedName);
}

export function isVendorDeniedSymbol(symbol) {
  if (!symbol) return false;
  return isVendorDeniedName(symbol.name, symbol.qualifiedName || '');
}

function extractAvailableProviders(description) {
  const match = /\*Available for providers:\s*([^*]+)\.\*/i.exec(String(description || ''));
  if (!match) return null;
  return splitProviderList(match[1]);
}

function splitProviderList(list) {
  return String(list || '')
    .split(',')
    .map((item) => item.replace(/\.$/, '').trim())
    .filter(Boolean);
}

export function shouldHideVendorMember(member) {
  if (!member) return false;
  if (matchesVendorPattern(member.name) || matchesVendorPattern(member.value || '')) return true;
  const providers = extractAvailableProviders(member.jsDoc?.description || member.description || '');
  return Boolean(providers?.length && providers.every((provider) => matchesVendorPattern(provider)));
}

const RUSSIA_SPECIFIC_EXAMPLE = /79263332211|Russia Mobile|INTERNAL_RF_PASSPORT|internal_rf_passport|Россия|УФМС|Russian phone numbers|Russian regions/i;

export function isRussiaSpecificApiExample(example) {
  const blob = JSON.stringify(example ?? '');
  if (RUSSIA_SPECIFIC_EXAMPLE.test(blob)) return true;
  if (/"phone_country_code"\s*:\s*"RU"/.test(blob)) return true;
  if (/"required_verification"\s*:\s*"RU"/.test(blob) && /phone_region_name/.test(blob)) return true;
  return false;
}

function isRussiaSpecificExampleItem(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const name = String(item.subscription_template_name || item.price_group_name || '');
  if (/^Phone RU\b|Russia Mobile/i.test(name)) return true;
  if (item.phone_country_code === 'RU') return true;
  if (typeof item.phone_number === 'string' && /^7\d{10}$/.test(item.phone_number)) return true;
  if (item.internal_rf_passport) return true;
  if (item.identification_document_type === 'INTERNAL_RF_PASSPORT') return true;
  if (item.owner_identification_document_type === 'INTERNAL_RF_PASSPORT') return true;
  if (item.phone_region_name && /^(Moscow|Novosibirsk)$/.test(item.phone_region_name)) return true;
  return false;
}

export function omitVendorKeyedFields(value, filter = loadIntVendorFilter()) {
  if (Array.isArray(value)) return value.map((item) => omitVendorKeyedFields(item, filter));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (matchesVendorPattern(key, filter)) continue;
      const next = omitVendorKeyedFields(child, filter);
      if (next !== undefined) out[key] = next;
    }
    return out;
  }
  return value;
}

export function pruneRussiaSpecificExampleValue(value) {
  if (Array.isArray(value)) {
    return value
      .map(pruneRussiaSpecificExampleValue)
      .filter((item) => item !== undefined && !isRussiaSpecificExampleItem(item));
  }
  if (value && typeof value === 'object') {
    if (isRussiaSpecificExampleItem(value)) return undefined;
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      const next = pruneRussiaSpecificExampleValue(child);
      if (next !== undefined) out[key] = next;
    }
    return out;
  }
  return value;
}

export function sanitizeVendorText(raw, filter = loadIntVendorFilter()) {
  if (!raw) return raw;
  let text = String(raw);
  text = text.replace(/\bUSD, EUR or RUB\b/g, 'USD or EUR');
  text = text.replace(/\b(?:rub_card_periodic_payment|rub_card_overrun_payment|rub_card_payment|robokassa_payment)\b,?\s*/g, '');
  text = text.replace(/\s*Example:\s*Russia Mobile/gi, '');
  text = text.replace(/,?\s*Phone RU 495/gi, '');
  text = text.replace(/,?\s*MOSCOW495/g, '');
  text = text.replace(/\s*Currently, the only possible value for this field is `RU` \(Russia\)/gi, '');
  text = text.replace(/\s*Available only for RU accounts\./gi, '');

  text = text.replace(/<li\b[^>]*>[\s\S]*?<\/li>/gi, (item) => (matchesVendorPattern(item, filter) ? '' : item));

  text = text.replace(/\*Available for providers:\s*([^*]+)\.\*/gi, (full, list) => {
    const kept = splitProviderList(list).filter((provider) => !matchesVendorPattern(provider, filter));
    if (!kept.length) return '';
    return `*Available for providers: ${kept.join(', ')}.*`;
  });

  text = text.replace(/\*?NOTE:[^*]*?(?:SaluteSpeech|T-Bank|Yandex|GigaASR)[^*]*\*?/gi, '');
  text = text.replace(/Note that the T-Bank VoiceKit[\s\S]*?(?:language|RUSSIAN_RU)[^.]*\./gi, '');
  text = text.replace(/For Yandex[^.]*(?:\.|$)/gi, '');
  text = text.replace(/If you have a custom Yandex[^.]*(?:\.|$)/gi, '');
  text = text.replace(/https?:\/\/yandex\.cloud[^)\s]*/gi, '');
  text = text.replace(/\/(?:docs\/references\/voxengine\/)?voicelist\/yandex[^)\s]*/gi, '/api-reference/voxengine/voice-list');

  text = text.replace(/\b[A-Z][A-Z0-9_]{2,}\b/g, (code) => (matchesVendorPattern(code, filter) ? '' : code));
  text = text.replace(/,\s*,+/g, ',');
  text = text.replace(/(\bare)\s*,\s*/gi, '$1 ');
  text = text.replace(/,\s+(?=[.]|$)/g, '');
  text = text.replace(/:\s+,/g, ': ');
  text = text.replace(/\s+,/g, ',');

  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
}

export function sanitizeVendorType(type, filter = loadIntVendorFilter()) {
  if (!type) return type;
  const raw = String(type);
  const parts = raw.split(/\s*\|\s*/).map((part) => part.trim()).filter(Boolean);
  const kept = parts.filter((part) => !matchesVendorPattern(part, filter));
  return kept.join(' | ');
}

export function sanitizeVendorData(value, filter = loadIntVendorFilter()) {
  if (value == null) return value;
  if (typeof value === 'string') {
    if (/^[A-Z][A-Z0-9_]*$/.test(value) && matchesVendorPattern(value, filter)) return undefined;
    return sanitizeVendorText(value, filter);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeVendorData(item, filter)).filter((item) => item !== undefined);
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      const next = sanitizeVendorData(child, filter);
      if (next !== undefined) out[key] = next;
    }
    return out;
  }
  return value;
}

function considerHit(hits, id, haystacks, filter) {
  const key = String(id || '').trim();
  if (!key) return;
  const blob = [key, ...(haystacks || [])].filter(Boolean).join('\n');
  if (!matchesVendorPattern(blob, filter)) return;
  hits.push(key);
}

function walkNamespace(ns, hits, filter) {
  const qn = ns.qualifiedName || ns.name;
  considerHit(hits, qn, [ns.name], filter);
  for (const cls of [...(ns.classes || []), ...(ns.privateClasses || [])]) {
    considerHit(hits, cls.qualifiedName || cls.name, [cls.name], filter);
  }
  for (const en of ns.enums || []) {
    considerHit(hits, en.qualifiedName || en.name, [en.name], filter);
    for (const value of en.values || []) {
      considerHit(
        hits,
        `${en.qualifiedName || en.name}.${value.name}`,
        [value.name, value.value],
        filter,
      );
    }
  }
  for (const ifc of [...(ns.interfaces || []), ...(ns.privateInterfaces || [])]) {
    considerHit(hits, ifc.qualifiedName || ifc.name, [ifc.name], filter);
    for (const property of [...(ifc.members?.properties || []), ...(ifc.inheritedMembers?.properties || [])]) {
      considerHit(
        hits,
        `${ifc.qualifiedName || ifc.name}.${property.name}`,
        [property.name],
        filter,
      );
    }
  }
  for (const fn of ns.functions || []) {
    considerHit(hits, fn.qualifiedName || fn.name, [fn.name], filter);
  }
  for (const ta of ns.typeAliases || []) {
    considerHit(hits, ta.qualifiedName || ta.name, [ta.name], filter);
  }
  for (const constant of ns.constants || []) {
    considerHit(
      hits,
      constant.qualifiedName || constant.name,
      [constant.name, constant.type],
      filter,
    );
  }
  for (const sub of ns.subNamespaces || []) walkNamespace(sub, hits, filter);
}

export function collectVendorHitsFromIr(ir, filter = loadIntVendorFilter()) {
  const hits = [];
  for (const cls of [...(ir.classes || []), ...(ir.privateClasses || [])]) {
    considerHit(hits, cls.qualifiedName || cls.name, [cls.name], filter);
  }
  for (const en of ir.enums || []) {
    considerHit(hits, en.qualifiedName || en.name, [en.name], filter);
    for (const value of en.values || []) {
      considerHit(hits, `${en.qualifiedName || en.name}.${value.name}`, [value.name, value.value], filter);
    }
  }
  for (const ifc of [...(ir.interfaces || []), ...(ir.privateInterfaces || [])]) {
    considerHit(hits, ifc.qualifiedName || ifc.name, [ifc.name], filter);
    for (const property of [...(ifc.members?.properties || []), ...(ifc.inheritedMembers?.properties || [])]) {
      considerHit(
        hits,
        `${ifc.qualifiedName || ifc.name}.${property.name}`,
        [property.name],
        filter,
      );
    }
  }
  for (const fn of ir.functions || []) {
    considerHit(hits, fn.qualifiedName || fn.name, [fn.name], filter);
  }
  for (const ta of ir.typeAliases || []) {
    considerHit(hits, ta.qualifiedName || ta.name, [ta.name], filter);
  }
  for (const ns of ir.namespaces || []) walkNamespace(ns, hits, filter);
  return [...new Set(hits)];
}

export function findUnreviewedVendorHits(ids, filter = loadIntVendorFilter()) {
  return [...new Set(ids)].filter((id) => !isReviewedHidden(id, filter)).sort((a, b) => a.localeCompare(b));
}

export function collectUnreviewedVendorHitsFromIr(ir, filter = loadIntVendorFilter()) {
  return findUnreviewedVendorHits(collectVendorHitsFromIr(ir, filter), filter);
}

const RESOURCE_CODE_RE = /\b[A-Z][A-Z0-9_]{2,}\b/g;

export function collectVendorHitsFromManagementInput(input, filter = loadIntVendorFilter()) {
  const hits = [];

  function walk(value) {
    if (!value) return;
    if (typeof value === 'string') {
      RESOURCE_CODE_RE.lastIndex = 0;
      let match;
      let foundCode = false;
      while ((match = RESOURCE_CODE_RE.exec(value))) {
        if (matchesVendorPattern(match[0], filter)) {
          hits.push(match[0]);
          foundCode = true;
        }
      }
      if (!foundCode && matchesVendorPattern(value, filter)) {
        for (const entry of filter.compiled) {
          if (entry.collapsed && tokenWindows(tokensOf(value)).has(entry.collapsed)) {
            hits.push(entry.pattern);
          }
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (typeof value === 'object') {
      for (const child of Object.values(value)) walk(child);
    }
  }

  walk(input);
  return [...new Set(hits)];
}

export function collectUnreviewedVendorHitsFromManagementInput(input, filter = loadIntVendorFilter()) {
  return findUnreviewedVendorHits(collectVendorHitsFromManagementInput(input, filter), filter);
}

export function formatUnreviewedVendorError(hits, sourceLabel) {
  return (
    `Unreviewed INT-vendor surface in ${sourceLabel}: ${hits.join(', ')}. ` +
    'Add each id to scripts/shared/int-vendor-filter.yml `reviewed_hidden` ' +
    '(to keep hiding it) or `patterns` allowlist via a false-positive review.'
  );
}
