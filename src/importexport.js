export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const PATH_SEP = '␟';

// entries: flat list with `.path` (ancestor folder titles), `.isFolder`,
// `.title`, `.url`. Rebuilds the folder tree from that flat shape, preserving
// the original sibling order (both entries and the flatten() producing them
// are depth-first pre-order, so direct-children order survives naturally).
function buildNested(entries) {
  const root = { title: null, children: [] };
  const nodesByKey = new Map([['', root]]);
  for (const e of entries) {
    const parentKey = e.path.join(PATH_SEP);
    const parent = nodesByKey.get(parentKey) || root;
    if (e.isFolder) {
      const node = { title: e.title, children: [] };
      const key = e.path.concat([e.title]).join(PATH_SEP);
      nodesByKey.set(key, node);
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
      out += `${indent}  <DT><H3>${escapeHtml(child.node.title)}</H3>\n`;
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

export function generateJsonBackup(entries, resultsByUrl = {}) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      formatVersion: '0.1.0',
      items: entries.map((e) => ({
        title: e.title,
        url: e.url,
        path: e.path,
        dateAdded: e.dateAdded || null,
        testResult: e.url ? resultsByUrl[e.url] || null : null,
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

  function walk(dl, path) {
    for (const child of dl.children) {
      if (child.tagName !== 'DT') continue;
      const h3 = child.querySelector(':scope > h3');
      const a = child.querySelector(':scope > a');
      if (h3) {
        const folderName = h3.textContent || '';
        const nestedDl = child.querySelector(':scope > dl') || (child.nextElementSibling && child.nextElementSibling.tagName === 'DL' ? child.nextElementSibling : null);
        if (nestedDl) walk(nestedDl, path.concat([folderName]));
      } else if (a) {
        items.push({
          title: a.textContent || '',
          url: a.getAttribute('href') || '',
          path: path.slice(),
          isFolder: false,
        });
      }
    }
  }
  walk(topDl, []);
  return items;
}

export function parseJsonBackup(text) {
  const data = JSON.parse(text);
  const items = Array.isArray(data.items) ? data.items : [];
  return items
    .filter((it) => it && typeof it.url === 'string' && it.url)
    .map((it) => ({
      title: typeof it.title === 'string' ? it.title : '',
      url: it.url,
      path: Array.isArray(it.path) ? it.path : [],
      isFolder: false,
    }));
}
