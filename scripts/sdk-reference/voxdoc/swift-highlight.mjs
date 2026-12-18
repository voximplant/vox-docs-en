/**
 * Swift and Objective-C signature HTML for iOS SDK v2.
 * Page chrome stays in render.mjs.
 * Spaces between adjacent spans are &#160; because Fern drops a normal space.
 * Braces are entities so MDX does not parse them as expressions.
 */

const NBSP = '&#160;';
const TYPE_WORDS = new Set([
  'void', 'Void', 'BOOL', 'Bool', 'instancetype', 'id', 'SEL', 'Self',
  'NSInteger', 'NSUInteger', 'NSTimeInterval', 'float', 'double', 'int',
  'long', 'short', 'char', 'unsigned', 'signed',
]);
const SWIFT_METHOD = /^(init|[A-Za-z_]\w*)\((.*)\)$/;

function escapeText(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('{', '&#123;')
    .replaceAll('}', '&#125;')
    .replace(/[\\`*_[\] ]/g, match => (match === ' ' ? match : `\\${match}`));
}

function keyword(word) {
  return `<span className="sdk-reference-token-keyword">${word}</span>`;
}

function joinSpaced(parts) {
  return parts.filter(part => part != null && part !== '').join(NBSP);
}

/**
 * A Markdown link ends at `](` . A `]` or a `[` that is not itself a link
 * belongs to a Swift array or dictionary, so the collection brackets stay
 * outside the link. Nested links are skipped only so parentheses in their
 * URL are not read as the closer.
 */
function readMarkdownLink(source, index) {
  if (source[index] !== '[') return null;
  let labelEnd = index + 1;
  while (labelEnd < source.length && source[labelEnd] !== '\n') {
    if (source[labelEnd] === '\\') { labelEnd += 2; continue; }
    if (source[labelEnd] === ']') {
      if (source[labelEnd + 1] === '(') break;
      return null;
    }
    if (source[labelEnd] === '[') {
      const nested = readMarkdownLink(source, labelEnd);
      if (!nested) return null;
      labelEnd = nested.end;
      continue;
    }
    labelEnd++;
  }
  if (source[labelEnd] !== ']' || source[labelEnd + 1] !== '(') return null;
  const targetStart = labelEnd + 2;
  let depth = 1;
  let cursor = targetStart;
  while (cursor < source.length && depth) {
    if (source[cursor] === '\\') { cursor += 2; continue; }
    if (source[cursor] === '(') depth++;
    else if (source[cursor] === ')') depth--;
    if (depth) cursor++;
  }
  if (depth) return null;
  const raw = source.slice(targetStart, cursor);
  const title = /^(\S+)(\s+["'][\s\S]*["'])$/.exec(raw);
  return {
    end: cursor + 1,
    label: source.slice(index + 1, labelEnd),
    target: title ? title[1] : raw,
    title: title?.[2] || '',
  };
}

function* swiftTypeLinks(text) {
  let index = 0;
  while (index < text.length) {
    if (text[index] === '[') {
      const link = readMarkdownLink(text, index);
      if (link) {
        yield { index, end: link.end, label: link.label, target: link.target, title: link.title };
        index = link.end;
        continue;
      }
    }
    index += 1;
  }
}

export function renderSwiftType(source) {
  const text = String(source ?? '');
  if (!text) return '';
  let html = '';
  let cursor = 0;
  for (const link of swiftTypeLinks(text)) {
    html += renderTypeChunk(text.slice(cursor, link.index));
    const target = link.target.replaceAll('<', '%3C').replaceAll('>', '%3E').replaceAll('{', '%7B').replaceAll('}', '%7D');
    html += `<span className="sdk-reference-token-type">[${escapeText(link.label)}](${target}${link.title})</span>`;
    cursor = link.end;
  }
  return html + renderTypeChunk(text.slice(cursor));
}

function renderTypeChunk(chunk) {
  return chunk.replace(/[A-Za-z_][\w]*|\?|\*|./g, token => {
    if (token === '?') return '?';
    if (token === '*') return '\\*';
    if (/^[A-Za-z_][\w]*$/.test(token) && (TYPE_WORDS.has(token) || /^[A-Z]/.test(token))) {
      return `<span className="sdk-reference-token-type">${escapeText(token)}</span>`;
    }
    if (/^[A-Za-z_][\w]*$/.test(token)) return escapeText(token);
    if (token === '<') return '&lt;';
    if (token === '>') return '&gt;';
    if (token === '{') return '&#123;';
    if (token === '}') return '&#125;';
    if (token === '&') return '&amp;';
    if (token === ' ' || token === '\n' || token === '\t') return NBSP;
    if ('\\`*_[]'.includes(token)) return `\\${token}`;
    return token;
  });
}

