/** Turn the published Flutter root document into the VoxDoc array the engine reads. */

import { dartParameterFlags } from './dart-signature.mjs';

const PAGE_KINDS = new Set(['class', 'enum', 'typedef', 'interface', 'object', 'error_class', 'function']);

const FOLDERS = new Map([
  ['references.fluttersdk.call', 'Call'],
  ['references.fluttersdk.client', 'Client'],
  ['references.fluttersdk.hardware', 'Hardware'],
  ['references.fluttersdk.messaging', 'Messaging'],
]);

function constructorFqdn(node) {
  if (node.kind !== 'constructor' || !String(node.fqdn).endsWith('.ctor')) return node.fqdn;
  const leaf = String(node.title).includes('.') ? String(node.title).split('.').at(-1) : 'constructor';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(leaf)) throw new Error(`Unexpected Flutter constructor title ${node.title}`);
  return `${node.fqdn.slice(0, -'ctor'.length)}${leaf.toLowerCase()}`;
}

function liftParameter(parameter) {
  if (dartParameterFlags(parameter).optional) parameter.optional = true;
  for (const child of parameter.params || []) liftParameter(child);
}

function normalizeNode(node, parent, aliases) {
  // root_fqdn repeats the SDK id on every node. It is not a documentation link.
  delete node.root_fqdn;
  if (node.kind === 'ref_folder') {
    const title = FOLDERS.get(node.fqdn);
    if (!title) throw new Error(`Unexpected Flutter folder ${node.fqdn}`);
    node.title = title;
  }
  if (parent) node.dartOwner = parent.kind;
  if (node.kind === 'constructor') {
    const fqdn = constructorFqdn(node);
    if (fqdn !== node.fqdn) {
      aliases.push({ id: fqdn, alias: node.fqdn });
      const relative = node.fqdn.slice('references.fluttersdk.'.length).replaceAll('.', '/');
      aliases.push({ id: fqdn, alias: `/docs/references/fluttersdk/${relative}` });
      node.fqdn = fqdn;
    }
  }
  for (const parameter of node.params || []) liftParameter(parameter);
  if (PAGE_KINDS.has(node.kind)) {
    const relative = node.fqdn.slice('references.fluttersdk.'.length).replaceAll('.', '/');
    const leaf = relative.split('/').at(-1);
    aliases.push({ id: node.fqdn, alias: `/docs/references/fluttersdk/${relative}#${leaf}` });
    if (node.title && node.title.toLowerCase() !== leaf) {
      aliases.push({ id: node.fqdn, alias: `/docs/references/fluttersdk/${relative}#${node.title}` });
    }
  }
  for (const child of node.children || []) normalizeNode(child, node, aliases);
  return node;
}

export function prepareFlutterSnapshot(source) {
  if (source?.kind !== 'root' || source.fqdn !== 'references.fluttersdk' || !Array.isArray(source.children)) {
    throw new Error('Flutter snapshot must be the published references.fluttersdk root');
  }
  const aliases = [];
  const tree = source.children.map(child => normalizeNode(structuredClone(child), null, aliases));
  const seen = new Set();
  for (const alias of aliases) {
    const key = `${alias.id} ${alias.alias}`;
    if (seen.has(key)) throw new Error(`Duplicate Flutter alias ${key}`);
    seen.add(key);
  }
  return { tree, aliases };
}
