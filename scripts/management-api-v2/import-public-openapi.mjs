import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const publicPath = '/v3/api-docs/public';
const output = new URL('../../fern/apis/management-api-v2/openapi.json', import.meta.url);
const methods = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']);
const hiddenSecuritySchemes = new Set(['sessionAuth']);

function stripHiddenSecurity(security) {
  if (!Array.isArray(security)) return security;
  return security.filter(requirement =>
    requirement && typeof requirement === 'object'
    && Object.keys(requirement).every(name => !hiddenSecuritySchemes.has(name)));
}

export function preparePublicSpec(source, server) {
  if (!source.openapi?.startsWith('3.') || source.info?.description?.trim() !== 'Public API documentation.') {
    throw new Error('Expected the public Swagger document for Management API v2.');
  }
  const paths = Object.fromEntries(Object.entries(source.paths ?? {}).filter(([route]) => route.startsWith('/v2/')));
  const operations = Object.values(paths).flatMap(item =>
    Object.entries(item).filter(([method]) => methods.has(method)).map(([, operation]) => operation),
  );
  const ids = operations.map(operation => operation.operationId);
  if (ids.length === 0 || ids.some(id => !id) || new Set(ids).size !== ids.length) {
    throw new Error('Expected nonempty, uniquely named public v2 operations.');
  }

  const components = {};
  const copied = new Set();
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.$ref === 'string') {
      const pointer = /^#\/components\/([^/]+)\/([^/]+)$/.exec(value.$ref);
      if (!pointer) throw new Error(`Unsupported OpenAPI reference: ${value.$ref}`);
      const [, group, name] = pointer;
      const component = source.components?.[group]?.[name];
      if (!component) throw new Error(`Missing OpenAPI reference: ${value.$ref}`);
      if (!copied.has(value.$ref)) {
        copied.add(value.$ref);
        (components[group] ??= {})[name] = component;
        visit(component);
      }
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(paths);
  const publicSecurity = stripHiddenSecurity(source.security);
  for (const operation of operations) {
    if (operation.security) operation.security = stripHiddenSecurity(operation.security);
  }
  const securityNames = new Set([{ security: publicSecurity }, ...operations]
    .flatMap(item => (item.security ?? []).flatMap(requirement => Object.keys(requirement))));
  for (const name of securityNames) {
    const scheme = source.components?.securitySchemes?.[name];
    if (!scheme) throw new Error(`Missing OpenAPI security scheme: ${name}`);
    (components.securitySchemes ??= {})[name] = scheme;
  }
  if (components.securitySchemes?.bearerAuth) {
    components.securitySchemes.bearerAuth = {
      ...components.securitySchemes.bearerAuth,
      description: 'Send a service account JWT as `Authorization: Bearer <JWT>`. Create the token as described in [Authorization](/api-reference/management-api/authorization).',
    };
  }

  // Fern otherwise renders these required-only branches as "any" and rejects
  // valid examples. Repeat the shared object constraints inside each branch
  // so Fern can render the fields without changing the accepted JSON.
  const record = components.schemas?.DeleteRecordRequest;
  if (record?.type === 'object' && record.properties && record.anyOf?.length
    && record.anyOf.every(branch => Object.keys(branch).length === 1 && Array.isArray(branch.required))) {
    components.schemas.DeleteRecordRequest = {
      ...record,
      anyOf: record.anyOf.map(branch => ({
        type: record.type,
        properties: record.properties,
        additionalProperties: record.additionalProperties,
        required: branch.required,
      })),
    };
  }

  return {
    openapi: source.openapi,
    info: {
      title: 'Voximplant Management API v2',
      description: 'Public REST operations for managing Voximplant resources.',
      version: source.info.version,
    },
    servers: [{ url: server }],
    security: publicSecurity,
    ...(source.tags && { tags: source.tags.filter(tag => operations.some(operation => operation.tags?.includes(tag.name))) }),
    paths,
    components,
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const url = new URL(process.argv[2] ?? '');
  const server = new URL(process.argv[3] ?? url.origin);
  if (url.protocol !== 'https:' || url.pathname !== publicPath || url.search || url.hash
    || url.username || url.password || server.href !== `${server.origin}/` || server.protocol !== 'https:') {
    throw new Error('Usage: node scripts/management-api-v2/import-public-openapi.mjs https://<swagger-host>/v3/api-docs/public [https://<api-host>]');
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Public OpenAPI download failed: HTTP ${response.status}`);
  const raw = await response.text();
  const document = preparePublicSpec(JSON.parse(raw), server.origin);
  await writeFile(output, `${JSON.stringify(document, null, 2)}\n`);
  const count = Object.values(document.paths).flatMap(Object.keys).filter(method => methods.has(method)).length;
  console.log(`Imported ${count} public operations. Source SHA-256: ${createHash('sha256').update(raw).digest('hex')}`);
}
