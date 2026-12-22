import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

import { rewriteLegacyVoximplantDocLinks } from '../../shared/legacy-doc-links.mjs';
import {
  isRussiaSpecificApiExample,
  matchesVendorPattern,
  omitVendorKeyedFields,
  pruneRussiaSpecificExampleValue,
  sanitizeVendorData,
  sanitizeVendorText,
} from '../../shared/int-vendor-filter.mjs';

export const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');
export const SCRIPT_ROOT = path.resolve(__dirname, '..');
export const LEGACY_INPUT_PATH = path.join(SCRIPT_ROOT, 'legacy/input.json');
export const OVERRIDES_PATH = path.join(SCRIPT_ROOT, 'management-api-overrides.yml');
export const OPENAPI_OUT = path.join(REPO_ROOT, 'fern/apis/management-api/openapi.yml');
export const ERRORS_OUT = path.join(
  REPO_ROOT,
  'fern/docs/pages/api-reference/management-api/errors.mdx',
);

const API_BASE_URL = 'https://api.voximplant.com/platform_api';
const FILE_UPLOAD_TYPES = new Set(['file', 'application/octet-stream']);
const MANAGEMENT_REFERENCE_BASE = '/api-reference/management-api/reference';
const METHOD_SLUG_OVERRIDES = new Map([
  ['A2PGetSmsHistory', 'a2p-get-sms-history'],
  ['A2PSendSms', 'a2p-send-sms'],
]);
const METHOD_OPERATION_ID_OVERRIDES = new Map([
  ['A2PGetSmsHistory', 'a2p-get-sms-history'],
  ['A2PSendSms', 'a2p-send-sms'],
]);

export function isPublic(item) {
  return !item?.hidden && !item?.api_ignore;
}

export function loadLegacyInput(filePath = LEGACY_INPUT_PATH) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

export function loadOverrides(filePath = OVERRIDES_PATH) {
  return YAML.parse(fs.readFileSync(filePath, 'utf-8')) || {};
}

