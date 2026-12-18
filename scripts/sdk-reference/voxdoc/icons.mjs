/** Sidebar icons for SDKs that set kindIcons. Web v5 keeps applyWebSdkIcons. */

export const SYMBOL_ICONS = {
  class: './docs/assets/sdk-icons/class.svg',
  interface: './docs/assets/sdk-icons/interface.svg',
  enum: './docs/assets/sdk-icons/enum.svg',
  typedef: './docs/assets/sdk-icons/typedef.svg',
  function: './docs/assets/sdk-icons/function.svg',
  method: './docs/assets/sdk-icons/function.svg',
  error_class: './docs/assets/sdk-icons/error.svg',
  const: './docs/assets/sdk-icons/const.svg',
  constants: './docs/assets/sdk-icons/const.svg',
  prop: './docs/assets/sdk-icons/const.svg',
  object: './docs/assets/sdk-icons/class.svg',
};

/** Thematic icon for a nested folder. L2 modules keep their own icons. */
export function sdkFolderIcon(title) {
  const name = String(title ?? '');
  if (name === 'Errors' || name.endsWith('Errors')) return 'fa-duotone fa-circle-exclamation';
  if (name === 'Events' || name.endsWith('Events')) return 'fa-duotone fa-bolt';
  if (name === 'Logger') return 'fa-duotone fa-file-lines';
  if (name === 'Watchable') return 'fa-duotone fa-eye';
  return 'fa-duotone fa-folder';
}

/**
 * Give nested folders, nested overviews, and symbol pages an icon.
 * No-op unless `config.kindIcons` is set. Web v5 icons come from
 * `applyWebSdkIcons` and must not be rewritten here.
 */
export function applyKindIcons(navigation, model) {
  if (!model?.config?.kindIcons) return navigation;
  const folderIcon = model.config.folderIcon || sdkFolderIcon;
  const kindByPath = new Map();
  for (const record of model.records || []) {
    if (!record.isPage) continue;
    kindByPath.set(`docs/pages/api-reference/${model.config.route}/${record.file}`, record.raw.kind);
  }
  function visit(node, nested) {
    if (node.section) {
      if (!node.icon) node.icon = folderIcon(node.section);
      if (Array.isArray(node.contents)) {
        const contents = node.contents.map(child => visit(child, true));
        delete node.contents;
        node.contents = contents;
      }
      return node;
    }
    if (!node.page) return node;
    if (nested && node.page === 'Overview' && node.slug === 'overview') {
      node.icon = 'fa-duotone fa-book-open';
      return node;
    }
    if (node.icon) return node;
    const kind = kindByPath.get(node.path);
    const icon = model.config.symbolIcons?.[kind] || SYMBOL_ICONS[kind];
    if (!icon) throw new Error(`Missing SDK sidebar icon for ${node.page} (${node.path}, kind ${kind || 'unknown'})`);
    node.icon = icon;
    return node;
  }
  for (const node of navigation.contents || []) visit(node, false);
  return navigation;
}
