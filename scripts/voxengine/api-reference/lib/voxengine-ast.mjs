/**
 * voxengine.d.ts -> internal IR.
 *
 * Walks the TypeScript declaration file with ts-morph and emits a plain-JSON
 * intermediate representation that the MDX renderer can consume without any
 * knowledge of ts-morph. This keeps the render stage cheap and testable.
 *
 * The IR shape mirrors the old docs navigation:
 *
 * {
 *   symbols: [
 *     {
 *       kind: 'class' | 'interface' | 'enum' | 'namespace' | 'function' | 'type' | 'const',
 *       name,
 *       qualifiedName,       // "AI.DialogflowInstance"
 *       parentNamespace?,    // "AI"
 *       slug,                // "ai/dialogflowinstance"
 *       pagePath,            // "voxengine/ai/dialogflow-instance.mdx"
 *       jsDoc,
 *       members?,            // for classes/interfaces/enums/namespaces
 *     },
 *     ...
 *   ],
 *   slugMap,                 // Map<qualifiedName, absoluteUrl>
 * }
 *
 * Private symbols (prefixed with `_` or tagged `@private`) are excluded.
 */

import { Project } from 'ts-morph';
import { extractJsDoc } from './jsdoc-to-mdx.mjs';
import { toKebab, toMemberAnchor, SCENARIO_GLOBALS_SLUG } from './slug-utils.mjs';

const VOXENGINE_BASE = '/api-reference/voxengine';

export { toKebab };

/**
 * Is a symbol name "private" by convention? Voximplant uses a leading
 * underscore (`_ACDReachedEvent`) to mark types that are internal to the
 * TypeScript declarations.
 */
function isPrivateName(name) {
  return typeof name === 'string' && name.startsWith('_');
}

function isPrivate(node) {
  if (!node) return false;
  const name = node.getName?.();
  if (isPrivateName(name)) return true;
  const jsDoc = extractJsDoc(node.getJsDocs?.() || []);
  return !!jsDoc.private;
}

/**
 * Merge all namespace declaration blocks with the same name into a single
 * logical namespace. ts-morph returns each `declare namespace Foo {}` block
 * as a separate ModuleDeclaration; voxengine.d.ts heavily splits namespaces
 * (the AI namespace alone has 17 blocks).
 */
function mergeNamespaceBlocks(moduleDeclarations) {
  const byName = new Map();
  for (const ns of moduleDeclarations) {
    const name = ns.getName();
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(ns);
  }
  return [...byName.entries()].map(([name, blocks]) => ({ name, blocks }));
}

/**
 * Collect every class / interface / enum / function / const / sub-namespace
 * that lives inside the given namespace blocks.
 */
function collectNamespaceChildren(blocks) {
  const classes = [];
  const interfaces = [];
  const enums = [];
  const functions = [];
  const subModules = [];
  const typeAliases = [];
  const variables = [];

  for (const block of blocks) {
    const body = block.getBody();
    if (!body) continue;
    classes.push(...(body.getClasses?.() || []));
    interfaces.push(...(body.getInterfaces?.() || []));
    enums.push(...(body.getEnums?.() || []));
    functions.push(...(body.getFunctions?.() || []));
    subModules.push(...(body.getModules?.() || []));
    typeAliases.push(...(body.getTypeAliases?.() || []));
    variables.push(...(body.getVariableDeclarations?.() || []));
  }
  return { classes, interfaces, enums, functions, subModules, typeAliases, variables };
}

/**
 * ClassMember (method / property / accessor) -> IR.
 */