export function groupToTagId(group) {
  return String(group || 'default')
    .replace(/^Managing\s+/i, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'default';
}

function groupToDisplayName(group) {
  return String(group || 'Default').replace(/^Managing\s+/i, '').trim();
}

function methodUrl(methodName, group) {
  return `${MANAGEMENT_REFERENCE_BASE}/${groupToTagId(group)}/${methodSlug(methodName)}`;
}

function rewriteLegacyLinks(raw) {
  return rewriteLegacyVoximplantDocLinks(String(raw || ''))
    .replace(
      /<a href=(["'])\/api-reference\/management-api\/(?:reference\/)?structure\/callsessioninfotype#records\1>CallSessionInfoType\.records<\/a>/gi,
      `<a href="${MANAGEMENT_REFERENCE_BASE}/history/get-call-history#response">GetCallHistory</a>`,
    )
    .replace(
      /\/docs\/getting-started\/basic-concepts\/management-api#service-account-roles/gi,
      '/platform/management-api/overview#service-account-roles',
    )
    .replace(/https:\/\/voximplant\.com\/docs\/references\/httpapi\/([^'"<)\s]+)#([^'"<)\s]+)/gi, (_m, group, anchor) => {
      return `${MANAGEMENT_REFERENCE_BASE}/${normaliseLegacyGroupSegment(group)}/${methodSlug(anchor)}`;
    })
    .replace(/https:\/\/voximplant\.com\/docs\/references\/httpapi\/([^'"<)\s]+)/gi, (_m, group) => {
      return `${MANAGEMENT_REFERENCE_BASE}/${normaliseLegacyGroupSegment(group)}`;
    })
    .replace(/\/docs\/references\/httpapi\/([^'"<)\s]+)#([^'"<)\s]+)/gi, (_m, group, anchor) => {
      return `${MANAGEMENT_REFERENCE_BASE}/${normaliseLegacyGroupSegment(group)}/${methodSlug(anchor)}`;
    })
    .replace(/\/docs\/references\/httpapi\/([^'"<)\s]+)/gi, (_m, group) => {
      return `${MANAGEMENT_REFERENCE_BASE}/${normaliseLegacyGroupSegment(group)}`;
    })
    .replace(/\/docs\/references\/httpapi\b/gi, MANAGEMENT_REFERENCE_BASE)
    .replace(/\/docs\/guides\/managementapi\/authorization/gi, '/api-reference/management-api/authorization')
    .replace(/\/docs\/guides\/management-api\/authorization/gi, '/api-reference/management-api/authorization')
    .replace(/https:\/\/voximplant\.com\/docs\/guides\/managementapi\/authorization/gi, '/api-reference/management-api/authorization')
    .replace(/https:\/\/voximplant\.com\/docs\/guides\/management-api\/authorization/gi, '/api-reference/management-api/authorization');
}

function normaliseLegacyGroupSegment(group) {
  return String(group || '')
    .replace(/^managing[_-]?/i, '')
    .replace(/_/g, '-')
    .toLowerCase();
}

function methodSlug(methodName) {
  const raw = String(methodName || '');
  const override = METHOD_SLUG_OVERRIDES.get(raw);
  if (override) return override;
  return raw.toLowerCase();
}

export function normaliseDescription(raw) {
  if (!raw) return undefined;
  const normalized = rewriteLegacyLinks(sanitizeVendorText(raw))
    .replace(/<br\s*\/?>/gi, '\n\n')
    .replace(/<\/?b>/gi, '**')
    .replace(/<strong>([\s\S]*?)<\/strong>/gi, '**$1**')
    .replace(/<\/?p>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return normalized || undefined;
}

function deepClone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function schemaForRef(refName) {
  return { $ref: `#/components/schemas/${refName}` };
}

function arrayOf(schema) {
  return { type: 'array', items: schema };
}

function schemaFromOverride(def) {
  if (!def) return undefined;
  if (def.ref) return schemaForRef(def.ref);
  if (def.itemsRef) return arrayOf(schemaForRef(def.itemsRef));
  if (def.items) return arrayOf(schemaFromOverride(def.items));
  if (def.anyOf) return { anyOf: def.anyOf.map(schemaFromOverride) };
  if (def.type === 'object') {
    return {
      type: 'object',
      ...(def.additionalProperties !== undefined ? { additionalProperties: def.additionalProperties } : {}),
      ...(def.properties
        ? {
            properties: Object.fromEntries(
              Object.entries(def.properties).map(([name, child]) => [name, schemaFromOverride(child)]),
            ),
          }
        : {}),
    };
  }
  if (def.type === 'array') return arrayOf(def.items ? schemaFromOverride(def.items) : {});
  if (def.type) {
    const schema = { type: def.type };
    if (def.minimum !== undefined) schema.minimum = def.minimum;
    if (def.maximum !== undefined) schema.maximum = def.maximum;
    if (def.default !== undefined) schema.default = def.default;
    if (def.pattern !== undefined) schema.pattern = def.pattern;
    if (def.maxLength !== undefined) schema.maxLength = def.maxLength;
    return schema;
  }
  return deepClone(def);
}

function typeOverrideKey(kind, owner, field) {
  return field ? `${kind}.${owner}.${field}` : `${kind}.${owner}`;
}

function getTypeOverride(overrides, kind, owner, field) {
  const key = typeOverrideKey(kind, owner, field);
  return overrides.schemaOverrides?.[key] || null;
}

function voxTypeToSchema(voxType, ctx = {}) {
  const override = getTypeOverride(ctx.overrides || {}, ctx.kind, ctx.owner, ctx.field);
  if (override) return schemaFromOverride(override);

  if (!voxType) return { type: 'string' };
  const t = String(voxType).trim();

  if (t.startsWith('[') && t.endsWith(']')) {
    return arrayOf(voxTypeToSchema(t.slice(1, -1).trim(), ctx));
  }

  switch (t) {
    case 'string':
      return { type: 'string' };
    case 'stringlist':
      return arrayOf({ type: 'string' });
    case 'number':
      return { type: 'integer' };
    case 'intlist':
      return arrayOf({ type: 'integer' });
    case 'decimal':
      return { type: 'number' };
    case 'boolean':
      return { type: 'boolean' };
    case 'date':
      return {
        type: 'string',
        description: 'Date string as returned by the Management API.',
      };
    case 'timestamp':
      return {
        type: 'string',
        description: 'Timestamp in YYYY-MM-DD HH:mm:ss format.',
        example: '2026-04-28 17:30:00',
      };
    case 'object':
    case 'Object':
      return { type: 'object', additionalProperties: true };
    case 'unknown':
      return {};
    case 'file':
    case 'application/octet-stream':
      return { type: 'string', format: 'binary' };
    default:
      return schemaForRef(t);
  }
}

function isFileType(voxType) {
  return FILE_UPLOAD_TYPES.has(voxType);
}

function coerceDefault(raw, schema) {
  if (raw === undefined || raw === null) return raw;
  if (schema.type === 'boolean') {
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  }
  if (schema.type === 'integer') {
    const n = Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) : raw;
  }
  if (schema.type === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : raw;
  }
  return raw;
}

function applyPropertyFacetOverrides(schema, overrides, key) {
  const facets = overrides.propertyFacets?.[key];
  if (!facets) return schema;
  Object.assign(schema, deepClone(facets));
  return schema;
}

function buildSchemas(structures, overrides) {
  const schemas = {};
  for (const structure of structures || []) {
    if (!isPublic(structure) || matchesVendorPattern(structure.name)) continue;

    const properties = {};
    for (const field of structure.fields || []) {
      if (!isPublic(field) || matchesVendorPattern(field.name)) continue;
      const schema = voxTypeToSchema(field.type, {
        overrides,
        kind: 'structure',
        owner: structure.name,
        field: field.name,
      });
      const description = normaliseDescription(field.description);
      if (description) {
        schema.description = schema.description
          ? `${schema.description}\n\n${description}`
          : description;
      }
      if (field.default !== undefined && field.default !== null) {
        schema.default = coerceDefault(field.default, schema);
      }
      applyPropertyFacetOverrides(schema, overrides, `structure.${structure.name}.${field.name}`);
      properties[field.name] = schema;
    }

    const schema = { type: 'object', properties };
    const description = normaliseDescription(structure.description);
    if (description) schema.description = description;
    schemas[structure.name] = schema;
  }
  return schemas;
}

function buildResponseSchema(method, overrides) {
  const properties = {};
  const methodOverrides = overrides.responseProperties?.[method.name] || {};
  for (const ret of method.returns || []) {
    if (!isPublic(ret) || matchesVendorPattern(ret.name)) continue;
    const schema = methodOverrides[ret.name]
      ? schemaFromOverride(methodOverrides[ret.name])
      : voxTypeToSchema(ret.type, {
          overrides,
          kind: 'return',
          owner: method.name,
          field: ret.name,
        });
    const description = normaliseDescription(ret.description);
    if (description) schema.description = description;
    applyPropertyFacetOverrides(schema, overrides, `return.${method.name}.${ret.name}`);
    properties[ret.name] = schema;
  }
  for (const [name, def] of Object.entries(methodOverrides)) {
    if (!properties[name]) properties[name] = schemaFromOverride(def);
  }
  return { type: 'object', properties };
}

function buildOperationInputs(method, overrides) {
  const parameters = [];
  const fileFields = [];

  for (const param of method.params || []) {
    if (!isPublic(param) || matchesVendorPattern(param.name)) continue;
    if (!param.type) continue;

    if (isFileType(param.type)) {
      fileFields.push(param);
      continue;
    }

    const schema = voxTypeToSchema(param.type, {
      overrides,
      kind: 'param',
      owner: method.name,
      field: param.name,
    });
    if (param.default !== undefined && param.default !== null) {
      schema.default = coerceDefault(param.default, schema);
    }
    applyPropertyFacetOverrides(schema, overrides, `param.${method.name}.${param.name}`);

    const parameter = {
      name: param.name,
      in: 'query',
      required: param.optional === false,
      schema,
    };
    const description = normaliseDescription(param.description);
    if (description) parameter.description = description;
    parameters.push(parameter);
  }

  let requestBody;
  if (fileFields.length > 0) {
    const properties = {};
    const required = [];
    for (const field of fileFields) {
      properties[field.name] = {
        type: 'string',
        format: 'binary',
        description: normaliseDescription(field.description),
      };
      if (field.optional === false) required.push(field.name);
    }
    requestBody = {
      required: required.length > 0,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            properties,
            ...(required.length > 0 ? { required } : {}),
          },
        },
      },
    };
  }

  return { parameters, requestBody };
}

function buildOperation(method, overrides) {
  const { parameters, requestBody } = buildOperationInputs(method, overrides);
  const responseSchema = buildResponseSchema(method, overrides);
  const fernMethodName = METHOD_SLUG_OVERRIDES.get(method.name);
  const operationId = METHOD_OPERATION_ID_OVERRIDES.get(method.name) || method.name;
  const operation = {
    operationId,
    summary: method.name,
    tags: method.group ? [groupToTagId(method.group)] : undefined,
    parameters: parameters.length > 0 ? parameters : undefined,
    requestBody,
    responses: {
      200: {
        description: 'Successful response',
        content: {
          'application/json': {
            schema: responseSchema,
          },
        },
      },
    },
  };

  if (fernMethodName) {
    operation['x-fern-sdk-method-name'] = fernMethodName;
    if (method.group) operation['x-fern-sdk-group-name'] = groupToTagId(method.group);
    operation['x-voximplant-method-name'] = method.name;
  }

  const description = normaliseDescription(method.description);
  if (description) operation.description = description;

  if (Array.isArray(method.roles) && method.roles.length > 0) {
    operation['x-voximplant-roles'] = method.roles;
    const rolesLine = `Allowed roles: ${method.roles.map((role) => `\`${role}\``).join(', ')}.`;
    operation.description = operation.description ? `${operation.description}\n\n${rolesLine}` : rolesLine;
  }

  const firstRequestExample = (method.requestexamples || []).find((example) => !example.api_ignore);
  if (firstRequestExample?.description && !isRussiaSpecificApiExample(firstRequestExample)) {
    const requestDescription = sanitizeVendorText(firstRequestExample.description);
    if (requestDescription) {
      const line = `**Example request:** ${requestDescription}`;
      operation.description = operation.description ? `${operation.description}\n\n${line}` : line;
    }
  }

  const responseExamples = (method.responseexamples || []).filter(
    (example) => !example.api_ignore && !isRussiaSpecificApiExample(example),
  );
  if (responseExamples.length > 0) {
    const examples = {};
    responseExamples.forEach((example, index) => {
      const value = omitVendorKeyedFields(pruneRussiaSpecificExampleValue(sanitizeVendorData(example.data)));
      if (value === undefined) return;
      if (value && Array.isArray(value.result) && value.result.length === 0) return;
      const summary = example.description ? sanitizeVendorText(example.description) : `Example ${index + 1}`;
      examples[`example${index + 1}`] = {
        summary: summary || `Example ${index + 1}`,
        value,
      };
    });
    if (Object.keys(examples).length > 0) {
      operation.responses[200].content['application/json'].examples = examples;
    }
  }

  for (const key of Object.keys(operation)) {
    if (operation[key] === undefined) delete operation[key];
  }
  return operation;
}

function buildTags(methods) {
  const groups = new Map();
  for (const method of methods || []) {
    if (!isPublic(method) || !method.group) continue;
    if (!groups.has(method.group)) groups.set(method.group, groupToTagId(method.group));
  }
  return [...groups.entries()].map(([originalName, id]) => ({
    name: id,
    'x-displayName': groupToDisplayName(originalName),
  }));
}

function getSchemaForOperation(openapi, methodName) {
  return openapi.paths?.[`/${methodName}`]?.post?.responses?.[200]?.content?.['application/json']?.schema;
}

function refNameFromSchema(schema) {
  const ref = schema?.$ref;
  if (!ref || typeof ref !== 'string') return null;
  return ref.replace('#/components/schemas/', '');
}

function ensureType(schema, type) {
  if (!schema || type === 'unknown') return schema;
  if (!schema.type) {
    schema.type = type;
    return schema;
  }
  const current = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (type === 'number' && current.includes('integer')) {
    schema.type = current.map((item) => (item === 'integer' ? 'number' : item));
  } else if (type === 'integer' && current.includes('number')) {
    return schema;
  } else if (!current.includes(type)) {
    schema.type = [...current, type];
  }
  if (schema.type !== 'string') delete schema.format;
  return schema;
}

function inferSchemaFromValue(value) {
  if (value === null) return { type: 'null' };
  if (Array.isArray(value)) {
    const itemSchema = {};
    for (const item of value) loosenSchemaForValue(itemSchema, item, { components: {} });
    return { type: 'array', items: Object.keys(itemSchema).length ? itemSchema : {} };
  }
  if (typeof value === 'object') {
    const properties = {};
    for (const [key, child] of Object.entries(value)) properties[key] = inferSchemaFromValue(child);
    return { type: 'object', properties };
  }
  if (typeof value === 'number') return { type: Number.isInteger(value) ? 'integer' : 'number' };
  if (typeof value === 'boolean') return { type: 'boolean' };
  return { type: 'string' };
}

function valueSchemaType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'object') return 'object';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'string') return 'string';
  return 'unknown';
}

function loosenSchemaForValue(schema, value, ctx) {
  if (!schema || value === undefined) return schema;

  if (schema.$ref) {
    const refName = refNameFromSchema(schema);
    const target = refName ? ctx.components?.[refName] : null;
    if (target && value && typeof value === 'object' && !Array.isArray(value)) {
      loosenSchemaForValue(target, value, ctx);
      return schema;
    }
    delete schema.$ref;
    return Object.assign(schema, inferSchemaFromValue(value));
  }

  const valueType = valueSchemaType(value);
  ensureType(schema, valueType);

  if (Array.isArray(value)) {
    schema.items = schema.items || {};
    for (const item of value) loosenSchemaForValue(schema.items, item, ctx);
    return schema;
  }

  if (value && typeof value === 'object') {
    schema.properties = schema.properties || {};
    for (const [key, child] of Object.entries(value)) {
      if (matchesVendorPattern(key)) continue;
      schema.properties[key] = schema.properties[key] || inferSchemaFromValue(child);
      loosenSchemaForValue(schema.properties[key], child, ctx);
    }
    return schema;
  }

  return schema;
}

function reconcileResponseExamples(openapi, input) {
  const components = openapi.components?.schemas || {};
  for (const method of (input.methods || []).filter(isPublic)) {
    const schema = getSchemaForOperation(openapi, method.name);
    if (!schema) continue;
    for (const example of method.responseexamples || []) {
      if (example.api_ignore || example.data === undefined || isRussiaSpecificApiExample(example)) continue;
      const data = omitVendorKeyedFields(pruneRussiaSpecificExampleValue(example.data));
      loosenSchemaForValue(schema, data, { components });
    }
  }
}

export function buildOpenApiDocument(input, overrides = {}) {
  const publicMethods = (input.methods || []).filter(isPublic);
  const paths = {};
  for (const method of publicMethods) {
    paths[`/${method.name}`] = { post: buildOperation(method, overrides) };
  }

  const openapi = {
    openapi: '3.1.0',
    info: {
      title: 'Voximplant Management API',
      version: '1.0',
      description:
        'Voximplant Management API (also known as HTTP API) lets you manage accounts, users, applications, phone numbers, call lists, call history and other administrative resources. Methods are invoked over HTTPS with POST query-string parameters, except file-upload methods that use multipart/form-data. Responses are JSON.',
    },
    servers: [{ url: API_BASE_URL }],
    security: [{ JwtAuth: [] }],
    tags: buildTags(input.methods),
    paths,
    components: {
      schemas: buildSchemas(input.structures || [], overrides),
      securitySchemes: {
        JwtAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description:
            'Voximplant Management API v1 uses signed JWT tokens generated from your service-account private key. Pass the token in the `Authorization` header as a Bearer value:\n\n' +
            '```\nAuthorization: Bearer $VOXIMPLANT_TOKEN\n```\n\n' +
            'See [Authorization](/api-reference/management-api/authorization) for a ready-to-copy bash snippet that turns your `credentials.json` into a token. Management API v2 also accepts SID authorization.',
        },
      },
    },
  };

  reconcileResponseExamples(openapi, input);
  return openapi;
}

export function formatErrorDescription(description) {
  return String(description || '')
    // Upstream error 495 is stored as `exceeded.";`. Keep the sentence period.
    .replace(/\.";$/, '.')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ')
    // Fern CLI 5.242.0 treats `$` as KaTeX. `\$` is a literal dollar in MDX.
    .replace(/\$/g, '\\$');
}

export function buildErrorsMdx(errors) {
  const rows = [...(errors || [])]
    .filter((error) => !matchesVendorPattern(error?.name) && !matchesVendorPattern(error?.description))
    .sort((a, b) => Number(a.code) - Number(b.code))
    .map((error) => {
      const description = formatErrorDescription(error.description);
      return `| \`${error.code}\` | \`${error.name}\` | ${description} |`;
    })
    .join('\n');

  return `---
title: Errors
subtitle: Full catalogue of error codes returned by the Management API
---

Every Management API method can return an error response in place of the
documented 200 body. The response envelope is:

\`\`\`json
{
  "error": {
    "code": 1,
    "msg": "Invalid account name or password"
  }
}
\`\`\`

The table below lists every error currently emitted by the API.

| Code | Name | Description |
|------|------|-------------|
${rows}
`;
}

export function quoteAmbiguousYamlStrings(value) {
  if (typeof value === 'string') {
    const looksLikeYamlTimestamp = /^\d{4}-\d{2}-\d{1,2}(?:[ T]\d{1,2}:\d{2}:\d{2}(?:\.\d+)?Z?)?$/.test(value);
    if (looksLikeYamlTimestamp) {
      const scalar = new YAML.Scalar(value);
      scalar.type = 'QUOTE_DOUBLE';
      return scalar;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(quoteAmbiguousYamlStrings);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, quoteAmbiguousYamlStrings(child)]));
  }
  return value;
}

export function writeYaml(filePath, document) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const yaml = YAML.stringify(quoteAmbiguousYamlStrings(document), {
    lineWidth: 0,
    indent: 2,
    aliasDuplicateObjects: false,
  });
  fs.writeFileSync(filePath, yaml, 'utf-8');
}

export function buildCurrentManagementApi() {
  const input = loadLegacyInput();
  const overrides = loadOverrides();
  return { input, overrides, openapi: buildOpenApiDocument(input, overrides) };
}

export function validateValueAgainstSchema(schema, value, openapi, pathLabel = '') {
  const errors = [];
  validateSchema(schema, value, openapi, pathLabel || '/', errors);
  return errors;
}

function validateSchema(schema, value, openapi, pathLabel, errors) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.anyOf) {
    const attempts = schema.anyOf.map((child) => {
      const childErrors = [];
      validateSchema(child, value, openapi, pathLabel, childErrors);
      return childErrors;
    });
    if (attempts.some((attempt) => attempt.length === 0)) return;
    errors.push(`${pathLabel}: does not match any allowed schema`);
    return;
  }
  if (schema.$ref) {
    const refName = refNameFromSchema(schema);
    const target = refName ? openapi.components?.schemas?.[refName] : null;
    if (!target) {
      errors.push(`${pathLabel}: unresolved schema reference ${schema.$ref}`);
      return;
    }
    validateSchema(target, value, openapi, pathLabel, errors);
    return;
  }

  const allowedTypes = schema.type ? (Array.isArray(schema.type) ? schema.type : [schema.type]) : [];
  const actualType = valueSchemaType(value);
  if (allowedTypes.length > 0 && !typeMatches(allowedTypes, actualType)) {
    errors.push(`${pathLabel}: expected ${allowedTypes.join('|')}, got ${actualType}`);
    return;
  }

  if (value === null || value === undefined) return;
  if (actualType === 'array') {
    if (schema.items) {
      value.forEach((item, index) => validateSchema(schema.items, item, openapi, `${pathLabel}/${index}`, errors));
    }
    return;
  }
  if (actualType === 'object') {
    for (const required of schema.required || []) {
      if (!(required in value)) errors.push(`${pathLabel}: missing required property ${required}`);
    }
    for (const [key, child] of Object.entries(value)) {
      const propertySchema = schema.properties?.[key];
      if (propertySchema) validateSchema(propertySchema, child, openapi, `${pathLabel}/${key}`, errors);
    }
    return;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${pathLabel}: value is not in enum`);
  }
  if (schema.pattern && typeof value === 'string' && !(new RegExp(schema.pattern).test(value))) {
    errors.push(`${pathLabel}: value does not match pattern ${schema.pattern}`);
  }
  if (schema.maxLength !== undefined && typeof value === 'string' && value.length > schema.maxLength) {
    errors.push(`${pathLabel}: string length exceeds ${schema.maxLength}`);
  }
}

function typeMatches(allowedTypes, actualType) {
  if (allowedTypes.includes(actualType)) return true;
  if (actualType === 'integer' && allowedTypes.includes('number')) return true;
  return false;
}

export function collectNavPaths(node, out = new Set()) {
  if (!node || typeof node !== 'object') return out;
  if (node.path) out.add(node.path);
  for (const child of node.contents || []) collectNavPaths(child, out);
  return out;
}

export function getOperation(openapi, methodName) {
  return openapi.paths?.[`/${methodName}`]?.post || null;
}

export function expectedMethodUrl(method) {
  return methodUrl(method.name, method.group);
}