function plainType(source) {
  const text = String(source ?? '');
  let plain = '';
  let cursor = 0;
  for (const link of swiftTypeLinks(text)) {
    plain += text.slice(cursor, link.index) + link.label;
    cursor = link.end;
  }
  return plain + text.slice(cursor);
}

/** `weak var` is valid for an optional Swift instance property. Do not infer it from the name. */
function printsWeak(node, type) {
  const attributes = node.attributes;
  if (!attributes || attributes.weak !== true) return false;
  if (attributes.displayLanguage === 'objc') return false;
  if (attributes.readonly === true || attributes.static === true) return false;
  const plain = plainType(type).trimEnd();
  return plain.endsWith('?') || plain.endsWith('!');
}

function listed(node, key) {
  const value = node[key];
  if (Array.isArray(value)) return value.filter(Boolean).join(' | ');
  return value ? String(value) : '';
}

function parametersOf(node) {
  return (node.params || []).map(parameter => ({
    name: parameter.title || '',
    type: (parameter.types || []).join(' | '),
  }));
}

function swiftParameter(label, name, type) {
  if (!name && !type) return { plain: `${label}:`, html: `${escapeText(label)}:` };
  const rendered = renderSwiftType(type);
  const shown = plainType(type);
  if (label === '_') return { plain: `_ ${name}: ${shown}`, html: `_${NBSP}${escapeText(name)}:${NBSP}${rendered}` };
  if (label === name) return { plain: `${name}: ${shown}`, html: `${escapeText(name)}:${NBSP}${rendered}` };
  return {
    plain: `${label} ${name}: ${shown}`,
    html: `${escapeText(label)}${NBSP}${escapeText(name)}:${NBSP}${rendered}`,
  };
}

function swiftCallable({ name, labels, parameters, returns, isInit, isStatic, isClosure }) {
  const params = labels.map((label, index) => swiftParameter(label, parameters[index]?.name, parameters[index]?.type));
  const plainParams = params.map(item => item.plain).join(', ');
  const htmlParams = params.map(item => item.html).join(`,${NBSP}`);
  const voidReturn = !returns || returns === 'Void' || returns === 'void';
  const showReturn = isClosure || !voidReturn;
  const plainReturn = showReturn ? ` -> ${plainType(returns || 'Void')}` : '';
  const htmlReturn = showReturn ? `${NBSP}->${NBSP}${renderSwiftType(returns || 'Void')}` : '';
  const head = [];
  if (isStatic && !isInit) head.push('static');
  head.push(isInit ? 'init' : isClosure ? '' : 'func');
  const keywordHtml = head.filter(Boolean).map(keyword);
  const introducer = isClosure || isInit ? '' : escapeText(name);
  const plainHead = [isStatic && !isInit ? 'static' : '', isInit ? 'init' : isClosure ? '' : `func ${name}`].filter(Boolean).join(' ');
  const plain = isClosure
    ? `typealias ${name} = (${plainParams})${plainReturn}`
    : `${plainHead}(${plainParams})${plainReturn}`;
  const htmlHead = isClosure
    ? `${keyword('typealias')}${NBSP}${escapeText(name)}${NBSP}=${NBSP}`
    : `${joinSpaced(keywordHtml)}${introducer ? NBSP : ''}${introducer}`;
  return { plain, html: `${htmlHead}(${htmlParams})${htmlReturn}` };
}