function irClassMember(member) {
  const kind = member.getKindName();
  const name = member.getName?.() || '';
  if (isPrivateName(name)) return null;
  const jsDoc = extractJsDoc(member.getJsDocs?.() || []);
  if (jsDoc.private) return null;

  if (kind === 'MethodDeclaration' || kind === 'MethodSignature') {
    const signatures = collectOverloadSignatures(member);
    return {
      kind: 'method',
      name,
      signatures,
      jsDoc,
      static: !!member.isStatic?.(),
    };
  }

  if (kind === 'PropertyDeclaration' || kind === 'PropertySignature') {
    const typeNode = member.getTypeNode?.();
    return {
      kind: 'property',
      name,
      type: typeNode ? typeNode.getText() : member.getType?.().getText() || 'any',
      optional: !!member.hasQuestionToken?.(),
      readonly: !!member.isReadonly?.(),
      static: !!member.isStatic?.(),
      jsDoc,
    };
  }

  if (kind === 'GetAccessor' || kind === 'SetAccessor') {
    return {
      kind: 'accessor',
      accessorKind: kind === 'GetAccessor' ? 'get' : 'set',
      name,
      type: member.getType?.().getText() || 'any',
      jsDoc,
    };
  }

  if (kind === 'Constructor') {
    return {
      kind: 'constructor',
      params: (member.getParameters?.() || []).map(irParameter),
      jsDoc,
    };
  }

  if (kind === 'IndexSignature') {
    const keyName = member.getKeyName?.() || 'key';
    const keyType =
      member.getKeyTypeNode?.()?.getText() || member.getKeyType?.()?.getText() || 'string';
    const typeNode = member.getReturnTypeNode?.() || member.getTypeNode?.();
    return {
      kind: 'property',
      name: `[${keyName}: ${keyType}]`,
      type: typeNode ? typeNode.getText() : member.getReturnType?.().getText() || 'any',
      optional: false,
      readonly: !!member.isReadonly?.(),
      index: true,
      jsDoc,
    };
  }

  return null;
}

function irParameter(p) {
  const typeNode = p.getTypeNode?.();
  return {
    name: p.getName(),
    type: typeNode ? typeNode.getText() : p.getType?.().getText() || 'any',
    optional: !!p.hasQuestionToken?.() || !!p.isOptional?.(),
    rest: !!p.isRestParameter?.(),
    default: p.getInitializer?.()?.getText() || undefined,
  };
}

/**
 * Collect all overload signatures for a method (in both classes and
 * interfaces). For class methods ts-morph exposes implementation signature +
 * overloads; in a `.d.ts` every declaration is an overload so the first
 * signature IS one of them.
 */
function collectOverloadSignatures(method) {
  const overloads = method.getOverloads?.() || [];
  const own = {
    params: (method.getParameters?.() || []).map(irParameter),
    returnType: method.getReturnTypeNode?.()?.getText() || 'void',
    text: getSignatureText(method),
  };
  if (overloads.length === 0) return [own];

  // With overloads, the main declaration is the implementation; include all.
  const all = [own, ...overloads.map((o) => ({
    params: (o.getParameters?.() || []).map(irParameter),
    returnType: o.getReturnTypeNode?.()?.getText() || 'void',
    text: getSignatureText(o),
  }))];
  // De-duplicate by signature text.
  const seen = new Set();
  return all.filter((s) => {
    if (seen.has(s.text)) return false;
    seen.add(s.text);
    return true;
  });
}

function getSignatureText(node) {
  const name = node.getName?.() || '';
  const params = (node.getParameters?.() || [])
    .map((p) => {
      const q = p.hasQuestionToken?.() ? '?' : '';
      const rest = p.isRestParameter?.() ? '...' : '';
      const type = p.getTypeNode?.()?.getText() || p.getType?.().getText() || 'any';
      return `${rest}${p.getName()}${q}: ${type}`;
    })
    .join(', ');
  const ret = node.getReturnTypeNode?.()?.getText() || 'void';
  return `${name}(${params}): ${ret}`;
}

/**
 * Build an IR node for a class declaration.
 */
function irClass(cls, parentNamespace, parentSlug) {
  const name = cls.getName();
  const qualifiedName = parentNamespace ? `${parentNamespace}.${name}` : name;
  const slugPath = parentSlug ? `${parentSlug}/${toKebab(name)}` : toKebab(name);

  const members = {
    constructors: [],
    methods: [],
    properties: [],
    accessors: [],
  };

  for (const m of [...cls.getConstructors(), ...cls.getMembers()]) {
    const ir = irClassMember(m);
    if (!ir) continue;
    if (ir.kind === 'constructor') members.constructors.push(ir);
    else if (ir.kind === 'method') members.methods.push(ir);
    else if (ir.kind === 'property') members.properties.push(ir);
    else if (ir.kind === 'accessor') members.accessors.push(ir);
  }

  return {
    kind: 'class',
    name,
    qualifiedName,
    parentNamespace: parentNamespace || null,
    slug: slugPath,
    pagePath: `voxengine/${slugPath}.mdx`,
    jsDoc: extractJsDoc(cls.getJsDocs()),
    members,
    inheritedMembers: {
      methods: [],
    },
    extends: cls.getExtends()?.getText(),
    implements: cls.getImplements()?.map((i) => i.getText()) || [],
  };
}

