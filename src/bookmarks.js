export async function getFullTree() {
  return chrome.bookmarks.getTree();
}

// Flattens the chrome.bookmarks tree into a single ordered list, depth-first,
// preserving sibling order. Each entry's `path` is the titles of its ancestor
// folders (not including itself). Folder entries have url === null.
export function flatten(tree) {
  const result = [];
  function walk(node, pathTitles) {
    const isFolder = !node.url;
    result.push({
      id: node.id,
      parentId: node.parentId || null,
      index: typeof node.index === 'number' ? node.index : null,
      title: node.title || '',
      url: node.url || null,
      dateAdded: node.dateAdded || null,
      isFolder,
      path: pathTitles.slice(),
    });
    if (node.children) {
      // The synthetic Chrome root node has an empty title — skip it so it
      // doesn't leak a blank path segment into every top-level folder's path.
      const childPath = isFolder && node.title ? pathTitles.concat(node.title) : pathTitles;
      for (const child of node.children) walk(child, childPath);
    }
  }
  for (const root of tree) walk(root, []);
  return result;
}

export function folderPathString(entry) {
  return entry.path.length ? entry.path.join(' / ') : '(root)';
}

export async function updateTitle(id, newTitle) {
  return chrome.bookmarks.update(id, { title: newTitle });
}

// Used by the Edit action (title and/or URL) -- separate from
// updateTitle() above (which the flag/unflag title-prefix logic already
// relies on unchanged) so neither call site has to reason about the
// other's shape. chrome.bookmarks.update() keeps the bookmark's id,
// parentId, and position untouched; only the fields passed here change.
export async function updateBookmark(id, { title, url }) {
  const changes = {};
  if (title !== undefined) changes.title = title;
  if (url !== undefined) changes.url = url;
  return chrome.bookmarks.update(id, changes);
}

export async function removeBookmark(id) {
  return chrome.bookmarks.remove(id);
}

// Used by "Move Selected to Folder" -- chrome.bookmarks.move() keeps the
// bookmark's id, title and url untouched; only parentId (and therefore
// position) changes. index is intentionally never passed here, so a moved
// bookmark always lands at the end of the target folder rather than at
// some index meaningful only in its old parent.
export async function moveBookmark(id, { parentId }) {
  return chrome.bookmarks.move(id, { parentId });
}

export async function createBookmark({ parentId, index, title, url }) {
  const details = { parentId, title };
  if (typeof index === 'number') details.index = index;
  if (url) details.url = url;
  return chrome.bookmarks.create(details);
}

export const FLAG_PREFIXES = { 'not-found': '[404] ', gone: '[410] ' };

export function flaggedTitle(classification, originalTitle) {
  const prefix = FLAG_PREFIXES[classification];
  if (!prefix) throw new Error('Unsupported classification for flagging: ' + classification);
  return prefix + originalTitle;
}

export function isFlagged(title) {
  return Object.values(FLAG_PREFIXES).some((p) => title.startsWith(p));
}

export function unflaggedTitle(title) {
  for (const p of Object.values(FLAG_PREFIXES)) {
    if (title.startsWith(p)) return title.slice(p.length);
  }
  return title;
}
