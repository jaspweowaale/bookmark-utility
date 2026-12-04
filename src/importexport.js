export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Rebuilds the folder tree from a flat entry list, keyed by `id`/`parentId`
// -- NOT by folder name or `.path`. Two folders with the identical name
// (anywhere, including as direct siblings) get genuinely distinct nodes
// here, because each folder entry carries its own id regardless of title;
// `.path` (an array of ancestor *titles*) is carried on every entry purely
// as a human-readable label and is never consulted for reconstruction.
// Preserves original sibling order: entries are expected pre-order
// (a folder's own entry always precedes its descendants' entries), which
// every producer of this shape in this codebase already guarantees.
function buildNested(entries) {
  const root = { id: null, title: null, dateAdded: null, children: [] };
  const nodesById = new Map([[null, root]]);
  for (const e of entries) {
    const parentKey = e.parentId != null ? e.parentId : null;
    const parent = nodesById.get(parentKey) || root;
    if (e.isFolder) {
      const node = { id: e.id, title: e.title, dateAdded: e.dateAdded || null, children: [] };
      nodesById.set(e.id, node);
      parent.children.push({ type: 'folder', node });
    } else if (e.url) {
      parent.children.push({ type: 'bookmark', entry: e });
    }
  }
  return root;
}

function serializeNode(node, depth) {
  const indent = '  '.repeat(depth);
  let out = `${indent}<DL><p>\n`;
  for (const child of node.children) {
    if (child.type === 'folder') {
      const addDate = child.node.dateAdded ? Math.round(child.node.dateAdded / 1000) : '';
      out += `${indent}  <DT><H3 ADD_DATE="${addDate}">${escapeHtml(child.node.title)}</H3>\n`;
      out += serializeNode(child.node, depth + 1);
    } else {
      const e = child.entry;
      const addDate = e.dateAdded ? Math.round(e.dateAdded / 1000) : '';
      out += `${indent}  <DT><A HREF="${escapeHtml(e.url)}" ADD_DATE="${addDate}">${escapeHtml(e.title)}</A>\n`;
    }
  }
  out += `${indent}</DL><p>\n`;
  return out;
}

// entries: flat list, each either a folder (`isFolder: true`, `url: null`)
// or a bookmark (`isFolder: false`, `url` set), carrying `id`/`parentId` for
// structural reconstruction (see buildNested). Folders with zero children
// still emit an (empty) `<H3>`/`<DL>` pair -- "the folder exists" is encoded
// by its own entry being present, never inferred from having descendants.
export function generateNetscapeHtml(entries) {
  const root = buildNested(entries);
  const body = serializeNode(root, 0);
  return (
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n' +
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n' +
    '<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n' +
    body
  );
}

// formatVersion 0.2.0: adds `id`/`parentId`/`isFolder` so JSON round-trips
// carry the same structural identity as HTML (including folders and empty
// folders) instead of only a flat, name-keyed `path`. Not backward-read
// with pre-0.2.0 files -- this tool has never been published or had a real
// export in the wild (see RELEASE_PLAN.md), so there is no legacy file to
// stay compatible with, and a silent best-effort reinterpretation of the
// old shape would reintroduce the exact name-based ambiguity this version
// exists to remove.
export function generateJsonBackup(entries, resultsByUrl = {}) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      formatVersion: '0.2.0',
      items: entries.map((e) => ({
        id: e.id,
        parentId: e.parentId != null ? e.parentId : null,
        isFolder: !!e.isFolder,
        title: e.title,
        url: e.isFolder ? undefined : e.url,
        path: e.path,
        dateAdded: e.dateAdded || null,
        testResult: !e.isFolder && e.url ? resultsByUrl[e.url] || null : undefined,
      })),
    },
    null,
    2
  );
}

// Uses the browser's own HTML parser (DOMParser) rather than hand-rolled
// regex parsing. The parsed document is never inserted into the live page and
// scripts in it never execute; only textContent/getAttribute are read, so no
// imported markup or script can run.
export function parseNetscapeHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const items = [];
  const topDl = doc.querySelector('dl');
  if (!topDl) return items;

  let nextId = 0;
  const newId = () => `n${nextId++}`;

  function parseAddDate(el) {
    const raw = el.getAttribute('add_date');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n * 1000 : null;
  }

  // parentId is this call's enclosing folder's id (null at the document
  // root) -- NOT derived from `path`, which is carried alongside purely as
  // a readable label.
  function walk(dl, parentId, path) {
    for (const child of dl.children) {
      if (child.tagName !== 'DT') continue;
      const h3 = child.querySelector(':scope > h3');
      const a = child.querySelector(':scope > a');
      if (h3) {
        const folderName = h3.textContent || '';
        const folderId = newId();
        // Pushed unconditionally, before checking for a nested <DL> -- a
        // folder with no children (or an empty/absent <DL>) still gets an
        // entry, which is what makes it survive re-export instead of
        // silently disappearing for having nothing inside it.
        items.push({
          id: folderId,
          parentId,
          isFolder: true,
          title: folderName,
          url: null,
          path: path.slice(),
          dateAdded: parseAddDate(h3),
        });
        const nestedDl = child.querySelector(':scope > dl') || (child.nextElementSibling && child.nextElementSibling.tagName === 'DL' ? child.nextElementSibling : null);
        if (nestedDl) walk(nestedDl, folderId, path.concat([folderName]));
      } else if (a) {
        items.push({
          id: newId(),
          parentId,
          isFolder: false,
          title: a.textContent || '',
          url: a.getAttribute('href') || '',
          path: path.slice(),
          dateAdded: parseAddDate(a),
        });
      }
    }
  }
  walk(topDl, null, []);
  return items;
}

export function parseJsonBackup(text) {
  const data = JSON.parse(text);
  const items = Array.isArray(data.items) ? data.items : [];
  return items
    .filter((it) => it && typeof it.id === 'string' && (it.isFolder || typeof it.url === 'string'))
    .map((it) => ({
      id: it.id,
      parentId: it.parentId != null ? String(it.parentId) : null,
      isFolder: !!it.isFolder,
      title: typeof it.title === 'string' ? it.title : '',
      url: it.isFolder ? null : it.url,
      path: Array.isArray(it.path) ? it.path : [],
      dateAdded: typeof it.dateAdded === 'number' ? it.dateAdded : null,
    }));
}