function irInterface(ifc, parentNamespace, parentSlug) {
  const name = ifc.getName();
  const qualifiedName = parentNamespace ? `${parentNamespace}.${name}` : name;
  const slugPath = parentSlug ? `${parentSlug}/${toKebab(name)}` : toKebab(name);
  const members = {
    methods: [],
    properties: [],
  };

  for (const m of ifc.getMembers()) {
    const ir = irClassMember(m);
    if (!ir) continue;
    if (ir.kind === 'method') members.methods.push(ir);
    else if (ir.kind === 'property') members.properties.push(ir);
  }

  return {
    kind: 'interface',
    name,
    qualifiedName,
    parentNamespace: parentNamespace || null,
    slug: slugPath,
    pagePath: `voxengine/${slugPath}.mdx`,
    jsDoc: extractJsDoc(ifc.getJsDocs()),
    members,
    inheritedMembers: {
      methods: [],
      properties: [],
    },
    extends: ifc.getExtends?.().map((e) => e.getText()) || [],
  };
}

function irEnum(en, parentNamespace, parentSlug) {
  const name = en.getName();
  const qualifiedName = parentNamespace ? `${parentNamespace}.${name}` : name;
  const slugPath = parentSlug ? `${parentSlug}/${toKebab(name)}` : toKebab(name);

  const values = en.getMembers().map((m) => {
    const value = m.getValue();
    const jsDoc = extractJsDoc(m.getJsDocs?.() || []);
    return {
      name: m.getName(),
      value: typeof value === 'string' ? `'${value}'` : String(value ?? ''),
      jsDoc,
    };
  });

  return {
    kind: 'enum',
    name,
    qualifiedName,
    parentNamespace: parentNamespace || null,
    slug: slugPath,
    pagePath: `voxengine/${slugPath}.mdx`,
    jsDoc: extractJsDoc(en.getJsDocs()),
    values,
  };
}

function irFunction(fn, parentNamespace) {
  const name = fn.getName();
  const qualifiedName = parentNamespace ? `${parentNamespace}.${name}` : name;
  return {
    kind: 'function',
    name,
    qualifiedName,
    parentNamespace: parentNamespace || null,
    jsDoc: extractJsDoc(fn.getJsDocs()),
    signatures: collectOverloadSignatures(fn),
  };
}

function functionDedupeKey(fn) {
  const signatures = (fn.signatures || []).map((signature) => signature.text).join(' || ');
  return `${fn.qualifiedName || fn.name}::${signatures}`;
}

/**
 * Ambient `.d.ts` files sometimes repeat the same function in a later namespace
 * block. Keep one declaration, preferring the copy with the longer description.
 */
function dedupeFunctions(functions) {
  const byKey = new Map();
  for (const fn of functions) {
    const key = functionDedupeKey(fn);
    const previous = byKey.get(key);
    if (!previous) {
      byKey.set(key, fn);
      continue;
    }
    const previousDoc = previous.jsDoc?.description || '';
    const nextDoc = fn.jsDoc?.description || '';
    if (nextDoc.length > previousDoc.length) byKey.set(key, fn);
  }
  return [...byKey.values()];
}

function irTypeAlias(ta, parentNamespace) {
  const name = ta.getName();
  return {
    kind: 'type',
    name,
    qualifiedName: parentNamespace ? `${parentNamespace}.${name}` : name,
    parentNamespace: parentNamespace || null,
    jsDoc: extractJsDoc(ta.getJsDocs()),
    definition: ta.getTypeNode?.()?.getText() || ta.getType().getText(),
  };
}

function jsDocForVariable(decl) {
  const fromDecl = extractJsDoc(decl.getJsDocs?.() || []);
  if (fromDecl.description || fromDecl.private || fromDecl.deprecated) return fromDecl;
  const stmt = decl.getVariableStatement?.();
  return extractJsDoc(stmt?.getJsDocs?.() || []);
}

function isPrivateConst(decl) {
  const name = decl.getName?.();
  if (isPrivateName(name)) return true;
  if (isPrivate(decl)) return true;
  const stmt = decl.getVariableStatement?.();
  return !!stmt && isPrivate(stmt);
}

function irConst(decl, parentNamespace) {
  const name = decl.getName();
  const qualifiedName = parentNamespace ? `${parentNamespace}.${name}` : name;
  const typeNode = decl.getTypeNode?.();
  return {
    kind: 'const',
    name,
    qualifiedName,
    parentNamespace: parentNamespace || null,
    type: typeNode ? typeNode.getText() : decl.getType?.().getText() || 'any',
    jsDoc: jsDocForVariable(decl),
  };
}

