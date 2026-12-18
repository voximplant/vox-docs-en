import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { groupToTagId, isPublic, REPO_ROOT } from './management-api-core.mjs';

const reference = '/api-reference/management-api/reference';
const slug = (name) => name.replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
  .replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase();

export function validateSnapshot(input) {
  for (const key of ['methods', 'structures', 'errors']) {
    const entries = input?.[key];
    if (!Array.isArray(entries) || entries.length === 0 ||
        entries.some((entry) => typeof entry?.name !== 'string' || !entry.name.trim()) ||
        new Set(entries.map(({ name, code }) => key === 'errors' ? String(code) : name.toLowerCase())).size !== entries.length) {
      throw new Error(`Invalid Management API ${key} catalogue: expected nonempty entries with unique identifiers`);
    }
  }
}

function findLayout(node) {
  if (!node || typeof node !== 'object') return;
  if (node['api-name'] === 'management-api') return node.layout;
  for (const value of Object.values(node)) {
    const layout = findLayout(value);
    if (layout) return layout;
  }
}

function auditRefs(value, root, errors) {
  if (!value || typeof value !== 'object') return;
  if (Object.hasOwn(value, '$ref')) {
    const ref = value.$ref;
    const target = typeof ref === 'string' && ref.startsWith('#/') &&
      ref.slice(2).split('/').reduce((node, key) => {
        const name = key.replace(/~1/g, '/').replace(/~0/g, '~');
        return node && Object.hasOwn(node, name) ? node[name] : undefined;
      }, root);
    if (!target) errors.push(`Unresolved local OpenAPI reference: ${ref}`);
  }
  for (const child of Object.values(value)) auditRefs(child, root, errors);
}

function publicRoutes(input, explicitSlugs) {
  const routes = new Set();
  for (const method of input.methods.filter(isPublic)) {
    const group = `${reference}/${groupToTagId(method.group)}`;
    routes.add(group);
    routes.add(`${group}/${explicitSlugs.get(method.name) || slug(method.name)}`);
  }
  return routes;
}

export function auditMigration(input, openapi, overrides, baselineFile) {
  const errors = [];
  auditRefs(openapi, openapi, errors);
  if (/\/docs\/references\/httpapi\b/i.test(JSON.stringify(openapi))) {
    errors.push('Legacy HTTP API links remain in OpenAPI');
  }

  const keys = new Set();
  for (const method of input.methods.filter(isPublic)) {
    for (const field of (method.params || []).filter((field) => isPublic(field) && field.type)) {
      keys.add(`param.${method.name}.${field.name}`);
    }
    for (const field of (method.returns || []).filter(isPublic)) {
      keys.add(`return.${method.name}.${field.name}`);
    }
  }
  for (const structure of input.structures.filter(isPublic)) {
    for (const field of (structure.fields || []).filter(isPublic)) {
      keys.add(`structure.${structure.name}.${field.name}`);
    }
  }
  for (const section of ['schemaOverrides', 'propertyFacets']) {
    for (const key of Object.keys(overrides[section] || {})) {
      if (!keys.has(key)) errors.push(`Stale ${section} override: ${key}`);
    }
  }
  for (const [method, fields] of Object.entries(overrides.responseProperties || {})) {
    for (const field of Object.keys(fields)) {
      if (!keys.has(`return.${method}.${field}`)) {
        errors.push(`Stale responseProperties override: ${method}.${field}`);
      }
    }
  }

  const docs = YAML.parse(fs.readFileSync(path.join(REPO_ROOT, 'fern/docs.yml'), 'utf8'));
  const tags = new Set(openapi.tags.map(({ name }) => name));
  const layoutTags = new Set();
  const explicitSlugs = new Map();
  for (const entry of findLayout(docs.navigation) || []) {
    if (typeof entry === 'string') {
      layoutTags.add(entry);
    } else if (entry['referenced-packages']) {
      for (const name of entry['referenced-packages']) layoutTags.add(slug(name));
    } else {
      for (const [label, endpoints] of Object.entries(entry)) {
        const tag = groupToTagId(label);
        layoutTags.add(tag);
        const expected = new Set(Object.entries(openapi.paths)
          .filter(([, item]) => item.post.tags.includes(tag))
          .map(([route]) => `POST ${route}`));
        for (const item of endpoints) {
          const endpoint = typeof item === 'string' ? item : item.endpoint;
          if (!expected.delete(endpoint)) errors.push(`Unknown or duplicate layout endpoint: ${endpoint}`);
          if (item.slug) explicitSlugs.set(endpoint.slice('POST /'.length), item.slug);
        }
        for (const endpoint of expected) errors.push(`Missing explicit layout endpoint: ${endpoint}`);
      }
    }
  }
  for (const tag of tags) if (!layoutTags.has(tag)) errors.push(`Missing layout tag: ${tag}`);
  for (const tag of layoutTags) if (!tags.has(tag)) errors.push(`Empty layout tag: ${tag}`);

  if (baselineFile) {
    const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
    const current = publicRoutes(input, explicitSlugs);
    const redirects = new Set((docs.redirects || []).map(({ source }) => source));
    for (const route of publicRoutes(baseline, explicitSlugs)) {
      if (!current.has(route) && !redirects.has(route)) errors.push(`Removed route needs a redirect: ${route}`);
    }
  }
  return errors;
}
