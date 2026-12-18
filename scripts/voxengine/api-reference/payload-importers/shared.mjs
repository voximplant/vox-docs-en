/**
 * Shared helpers for VoxEngine API reference payload importers.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const IMPORTERS_ROOT = __dirname;
export const CACHE_DIR = path.join(IMPORTERS_ROOT, '.cache');
export const API_REFERENCE_ROOT = path.resolve(IMPORTERS_ROOT, '..');
export const REPO_ROOT = path.resolve(IMPORTERS_ROOT, '../../../..');
export const CONFIG_PATH = path.join(API_REFERENCE_ROOT, 'voxengine-reference.config.yml');
export const PROVIDER_PAYLOADS_DIR = path.join(API_REFERENCE_ROOT, 'provider-payloads');

export function ensureCacheDir() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}

export function stripQuotes(value) {
  return String(value || '').replace(/^['"]|['"]$/g, '');
}

/**
 * Collect enum string values from IR (same idea as test-provider-payloads.mjs).
 */
export function collectEnumValues(ir) {
  const values = new Map();

  function addEnum(en) {
    for (const value of en.values || []) {
      values.set(stripQuotes(value.value), {
        enumName: en.qualifiedName,
        valueName: value.name,
      });
    }
  }

  function walkNamespace(ns) {
    ns.enums?.forEach(addEnum);
    ns.subNamespaces?.forEach(walkNamespace);
  }

  ir.enums?.forEach(addEnum);
  ir.namespaces?.forEach(walkNamespace);
  return values;
}

export function collectEnumPublicKeys(ir) {
  const keys = new Map();

  function addEnum(en) {
    for (const value of en.values || []) {
      const publicKey = `${en.qualifiedName}.${value.name}`;
      keys.set(publicKey, { enumName: en.qualifiedName, valueName: value.name, rawValue: stripQuotes(value.value) });
      if (en.parentNamespace && en.name?.endsWith('Events')) {
        const surface = en.name.replace(/Events$/, '');
        keys.set(`${en.parentNamespace}.${surface}.${value.name}`, {
          enumName: en.qualifiedName,
          valueName: value.name,
          rawValue: stripQuotes(value.value),
        });
      }
    }
  }

  function walkNamespace(ns) {
    ns.enums?.forEach(addEnum);
    ns.subNamespaces?.forEach(walkNamespace);
  }

  ir.enums?.forEach(addEnum);
  ir.namespaces?.forEach(walkNamespace);
  return keys;
}

export function hasExactEnumPublicKey(enumKeys, publicKey) {
  const hit = enumKeys.get(publicKey);
  return Boolean(hit && hit.rawValue === publicKey);
}

/**
 * conversation.item.foo_bar -> ConversationItemFooBar
 */
export function partnerEventTypeToPascalName(partnerType) {
  if (!partnerType || typeof partnerType !== 'string') return '';
  return partnerType
    .split('.')
    .map((segment) =>
      segment
        .split('_')
        .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(''),
    )
    .join('');
}

export function grokVoiceAgentEnumKey(partnerType) {
  const tail = partnerEventTypeToPascalName(partnerType);
  return tail ? `XAI.VoiceAgentAPI.${tail}` : '';
}

export function openAiRealtimeEnumKey(partnerType) {
  const tail = partnerEventTypeToPascalName(partnerType);
  return tail ? `OpenAI.RealtimeAPI.${tail}` : '';
}

export function deepgramVoiceAgentEnumKey(messageName) {
  const tail = String(messageName || '').replace(/^AgentV1/, '');
  return tail ? `Deepgram.VoiceAgent.${tail}` : '';
}

export function elevenLabsAgentEnumKey(eventType) {
  const aliases = {
    audio: 'Audio',
    agent_response: 'AgentResponse',
    agent_response_correction: 'AgentResponseCorrection',
    agent_chat_response_part: 'AgentChatResponsePart',
    interruption: 'Interruption',
    user_transcript: 'UserTranscript',
    tentative_user_transcript: 'TentativeUserTranscript',
    conversation_initiation_metadata: 'ConversationInitiationMetadata',
    client_tool_call: 'ClientToolCall',
    agent_tool_request: 'AgentToolRequest',
    agent_tool_response: 'AgentToolResponse',
    mcp_tool_call: 'MCPToolCall',
    mcp_connection_status: 'MCPConnectionStatus',
    vad_score: 'VADScore',
    ping: 'Ping',
    asr_initiation_metadata: 'ASRInitiationMetadata',
    error: 'Error',
  };
  const tail = aliases[eventType] || partnerEventTypeToPascalName(String(eventType || '').replace(/_/g, '.'));
  return tail ? `ElevenLabs.Agents.${tail}` : '';
}

export async function fetchTextCached(url, cacheBasename) {
  ensureCacheDir();
  const cachePath = path.join(CACHE_DIR, `${cacheBasename}-${todayStamp()}.raw`);
  if (fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath, 'utf-8');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let res;
  try {
    res = await fetch(url, {
      signal: controller.signal,
      headers: { 'user-agent': 'voxengine-payload-importer/1.0' },
    });
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    throw new Error(`GET ${url} failed: HTTP ${res.status}`);
  }
  const text = await res.text();
  fs.writeFileSync(cachePath, text, 'utf-8');
  return text;
}

export async function fetchJsonCached(url, cacheBasename) {
  const text = await fetchTextCached(url, cacheBasename);
  return JSON.parse(text);
}

export function parseImporterArgs(argv) {
  const args = {
    apply: false,
    dryRun: false,
    check: false,
    source: 'remote',
    out: null,
  };
  for (const arg of argv) {
    if (arg === '--apply') args.apply = true;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--check') args.check = true;
    else if (arg.startsWith('--source=')) args.source = arg.slice('--source='.length);
    else if (arg.startsWith('--out=')) args.out = arg.slice('--out='.length);
  }
  return args;
}