/**
 * Build an IR node for a merged namespace (all blocks unified).
 *
 * Produces children IR for every public class, enum, const, and sub-namespace
 * it contains. Interfaces, type aliases and functions stay embedded in the
 * namespace IR (rendered inline on its page).
 */
function irNamespace({ name, blocks }, parentNamespace, parentSlug) {
  const qualifiedName = parentNamespace ? `${parentNamespace}.${name}` : name;
  const slugPath = parentSlug ? `${parentSlug}/${toKebab(name)}` : toKebab(name);

  const children = collectNamespaceChildren(blocks);

  // JSDoc: pick from the first block that has any.
  let nsJsDoc = { description: '', examples: [], params: [], tags: [] };
  for (const b of blocks) {
    const jd = extractJsDoc(b.getJsDocs?.() || []);
    if (jd.description) {
      nsJsDoc = jd;
      break;
    }
  }

  const classIR = [];
  const privateClassIR = [];
  for (const c of children.classes) {
    const ir = irClass(c, qualifiedName, slugPath);
    if (isPrivate(c)) privateClassIR.push(ir);
    else classIR.push(ir);
  }
  const enumIR = children.enums
    .filter((e) => !isPrivate(e))
    .map((e) => irEnum(e, qualifiedName, slugPath));
  const interfaceIR = [];
  const privateInterfaceIR = [];
  for (const i of children.interfaces) {
    const ir = irInterface(i, qualifiedName, slugPath);
    if (isPrivate(i)) privateInterfaceIR.push(ir);
    else interfaceIR.push(ir);
  }
  const functionIR = dedupeFunctions(children.functions
    .filter((f) => !isPrivate(f))
    .map((f) => irFunction(f, qualifiedName)));
  const typeIR = children.typeAliases
    .filter((t) => !isPrivate(t))
    .map((t) => irTypeAlias(t, qualifiedName));

  const seenConsts = new Set();
  const constIR = [];
  for (const decl of children.variables) {
    const constName = decl.getName?.();
    if (!constName || seenConsts.has(constName) || isPrivateConst(decl)) continue;
    seenConsts.add(constName);
    constIR.push(irConst(decl, qualifiedName));
  }

  const subNamespaces = mergeNamespaceBlocks(children.subModules)
    .filter(({ name }) => !isPrivateName(name))
    .map((grp) => irNamespace(grp, qualifiedName, slugPath));

  return {
    kind: 'namespace',
    name,
    qualifiedName,
    parentNamespace: parentNamespace || null,
    slug: slugPath,
    pagePath: `voxengine/${slugPath}/index.mdx`,
    jsDoc: nsJsDoc,
    classes: classIR,
    privateClasses: privateClassIR,
    interfaces: interfaceIR,
    privateInterfaces: privateInterfaceIR,
    enums: enumIR,
    functions: functionIR,
    typeAliases: typeIR,
    constants: constIR,
    subNamespaces,
  };
}

/**
 * Public entry point.
 */
