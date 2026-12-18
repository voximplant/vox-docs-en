const escape = text => String(text)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('{', '&#123;').replaceAll('}', '&#125;')
  .replace(/[\\`*_\[\]]/g, '\\$&');

const keywordPattern = /\b(nil|true|false|async|throws|rethrows|some|any|inout)\b/g;
const tokenClasses = {
  keyword: 'keyword',
  attribute: 'attribute',
  typeIdentifier: 'type',
};

function highlighted(token, text, highlight) {
  const escaped = escape(text);
  if (!highlight) return escaped;
  const kind = tokenClasses[token.kind];
  if (kind) return `<span className="sdk-reference-token-${kind}">${escaped}</span>`;
  return token.kind === 'text' ? escaped.replace(keywordPattern, '<span className="sdk-reference-token-keyword">$1</span>') : escaped;
}

/** Locate only the declaration's argument list, skipping @objc selector attributes. */
function argumentBreaks(tokens, lineLength) {
  if (tokens.reduce((size, token) => size + token.text.length, 0) <= lineLength) return new Map();
  const symbol = tokens.findIndex(token => token.kind === 'identifier' || (token.kind === 'keyword' && ['init', 'subscript'].includes(token.text)));
  if (symbol < 0) return new Map();
  const positions = new Map();
  const stack = [];
  let started = false;
  for (let tokenIndex = symbol + 1; tokenIndex < tokens.length; tokenIndex++) {
    const token = tokens[tokenIndex];
    if (token.kind !== 'text') continue;
    for (let index = 0; index < token.text.length; index++) {
      const char = token.text[index];
      if (!started) {
        if (char !== '(') continue;
        started = true;
        stack.push(')');
        positions.set(`${tokenIndex}:${index + 1}`, 'argument');
        continue;
      }
      if (char === ',' && stack.length === 1) positions.set(`${tokenIndex}:${index + 1}`, 'argument');
      if (['(', '[', '<'].includes(char)) stack.push({ '(': ')', '[': ']', '<': '>' }[char]);
      else if (char === stack.at(-1) && !(char === '>' && token.text[index - 1] === '-')) {
        stack.pop();
        if (!stack.length) {
          positions.set(`${tokenIndex}:${index}`, 'closing');
          return positions;
        }
      }
    }
  }
  return new Map();
}

/** Keep native Markdown links while formatting Swift tokens as one declaration. */
export function renderSwiftSignature(tokens, resolveToken, { multiline = true, highlight = true, lineLength = 100 } = {}) {
  const breaks = multiline ? argumentBreaks(tokens, lineLength) : new Map();
  let trimLeading = false;
  const result = [];
  for (const [tokenIndex, token] of tokens.entries()) {
    const url = resolveToken(token);
    if (url) {
      result.push(`[${highlighted(token, token.text, highlight)}](${url})`);
      trimLeading = false;
      continue;
    }
    let start = 0;
    for (let index = 0; index <= token.text.length; index++) {
      const kind = breaks.get(`${tokenIndex}:${index}`);
      if (!kind && index < token.text.length) continue;
      const text = token.text.slice(start, index);
      const visible = trimLeading ? text.trimStart() : text;
      if (visible) trimLeading = false;
      result.push(highlighted(token, visible, highlight));
      if (kind) {
        result.push(kind === 'argument' ? '<br />&#160;&#160;&#160;&#160;' : '<br />');
        trimLeading = true;
      }
      start = index;
    }
  }
  return result.join('');
}

/** DocC descriptions omit type metadata, so read the matching Swift parameter. */
export function extractParameterType(tokens, name) {
  let index = tokens.findIndex(token => token.kind === 'internalParam' && token.text === name);
  if (index < 0) index = tokens.findIndex(token => token.kind === 'externalParam' && token.text === name);
  if (index < 0) return [];
  const rest = tokens.slice(index + 1);
  const colon = rest.findIndex(token => token.kind === 'text' && token.text.includes(':'));
  if (colon < 0) return [];
  const type = [];
  const stack = [];
  const closing = { '(': ')', '[': ']', '<': '>' };
  for (const [i, token] of rest.slice(colon).entries()) {
    const text = i === 0 ? token.text.slice(token.text.indexOf(':') + 1).trimStart() : token.text;
    let end = 0;
    for (; end < text.length; end++) {
      const char = text[end];
      if (!stack.length && /[),=]/.test(char)) break;
      if (Object.hasOwn(closing, char)) stack.push(closing[char]);
      else if (char === stack.at(-1) && !(char === '>' && text[end - 1] === '-')) stack.pop();
    }
    if (end) type.push({ ...token, text: text.slice(0, end) });
    if (end < text.length) break;
  }
  return type;
}
