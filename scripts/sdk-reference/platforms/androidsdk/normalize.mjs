/**
 * Android SDK v2 normalizer.
 *
 * The published getDoc tree stores Java and Kotlin on the same type cells.
 * The raw snapshot is not rewritten. Rendering uses Java when that string is
 * present, because the legacy SDK is a Java library and Kotlin values are
 * Dokka platform projections (`Type!`, `Unit`, boxed primitives). Kotlin is
 * used only when a cell has no Java string. Neither `!` nor a missing
 * `optional` flag becomes Required or Optional.
 */

const PAGE_KINDS = new Set(['ref_folder', 'class', 'interface', 'enum']);
const MEMBER_KINDS = new Set(['method', 'prop', 'const', 'constructor']);
const PREFIX = 'references.androidsdk';

export const LANGUAGE_DECISION = {
  rendered: 'java',
  kotlinWhereJavaAbsent: true,
  requiredness: 'not-invented',
  languageTabs: false,
  reason: 'Published getDoc pairs java and kotlin on typed members. Kotlin strings are Dokka platform projections of the legacy Java SDK. Java is the accessible primary. Kotlin stays in the raw snapshot and in typeSemantics. No second language tab.',
};

const BOXED = new Map([
  ['boolean', 'Boolean'],
  ['int', 'Int'],
  ['long', 'Long'],
  ['double', 'Double'],
  ['float', 'Float'],
  ['byte', 'Byte'],
  ['short', 'Short'],
  ['char', 'Char'],
]);