export function parseVoxEngineTypings(dtsPath) {
  const project = new Project({ skipAddingFilesFromTsConfig: true });
  const sf = project.addSourceFileAtPath(dtsPath);

  // VoxEngine version banner is in a leading JSDoc.
  const banner = sf.getStatementsWithComments()[0]?.getText?.() || '';
  const versionMatch = /VoxEngine version:\s*([0-9.]+)/.exec(banner);
  const voxengineVersion = versionMatch?.[1];

  const topClassEntries = sf.getClasses().map((c) => ({
    ir: irClass(c, null, null),
    public: !isPrivate(c),
  }));
  const topInterfaceEntries = sf.getInterfaces().map((i) => ({
    ir: irInterface(i, null, null),
    public: !isPrivate(i),
  }));
  const topEnums = sf.getEnums().filter((e) => !isPrivate(e));
  const topFunctions = sf.getFunctions().filter((f) => !isPrivate(f));
  const topTypeAliases = sf.getTypeAliases().filter((t) => !isPrivate(t));

  const mergedNamespaces = mergeNamespaceBlocks(sf.getModules()).filter(
    ({ name }) => !isPrivateName(name),
  );

  const classes = topClassEntries.filter((entry) => entry.public).map((entry) => entry.ir);
  const privateClasses = topClassEntries.filter((entry) => !entry.public).map((entry) => entry.ir);
  const enums = topEnums.map((e) => irEnum(e, null, null));
  const namespaces = mergedNamespaces.map((grp) => irNamespace(grp, null, null));
  const interfaces = topInterfaceEntries.filter((entry) => entry.public).map((entry) => entry.ir);
  const privateInterfaces = topInterfaceEntries.filter((entry) => !entry.public).map((entry) => entry.ir);
  const functions = dedupeFunctions(topFunctions.map((f) => irFunction(f, null)));
  const types = topTypeAliases.map((t) => irTypeAlias(t, null));

  attachInheritedMembers([...classes, ...privateClasses], namespaces);
  attachInheritedInterfaceMembers([...interfaces, ...privateInterfaces], namespaces);

  // Build slug map for cross-referencing inside JSDoc text.
  const slugMap = new Map();
  function recordSlug(ir) {
    if (!ir.slug) return;
    slugMap.set(ir.qualifiedName, `${VOXENGINE_BASE}/${ir.slug}`);
  }

  classes.forEach(recordSlug);
  enums.forEach(recordSlug);
  namespaces.forEach(function walkNs(ns) {
    recordSlug(ns);
    ns.classes.forEach(recordSlug);
    ns.enums.forEach(recordSlug);
    for (const constant of ns.constants || []) {
      const anchor = toMemberAnchor(constant.name);
      if (!anchor) continue;
      slugMap.set(constant.qualifiedName, `${VOXENGINE_BASE}/${ns.slug}#${anchor}`);
    }
    ns.subNamespaces.forEach(walkNs);
  });

  const globalsSlug = SCENARIO_GLOBALS_SLUG;
  const occupiedSlugs = new Set([...slugMap.keys()]);
  for (const fn of functions) {
    const anchor = toMemberAnchor(fn.name);
    if (!anchor) continue;
    slugMap.set(fn.qualifiedName || fn.name, `${VOXENGINE_BASE}/${globalsSlug}#${anchor}`);
  }
  for (const ta of types) {
    const key = ta.qualifiedName || ta.name;
    if (occupiedSlugs.has(key) || slugMap.has(key)) continue;
    if (ta.name === 'IVRPrompt' || ta.name.startsWith('IVR')) continue;
    const anchor = toMemberAnchor(ta.name);
    if (!anchor) continue;
    slugMap.set(key, `${VOXENGINE_BASE}/${globalsSlug}#${anchor}`);
  }

  return {
    voxengineVersion,
    classes,
    privateClasses,
    enums,
    namespaces,
    interfaces,
    privateInterfaces,
    functions,
    typeAliases: types,
    slugMap,
  };
}

function attachInheritedMembers(topClasses, namespaces) {
  const allClasses = collectAllClasses(topClasses, namespaces);
  const byQualifiedName = new Map();
  const byName = new Map();

  for (const cls of allClasses) {
    byQualifiedName.set(cls.qualifiedName, cls);
    if (!byName.has(cls.name)) byName.set(cls.name, []);
    byName.get(cls.name).push(cls);
  }

  const cache = new Map();

  function resolveBaseClass(cls) {
    if (!cls.extends) return null;
    const baseName = cls.extends.replace(/<.*$/, '').trim();
    if (!baseName) return null;

    const candidates = [];
    if (cls.parentNamespace && !baseName.includes('.')) {
      candidates.push(`${cls.parentNamespace}.${baseName}`);
    }
    candidates.push(baseName);

    for (const candidate of candidates) {
      const match = byQualifiedName.get(candidate);
      if (match) return match;
    }

    const sameName = byName.get(baseName);
    return sameName?.length === 1 ? sameName[0] : null;
  }

  function inheritedMethodsFor(cls, stack = new Set()) {
    if (cache.has(cls.qualifiedName)) return cache.get(cls.qualifiedName);
    if (stack.has(cls.qualifiedName)) return [];

    const base = resolveBaseClass(cls);
    if (!base) {
      cache.set(cls.qualifiedName, []);
      return [];
    }

    stack.add(cls.qualifiedName);
    const methodMap = new Map();

    for (const method of inheritedMethodsFor(base, stack)) {
      if (!methodMap.has(method.name)) methodMap.set(method.name, method);
    }

    for (const method of base.members.methods) {
      if (!methodMap.has(method.name)) {
        methodMap.set(method.name, {
          ...method,
          inheritedFrom: base.qualifiedName,
        });
      }
    }

    stack.delete(cls.qualifiedName);

    const ownMethodNames = new Set(cls.members.methods.map((m) => m.name));
    const inherited = [...methodMap.values()].filter((method) => !ownMethodNames.has(method.name));
    cache.set(cls.qualifiedName, inherited);
    return inherited;
  }

  for (const cls of allClasses) {
    cls.inheritedMembers.methods = inheritedMethodsFor(cls);
  }
}

