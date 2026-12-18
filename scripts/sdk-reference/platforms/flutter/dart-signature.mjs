/** Dart signatures for the published Flutter VoxDoc snapshot. */

const NBSP = '&#160;';

export function dartParameterFlags(parameter) {
  const properties = parameter?.properties && !Array.isArray(parameter.properties) ? parameter.properties : {};
  const attributes = parameter?.attributes && !Array.isArray(parameter.attributes) ? parameter.attributes : {};
  return {
    named: properties.named === true,
    optional: properties.optional === true || attributes.optional === true || parameter?.optional === true,
    defaultValue: Object.hasOwn(properties, 'defaultValue') ? properties.defaultValue : undefined,
  };
}

export function partitionDartParameters(params, fqdn = '') {
  const positionalRequired = [];
  const positionalOptional = [];
  const named = [];
  let phase = 'required';
  for (const parameter of params || []) {
    const flags = dartParameterFlags(parameter);
    if (!flags.named) {
      if (phase === 'named') throw new Error(`Positional parameter after named parameters at ${fqdn}: ${parameter.title}`);
      if (flags.optional) {
        phase = 'optional';
        positionalOptional.push(parameter);
      } else if (phase === 'optional') {
        throw new Error(`Required positional parameter after an optional positional parameter at ${fqdn}: ${parameter.title}`);
      } else positionalRequired.push(parameter);
    } else {
      if (positionalOptional.length) throw new Error(`Named and optional positional parameters cannot be combined at ${fqdn}: ${parameter.title}`);
      phase = 'named';
      named.push(parameter);
    }
  }
  return { positionalRequired, positionalOptional, named };
}

function formatTypes(types, env) {
  const raw = (types || []).filter(Boolean).join(' | ');
  if (!raw) return { plain: '', html: '' };
  return { plain: env.plainType(raw), html: env.typeHtml(raw) };
}

function renderPiece(parameter, env, fqdn) {
  const flags = dartParameterFlags(parameter);
  if (!flags.optional && flags.defaultValue !== undefined) {
    throw new Error(`Required Dart parameter has a default at ${fqdn}: ${parameter.title}`);
  }
  const type = formatTypes(parameter.types, env);
  if (!type.plain) throw new Error(`Dart parameter is missing a type at ${fqdn}: ${parameter.title}`);
  const required = flags.named && !flags.optional;
  const def = flags.defaultValue !== undefined ? ` = ${flags.defaultValue}` : '';
  const plain = `${required ? 'required ' : ''}${type.plain} ${parameter.title}${def}`;
  const htmlType = `<span className="sdk-reference-token-type">${type.html}</span>`;
  const html = `${required ? `${env.keyword('required')}${NBSP}` : ''}${htmlType}${NBSP}${env.escapeMd(parameter.title)}${flags.defaultValue !== undefined ? `${NBSP}=${NBSP}${env.escapeMd(String(flags.defaultValue))}` : ''}`;
  return { parameter, plain, html, extracted: null };
}

function renderList(params, env, fqdn) {
  const pieces = params.map(parameter => renderPiece(parameter, env, fqdn));
  const plainInline = pieces.map(piece => piece.plain).join(', ');
  if (pieces.length < 2 || plainInline.length <= 60) {
    return { pieces, plain: plainInline, html: pieces.map(piece => piece.html).join(`,${NBSP}`) };
  }
  return {
    pieces,
    plain: `\n    ${pieces.map(piece => piece.plain).join(',\n    ')}\n`,
    html: `<br />&#160;&#160;&#160;&#160;${pieces.map(piece => piece.html).join(',<br />&#160;&#160;&#160;&#160;')}<br />`,
  };
}

function enclose(group, open, close) {
  const htmlOpen = open === '{' ? '&#123;' : open === '[' ? '&#91;' : open;
  const htmlClose = close === '}' ? '&#125;' : close === ']' ? '&#93;' : close;
  return { plain: `${open}${group.plain}${close}`, html: `${htmlOpen}${group.html}${htmlClose}`, pieces: group.pieces };
}