export function stripTypeLinks(value) {
  return String(value ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
}

export function classifyTypePair(java, kotlin) {
  if (java == null && kotlin == null) return 'absent';
  if ((java == null || java === '') && kotlin) return 'kotlin-only';
  if ((kotlin == null || kotlin === '') && java) return 'java-only';
  const left = stripTypeLinks(java);
  const right = stripTypeLinks(kotlin);
  if (left === right) return 'identical';
  const withoutBang = right.replaceAll('!', '');
  if (withoutBang === left) return 'platform-bang';
  if (left === 'void' && withoutBang.replace(/\?$/, '') === 'Unit') return 'void-unit';
  const boxed = BOXED.get(left);
  if (boxed && (withoutBang === boxed || withoutBang === `${boxed}?`)) return 'boxed-primitive';
  if (withoutBang === `${left}?`) return 'kotlin-nullable';
  return 'divergent';
}

/** Pick the visible type string. Does not invent nullability or requiredness. */
export function selectType(value) {
  if (typeof value === 'string') return { text: value, language: 'java', relation: 'java-string' };
  if (!value || typeof value !== 'object') return { text: '', language: 'java', relation: 'absent' };
  const java = typeof value.java === 'string' ? value.java : '';
  const kotlin = typeof value.kotlin === 'string' ? value.kotlin : '';
  const relation = classifyTypePair(java || null, kotlin || null);
  if (java) return { text: java, language: 'java', relation, java, kotlin };
  if (kotlin) return { text: kotlin, language: 'kotlin', relation, java, kotlin };
  return { text: '', language: 'java', relation: 'absent', java, kotlin };
}

function last(fqdn) {
  return String(fqdn).split('.').at(-1);
}

export function relativeOf(fqdn) {
  if (fqdn === PREFIX) return '';
  const prefix = `${PREFIX}.`;
  if (!fqdn?.startsWith(prefix)) throw new Error(`Unexpected Android v2 FQDN ${fqdn}`);
  return fqdn.slice(prefix.length).replaceAll('.', '/');
}

function legacy(relative) {
  return relative ? `/docs/references/androidsdk/${relative}` : '/docs/references/androidsdk';
}

export function buildAndroidsdkModel(doc) {
  if (doc?.fqdn !== PREFIX || doc.kind !== 'root' || !Array.isArray(doc.children)) {
    throw new Error('Android v2 input must be the published references.androidsdk root');
  }
  const records = [];
  const byFqdn = new Map();
  function visit(node, parent) {
    if (!node?.fqdn || !node.kind) throw new Error('Android v2 node is missing fqdn or kind');
    if (node.kind === 'changelog') return;
    if (byFqdn.has(node.fqdn)) throw new Error(`Duplicate FQDN ${node.fqdn}`);
    const record = {
      raw: node,
      parent,
      children: [],
      kind: node.kind,
      title: node.title,
      fqdn: node.fqdn,
      relative: relativeOf(node.fqdn),
    };
    byFqdn.set(node.fqdn, record);
    records.push(record);
    if (parent) parent.children.push(record);
    for (const child of node.children || []) visit(child, record);
  }
  visit(doc, null);
  const root = records[0];
  const base = '/api-reference/androidsdk';
  for (const record of records) {
    record.isPage = record.kind === 'root' || PAGE_KINDS.has(record.kind);
    if (!record.isPage && !MEMBER_KINDS.has(record.kind)) {
      throw new Error(`Unsupported Android v2 kind ${record.kind} at ${record.fqdn}`);
    }
    if (!record.isPage && !record.parent?.isPage) {
      throw new Error(`Member ${record.fqdn} is not owned by a page`);
    }
    if (record.kind === 'root') {
      record.file = 'overview.mdx';
      record.url = `${base}/overview`;
      record.anchor = '';
    } else if (record.kind === 'ref_folder') {
      record.file = `${record.relative}/overview.mdx`;
      record.url = `${base}/${record.relative}/overview`;
      record.anchor = '';
    } else if (record.isPage) {
      record.file = `${record.relative}.mdx`;
      record.url = `${base}/${record.relative}`;
      record.anchor = '';
    } else {
      record.anchor = last(record.fqdn);
      if (!/^[a-z0-9_]+$/.test(record.anchor)) throw new Error(`Unsafe anchor ${record.anchor} at ${record.fqdn}`);
      record.page = record.parent.isPage && record.parent.kind !== 'root' ? record.parent : record.parent;
      record.url = `${record.parent.url}#${record.anchor}`;
      record.file = record.parent.file;
    }
  }
  for (const record of records) {
    if (record.isPage) record.page = record;
    else record.page = record.parent.page;
  }
  const pageAnchors = new Map();
  for (const record of records) {
    if (record.isPage || !record.anchor) continue;
    const key = `${record.page.fqdn}#${record.anchor}`;
    if (pageAnchors.has(key)) throw new Error(`Duplicate anchor ${key}`);
    pageAnchors.set(key, record);
  }

  const symbols = [{
    id: PREFIX,
    url: `${base}/overview`,
    aliases: [legacy(''), '/api-reference/androidsdk'],
    title: doc.title || 'Android SDK',
    kind: 'sdk_root',
  }];
  const titleClaims = new Map();
  for (const record of records) {
    if (record.kind === 'root') continue;
    const aliases = [];
    if (record.isPage) aliases.push(legacy(record.relative));
    else {
      aliases.push(`${legacy(record.page.relative)}#${record.anchor}`);
      aliases.push(record.fqdn);
      const titleAnchor = String(record.title || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
      if (titleAnchor && titleAnchor === record.anchor) {
        const claim = `${record.page.fqdn}#${titleAnchor}`;
        if (titleClaims.has(claim)) throw new Error(`Ambiguous title alias ${claim}`);
        titleClaims.set(claim, record.fqdn);
        aliases.push(`${legacy(record.page.relative)}#${titleAnchor}`);
      }
    }
    if (record.isPage) aliases.push(record.fqdn);
    symbols.push({
      id: record.fqdn,
      url: record.url,
      aliases: [...new Set(aliases)],
      title: record.title,
      kind: record.kind,
    });
  }
  const semantics = collectTypeSemantics(doc);
  return { doc, base, root, records, symbols, ...semantics };
}

/** Record Kotlin where it differs. Does not change the raw snapshot. */
export function collectTypeSemantics(doc) {
  const typeSemantics = [];
  const relationCounts = Object.create(null);
  function note(fqdn, role, selected) {
    relationCounts[selected.relation] = (relationCounts[selected.relation] || 0) + 1;
    if (selected.relation === 'kotlin-nullable' || selected.relation === 'divergent' || selected.relation === 'kotlin-only') {
      typeSemantics.push({
        fqdn,
        role,
        relation: selected.relation,
        rendered: selected.language,
        java: stripTypeLinks(selected.java || selected.text),
        kotlin: stripTypeLinks(selected.kotlin || ''),
      });
    }
  }
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.fqdn && node.kind && node.kind !== 'changelog') {
      for (const [index, value] of (node.returns || []).entries()) note(node.fqdn, `return:${index}`, selectType(value));
      for (const [index, value] of (node.types || []).entries()) note(node.fqdn, `type:${index}`, selectType(value));
      for (const parameter of node.params || []) {
        for (const [index, value] of (parameter.types || []).entries()) note(node.fqdn, `param:${parameter.title}:${index}`, selectType(value));
        if ('optional' in parameter) throw new Error(`Unexpected optional flag on ${node.fqdn}`);
        if (parameter.params) visit({ params: parameter.params, fqdn: node.fqdn, kind: 'parameter' });
      }
    }
    for (const child of node.children || []) visit(child);
  }
  visit(doc);
  return { typeSemantics, relationCounts };
}

/** Project Java strings for the shared VoxDoc renderer. The caller passes a clone. */
export function projectJavaTypes(node) {
  if (Array.isArray(node)) {
    node.forEach(projectJavaTypes);
    return node;
  }
  if (!node || typeof node !== 'object') return node;
  for (const key of ['returns', 'types']) {
    if (Array.isArray(node[key])) node[key] = node[key].map(value => selectType(value).text);
  }
  for (const parameter of node.params || []) projectJavaTypes(parameter);
  for (const child of node.children || []) projectJavaTypes(child);
  return node;
}