function collectAllClasses(topClasses, namespaces) {
  const classes = [...topClasses];

  function walkNamespace(ns) {
    classes.push(...ns.classes, ...(ns.privateClasses || []));
    ns.subNamespaces.forEach(walkNamespace);
  }

  namespaces.forEach(walkNamespace);
  return classes;
}

function attachInheritedInterfaceMembers(topInterfaces, namespaces) {
  const allInterfaces = collectAllInterfaces(topInterfaces, namespaces);
  const byQualifiedName = new Map();
  const byName = new Map();

  for (const ifc of allInterfaces) {
    byQualifiedName.set(ifc.qualifiedName, ifc);
    if (!byName.has(ifc.name)) byName.set(ifc.name, []);
    byName.get(ifc.name).push(ifc);
  }

  const cache = new Map();

  function resolveBaseInterface(ifc, extendsName) {
    const baseName = extendsName.replace(/<.*$/, '').trim();
    if (!baseName) return null;

    const candidates = [];
    if (ifc.parentNamespace && !baseName.includes('.')) {
      candidates.push(`${ifc.parentNamespace}.${baseName}`);
    }
    candidates.push(baseName);

    for (const candidate of candidates) {
      const match = byQualifiedName.get(candidate);
      if (match) return match;
    }

    const sameName = byName.get(baseName);
    return sameName?.length === 1 ? sameName[0] : null;
  }

  function inheritedFor(ifc, stack = new Set()) {
    if (cache.has(ifc.qualifiedName)) return cache.get(ifc.qualifiedName);
    if (stack.has(ifc.qualifiedName)) return { methods: [], properties: [] };

    stack.add(ifc.qualifiedName);
    const methods = new Map();
    const properties = new Map();

    for (const extendsName of ifc.extends || []) {
      const base = resolveBaseInterface(ifc, extendsName);
      if (!base) continue;

      const inherited = inheritedFor(base, stack);
      for (const method of inherited.methods) {
        if (!methods.has(method.name)) methods.set(method.name, method);
      }
      for (const property of inherited.properties) {
        if (!properties.has(property.name)) properties.set(property.name, property);
      }

      for (const method of base.members.methods) {
        if (!methods.has(method.name)) {
          methods.set(method.name, {
            ...method,
            inheritedFrom: base.qualifiedName,
          });
        }
      }
      for (const property of base.members.properties) {
        if (!properties.has(property.name)) {
          properties.set(property.name, {
            ...property,
            inheritedFrom: base.qualifiedName,
          });
        }
      }
    }

    stack.delete(ifc.qualifiedName);

    const ownMethodNames = new Set(ifc.members.methods.map((m) => m.name));
    const ownPropertyNames = new Set(ifc.members.properties.map((p) => p.name));
    const inherited = {
      methods: [...methods.values()].filter((method) => !ownMethodNames.has(method.name)),
      properties: [...properties.values()].filter((property) => !ownPropertyNames.has(property.name)),
    };
    cache.set(ifc.qualifiedName, inherited);
    return inherited;
  }

  for (const ifc of allInterfaces) {
    ifc.inheritedMembers = inheritedFor(ifc);
  }
}

function collectAllInterfaces(topInterfaces, namespaces) {
  const interfaces = [...topInterfaces];

  function walkNamespace(ns) {
    interfaces.push(...ns.interfaces, ...(ns.privateInterfaces || []));
    ns.subNamespaces.forEach(walkNamespace);
  }

  namespaces.forEach(walkNamespace);
  return interfaces;
}

/**
 * All interface fields in declaration order (own members override inherited by name),
 * including properties from extended interfaces.
 * @param {object} interfaceIr - IR node from {@link irInterface}
 * @returns {Array<object>}
 */
export function getInterfaceFieldsFlat(interfaceIr) {
  if (!interfaceIr) return [];
  const byName = new Map();
  for (const property of [
    ...(interfaceIr.inheritedMembers?.properties || []),
    ...(interfaceIr.members?.properties || []),
  ]) {
    byName.set(property.name, property);
  }
  return [...byName.values()];
}