export function dartParameterList(node, env) {
  const fqdn = node.fqdn || node.title || '';
  const groups = partitionDartParameters(node.params, fqdn);
  const chunks = [];
  if (groups.positionalRequired.length) chunks.push(renderList(groups.positionalRequired, env, fqdn));
  if (groups.positionalOptional.length) chunks.push(enclose(renderList(groups.positionalOptional, env, fqdn), '[', ']'));
  if (groups.named.length) chunks.push(enclose(renderList(groups.named, env, fqdn), '{', '}'));
  return {
    plain: chunks.map(chunk => chunk.plain).join(', '),
    html: chunks.map(chunk => chunk.html).join(`,${NBSP}`),
    parameters: chunks.flatMap(chunk => chunk.pieces),
  };
}

function objectAttributes(node) {
  return node.attributes && !Array.isArray(node.attributes) ? node.attributes : {};
}

/** Published camelCase fragment when the canonical heading id is the lowercased FQDN leaf. */
export function dartLegacyAnchor(node, anchor) {
  const title = String(node?.title || '');
  if (title === anchor || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(title)) return '';
  return `<a className="sdk-reference-anchor" id="${title}" />\n\n`;
}

export function createDartRenderer(env) {
  function callableSignature(node) {
    const list = dartParameterList(node, env);
    if (node.kind === 'constructor') {
      return {
        plain: `${node.title}(${list.plain})`,
        html: `${env.escapeMd(node.title)}(${list.html})`,
        parameters: list.parameters,
      };
    }
    const returns = formatTypes(node.returns, env);
    return {
      plain: `${returns.plain ? `${returns.plain} ` : ''}${node.title}(${list.plain})`,
      html: `${returns.html ? `<span className="sdk-reference-token-type">${returns.html}</span>${NBSP}` : ''}${env.escapeMd(node.title)}(${list.html})`,
      parameters: list.parameters,
    };
  }

  function typeDeclaration(node) {
    if (node.kind === 'typedef') {
      const list = dartParameterList(node, env);
      const returns = formatTypes(node.returns, env);
      const returnPlain = returns.plain || 'void';
      const returnHtml = returns.html || 'void';
      return {
        plain: `typedef ${node.title} = ${returnPlain} Function(${list.plain});`,
        html: `${env.keyword('typedef')}${NBSP}${env.escapeMd(node.title)}${NBSP}=${NBSP}<span className="sdk-reference-token-type">${returnHtml}</span>${NBSP}${env.keyword('Function')}(${list.html});`,
      };
    }
    if (node.kind === 'class' || node.kind === 'enum') {
      return {
        plain: `${node.kind} ${node.title}`,
        html: `${env.keyword(node.kind)}${NBSP}${env.escapeMd(node.title)}`,
      };
    }
    return null;
  }

  function propertySignature(node) {
    if (node.kind === 'const') {
      if (node.dartOwner === 'enum') {
        return { plain: node.title, html: env.escapeMd(node.title), extracted: null, optionalInSignature: false };
      }
      if (node.dartOwner !== 'class') throw new Error(`Dart const without an enum or class owner: ${node.fqdn}`);
      const isStatic = objectAttributes(node).static === true;
      const words = isStatic ? ['static', 'const'] : ['const'];
      return {
        plain: `${words.join(' ')} ${node.title}`,
        html: `${words.map(word => env.keyword(word)).join(NBSP)}${NBSP}${env.escapeMd(node.title)}`,
        extracted: null,
        optionalInSignature: false,
      };
    }
    const type = formatTypes(node.types?.length ? node.types : node.returns, env);
    return {
      plain: `${type.plain ? `${type.plain} ` : ''}${node.title}`,
      html: `${type.html ? `<span className="sdk-reference-token-type">${type.html}</span>${NBSP}` : ''}${env.escapeMd(node.title)}`,
      extracted: null,
      optionalInSignature: false,
    };
  }

  return { callableSignature, typeDeclaration, propertySignature };
}
