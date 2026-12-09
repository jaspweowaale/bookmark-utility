// Collapsible folder-tree navigation, shared by both distributions. Pure
// tree-building here; rendering takes plain callbacks so each caller keeps
// owning its own selection/collapse state (same adapter-free pattern as
// the rest of src/*.js -- no DOM framework, no hidden state in this file).

import { i18n } from './i18n.js';

// flatEntries: the same {id, parentId, isFolder, title, path} shape
// bookmarks.js/the portable import parser already produce. Returns a
// nested array of {id, parentId, title, fullPath, key, children}.
//
// Keyed by id/parentId, NOT by name or path: two folders can legitimately
// share an identical title, even as direct siblings (chrome.bookmarks
// enforces no uniqueness), and two folders in different locations commonly
// share a title ("Work", "Misc", ...). A name-keyed tree would conflate any
// such pair into one node and silently misattribute one folder's
// descendants to the other. `key` is simply the folder's own id -- unique
// by construction, so that can never happen here.
export function buildFolderTree(flatEntries) {
  const byId = new Map();
  const root = { id: null, children: [] };
  for (const f of flatEntries.filter((e) => e.isFolder)) {
    // Skip the browser extension's synthetic Chrome root node: it is the
    // one and only folder entry with BOTH an empty title AND an empty
    // path (chrome.bookmarks.getTree()'s invisible container above
    // "Bookmarks bar"/"Other bookmarks"/"Mobile bookmarks" -- those three
    // are fixed, un-renameable top-level containers the browser itself
    // creates, so a real user-made folder can never land here with this
    // exact signature). A genuine unnamed folder anywhere else always has
    // a non-empty path (it must live inside one of those three, or inside
    // another real folder), so this never hides real content -- only
    // the one invisible wrapper node with nothing to show.
    if (f.title === '' && f.path.length === 0) continue;
    const fullPath = f.path.concat([f.title]);
    const parentId = f.parentId != null ? f.parentId : null;
    // Any folder whose real parentId isn't a node we've built (the
    // skipped synthetic root, or -- defensively -- anything else unknown)
    // falls back to the top level, same as the original name-keyed lookup
    // always did.
    const parent = byId.get(parentId) || root;
    const node = { id: f.id, parentId, title: f.title || i18n.t('untitledFolder'), fullPath, key: f.id, children: [] };
    parent.children.push(node);
    byId.set(f.id, node);
  }
  return root.children;
}

// All folder keys in a tree, depth-first -- used to seed "collapsed by
// default" and to implement Collapse All without re-walking flatEntries.
export function allFolderKeys(nodes) {
  const keys = [];
  function walk(list) {
    for (const node of list) {
      keys.push(node.key);
      walk(node.children);
    }
  }
  walk(nodes);
  return keys;
}

export function pathsEqual(a, b) {
  return !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
}

// container: the sidebar element. collapsedKeys: a Set the caller owns
// (mutated by onToggle below, not by this function). onSelect(node | null)
// and onToggle(key) are the only two things a caller needs to wire --
// onSelect receives the whole node (id/title/fullPath/children), not just
// an id, so a caller that wants more than the id (e.g. pre-filling a
// rename field with the current title) doesn't have to re-look it up.
export function renderFolderTree(container, { nodes, selectedId, collapsedKeys, onSelect, onToggle }) {
  container.textContent = '';

  const allRow = document.createElement('div');
  allRow.className = 'folder-row' + (!selectedId ? ' selected' : '');
  const allSpacer = document.createElement('span');
  allSpacer.className = 'folder-toggle-spacer';
  allRow.appendChild(allSpacer);
  const allLabel = document.createElement('span');
  allLabel.textContent = i18n.t('allFolders');
  allRow.appendChild(allLabel);
  allRow.addEventListener('click', () => onSelect(null));
  container.appendChild(allRow);

  function renderNodes(list, depth) {
    for (const node of list) {
      const row = document.createElement('div');
      row.className = 'folder-row' + (node.id === selectedId ? ' selected' : '');
      row.style.paddingLeft = `${depth * 14 + 4}px`;

      if (node.children.length > 0) {
        const collapsed = collapsedKeys.has(node.key);
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'folder-toggle';
        toggle.textContent = collapsed ? '▸' : '▾';
        toggle.setAttribute('aria-label', collapsed ? i18n.t('expandFolder', { folder: node.title }) : i18n.t('collapseFolder', { folder: node.title }));
        toggle.addEventListener('click', (e) => {
          e.stopPropagation();
          onToggle(node.key);
        });
        row.appendChild(toggle);
      } else {
        const spacer = document.createElement('span');
        spacer.className = 'folder-toggle-spacer';
        row.appendChild(spacer);
      }

      const label = document.createElement('span');
      label.textContent = node.title;
      row.appendChild(label);
      row.addEventListener('click', () => onSelect(node));
      container.appendChild(row);

      if (node.children.length > 0 && !collapsedKeys.has(node.key)) {
        renderNodes(node.children, depth + 1);
      }
    }
  }
  renderNodes(nodes, 0);
}

// Every entry (folders and bookmarks) that IS folderId or lives anywhere
// beneath it, in original relative order -- the basis for "export only
// this branch". Walks id/parentId links, never names or paths, so a
// folder elsewhere that happens to share a title (or even a whole path of
// titles) is never pulled in and never confused with the selected one.
// flatEntries must be pre-order (a folder's own entry before its
// descendants' entries) -- true of every producer of this shape in this
// codebase -- so a single forward pass is enough: a descendant folder's
// parentId is always already in includedFolderIds by the time it's
// reached. Folders with no children of their own still come through
// (their own entry is pushed when `e.id === folderId` or when their
// parent is already included), which is what keeps an empty nested
// folder in the result instead of silently disappearing.
export function collectBranch(flatEntries, folderId) {
  const includedFolderIds = new Set([folderId]);
  const out = [];
  for (const e of flatEntries) {
    const included = e.id === folderId || (e.parentId != null && includedFolderIds.has(e.parentId));
    if (!included) continue;
    if (e.isFolder) includedFolderIds.add(e.id);
    out.push(e);
  }
  return out;
}

// Recomputes every entry's `.path` (ancestor folder TITLES -- display-only,
// used for the results table's Folder column and nowhere else structural)
// fresh from the current id/parentId/title graph. Needed after an in-memory
// folder rename: `.path` is a cache taken at load/import time, so without
// this it would keep showing a renamed folder's OLD title everywhere it
// appears as an ancestor. Never mutates its input -- returns a new array of
// new entry objects -- so it is safe to call on the portable utility's
// workingTree even though workingTree's entries may still be the same
// objects as originalImportedTree's (a shallow copy); exports that read
// originalImportedTree are therefore unaffected.
export function recomputePaths(flatEntries) {
  const titleById = new Map();
  const parentOfFolder = new Map();
  for (const e of flatEntries) {
    if (e.isFolder) {
      titleById.set(e.id, e.title);
      parentOfFolder.set(e.id, e.parentId != null ? e.parentId : null);
    }
  }
  function pathFor(entry) {
    const chain = [];
    const seen = new Set();
    let cur = entry.parentId != null ? entry.parentId : null;
    while (cur != null && titleById.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      chain.unshift(titleById.get(cur));
      cur = parentOfFolder.get(cur);
    }
    return chain;
  }
  return flatEntries.map((e) => ({ ...e, path: pathFor(e) }));
}