function objcMethod(node) {
  const selector = node.title;
  const parameters = parametersOf(node);
  const returns = listed(node, 'returns') || 'void';
  const prefix = node.attributes?.static === true ? '+' : '-';
  let plain = `${prefix} (${plainType(returns)})`;
  let html = `${prefix} (${renderSwiftType(returns)})`;
  if (!String(selector).endsWith(':')) {
    if (parameters.length) throw new Error(`Objective-C selector ${selector} has parameters without colons`);
    return { plain: `${plain}${selector};`, html: `${html}${escapeText(selector)};`, parameters: node.params || [] };
  }
  const parts = selector.split(':').slice(0, -1);
  if (parts.length !== parameters.length) {
    throw new Error(`Objective-C selector ${selector} has ${parts.length} parts for ${parameters.length} parameters`);
  }
  parts.forEach((part, index) => {
    const parameter = parameters[index];
    const gap = index === 0 ? '' : NBSP;
    plain += `${index === 0 ? '' : ' '}${part}:(${plainType(parameter.type)})${parameter.name}`;
    html += `${gap}${escapeText(part)}:(${renderSwiftType(parameter.type)})${escapeText(parameter.name)}`;
  });
  return { plain: `${plain};`, html: `${html};`, parameters: node.params || [] };
}

function accessorClause(attributes) {
  // This export writes readonly:true and never readonly:false.
  // Absence is not evidence of a setter.
  if (attributes?.readonly === true) return '{ get }';
  if (attributes?.readonly === false) return '{ get set }';
  return '';
}

export function swiftCallableSignature(node) {
  if (node.attributes?.displayLanguage === 'objc') {
    const signature = objcMethod(node);
    return {
      plain: signature.plain,
      html: signature.html,
      parameters: (node.params || []).map(parameter => ({ parameter, extracted: null })),
    };
  }
  const title = typeof node.title === 'string' ? node.title : '';
  const match = SWIFT_METHOD.exec(title);
  if (!match) throw new Error(`Unparsed Swift method ${node.fqdn}: ${title}`);
  const labels = match[2] === '' ? [] : match[2].split(':').slice(0, -1);
  const documented = parametersOf(node);
  if (documented.length !== labels.length && documented.length !== 0) {
    throw new Error(`Swift label count does not match parameters at ${node.fqdn}`);
  }
  const parameters = labels.map((label, index) => documented[index] || { name: '', type: '' });
  const signature = swiftCallable({
    name: match[1],
    labels,
    parameters,
    returns: listed(node, 'returns'),
    isInit: match[1] === 'init',
    isStatic: node.attributes?.static === true,
    isClosure: false,
  });
  return {
    plain: signature.plain,
    html: signature.html,
    parameters: (node.params || []).map(parameter => ({ parameter, extracted: null })),
  };
}

export function swiftPropertySignature(node) {
  if (node.kind === 'const') {
    const plain = `case ${node.title}`;
    return {
      plain,
      html: `${keyword('case')}${NBSP}${escapeText(node.title)}`,
      extracted: null,
      readonlyInSignature: false,
      optionalInSignature: false,
    };
  }
  const type = listed(node, 'returns') || listed(node, 'types');
  const accessor = accessorClause(node.attributes);
  const accessorHtml = accessor
    ? `${NBSP}&#123;${NBSP}${accessor.split(' ').filter(word => word !== '{' && word !== '}').map(keyword).join(NBSP)}${NBSP}&#125;`
    : '';
  const weak = printsWeak(node, type);
  const plain = `${weak ? 'weak ' : ''}var ${node.title}: ${plainType(type)}${accessor ? ` ${accessor}` : ''}`;
  const introducer = weak ? `${keyword('weak')}${NBSP}${keyword('var')}` : keyword('var');
  const html = `${introducer}${NBSP}${escapeText(node.title)}:${NBSP}${renderSwiftType(type)}${accessorHtml}`;
  return {
    plain,
    html,
    extracted: null,
    readonlyInSignature: node.attributes?.readonly === true || node.attributes?.readonly === false,
    optionalInSignature: false,
  };
}

export function swiftTypeDeclaration(node) {
  if (node.kind === 'typedef') {
    const parameters = parametersOf(node);
    const signature = swiftCallable({
      name: node.title,
      labels: parameters.map(parameter => parameter.name),
      parameters,
      returns: listed(node, 'returns') || 'Void',
      isInit: false,
      isStatic: false,
      isClosure: true,
    });
    return signature;
  }
  const word = node.kind === 'protocol' ? 'protocol' : node.kind === 'enum' ? 'enum' : node.kind === 'class' ? 'class' : '';
  if (!word) return null;
  return {
    plain: `${word} ${node.title}`,
    html: `${keyword(word)}${NBSP}${escapeText(node.title)}`,
  };
}