/**
 * Flatten JSON-schema properties into { name, type, description } list.
 */
export function schemaPropsToFields(schema, max = 18) {
  if (!schema || typeof schema !== 'object') return [];
  const out = [];
  collectSchemaFields(schema, '', out, max, new Set());
  if (out.length === 0) {
    return [{ name: 'type', type: 'string', description: 'Event type identifier.' }];
  }
  return out;
}

function collectSchemaFields(schema, prefix, out, max, seen) {
  if (!schema || typeof schema !== 'object' || out.length >= max) return;
  if (seen.has(schema)) return;
  seen.add(schema);

  const props = schema.properties;
  if (!props || typeof props !== 'object') return;
  const required = new Set(schema.required || []);
  for (const [name, sub] of Object.entries(props)) {
    if (out.length >= max) break;
    const fieldName = prefix ? `${prefix}.${name}` : name;
    out.push({
      name: fieldName,
      type: schemaTypeToString(sub),
      optional: !required.has(name),
      description: schemaDescription(sub, required.has(name)),
    });
    const nestedProps = sub?.properties || sub?.items?.properties;
    if (nestedProps && out.length < max) {
      collectSchemaFields(sub.items?.properties ? sub.items : sub, fieldName, out, max, seen);
    }
  }
}

export function schemaTypeToString(schema) {
  if (!schema || typeof schema !== 'object') return 'unknown';
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (Array.isArray(schema.enum)) {
    return schema.enum.length <= 4
      ? schema.enum.map((value) => JSON.stringify(value)).join(' | ')
      : `enum(${schema.enum.slice(0, 4).join(',')},...)`;
  }
  if (Array.isArray(schema.type)) return schema.type.join(' | ');
  if (schema.type === 'array') return `${schemaTypeToString(schema.items || {})}[]`;
  if (schema.oneOf || schema.anyOf) {
    const variants = schema.oneOf || schema.anyOf;
    return variants.slice(0, 4).map(schemaTypeToString).join(' | ') || 'object';
  }
  if (schema.allOf) return schema.allOf.slice(0, 4).map(schemaTypeToString).join(' & ') || 'object';
  return schema.type || (schema.properties ? 'object' : 'unknown');
}

function schemaDescription(schema, required) {
  const desc = schema?.description || schema?.title || '';
  const suffix = required ? '' : ' Optional.';
  return `${String(desc || 'Provider-defined field.').trim()}${suffix}`.trim();
}

export function defaultSourceChecks(partnerType, fieldNames) {
  const checks = [partnerType];
  for (const n of fieldNames.slice(0, 4)) {
    if (n && n !== 'type') checks.push(n);
  }
  return [...new Set(checks)].slice(0, 5);
}

export function docsAnchorXai(partnerType) {
  return `https://docs.x.ai/developers/rest-api-reference/inference/voice#${partnerType}`;
}

export function defaultDocsUrl(url, anchor) {
  if (!anchor) return url;
  return `${url}#${String(anchor).replace(/^#/, '')}`;
}

export function payloadEntriesToObject(entries) {
  const root = {};
  for (const entry of entries) {
    root[entry.voxKey] = payloadEntryValue(entry);
  }
  return root;
}

export function methodEntriesToObject(entries) {
  const root = {};
  for (const entry of entries) {
    root[entry.methodFqn] = {
      paramName: entry.paramName,
      docsUrl: entry.docsUrl,
      description: entry.description,
      sourceChecks: entry.sourceChecks || [],
      example: entry.example,
    };
  }
  return root;
}

export function payloadEntryValue(entry) {
  const value = {
    partnerEvent: entry.partnerEvent,
    docsUrl: entry.docsUrl,
    description: entry.description,
    sourceChecks: entry.sourceChecks || [],
    fields: entry.fields || [],
    example: entry.example || { type: entry.partnerEvent },
  };
  if (entry.sourceCheckUrl) value.sourceCheckUrl = entry.sourceCheckUrl;
  return value;
}

export function writeProposedYaml(filePath, entries, methodEntries = []) {
  ensureDir(path.dirname(filePath));
  const doc = {};
  if (entries.length) doc.providerPayloads = payloadEntriesToObject(entries);
  if (methodEntries.length) doc.methodPayloads = methodEntriesToObject(methodEntries);
  fs.writeFileSync(filePath, `${YAML.stringify(doc, { lineWidth: 120 }).trimEnd()}\n`, 'utf-8');
}

export function writeReport(filePath, report) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, `${JSON.stringify(report, null, 2)}\n`, 'utf-8');
}

export function applyProviderFile(providerId, entries, methodEntries = [], metadata = {}) {
  ensureDir(PROVIDER_PAYLOADS_DIR);
  const filePath = path.join(PROVIDER_PAYLOADS_DIR, `${providerId}.yml`);
  const providerPayloads = payloadEntriesToObject(entries);
  const methodPayloads = methodEntriesToObject(methodEntries);
  const next = {
    source: {
      provider: providerId,
      updated: todayStamp(),
      ...metadata,
    },
    providerPayloads,
  };
  if (Object.keys(methodPayloads).length > 0) next.methodPayloads = methodPayloads;
  fs.writeFileSync(filePath, `${YAML.stringify(next, { lineWidth: 120 }).trimEnd()}\n`, 'utf-8');
  return filePath;
}

export function summarizeRun(provider, source, mapped, unmapped, extra = {}) {
  return {
    provider,
    source,
    generatedAt: new Date().toISOString(),
    mapped: mapped.length,
    unmapped: unmapped.length,
    unmappedSample: unmapped.slice(0, 20),
    ...extra,
  };
}
