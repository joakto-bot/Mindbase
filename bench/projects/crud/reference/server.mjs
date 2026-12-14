// Tool lending library: plain Node HTTP server, data in one JSON file.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const SEED = path.join(HERE, 'content', 'seed.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createStore(file) {
  let db;
  if (fs.existsSync(file)) {
    db = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    const seed = fs.existsSync(SEED) ? JSON.parse(fs.readFileSync(SEED, 'utf8')) : [];
    db = { nextId: 1, tools: [] };
    for (const s of seed) {
      db.tools.push({ id: db.nextId++, name: s.name, category: s.category || '', notes: s.notes || '', lentTo: s.lentTo || null });
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    save();
  }
  function save() { fs.writeFileSync(file, JSON.stringify(db, null, 2)); }
  function find(id) {
    const t = db.tools.find((x) => String(x.id) === id);
    if (!t) throw new HttpError(404, `No tool with id ${id}`);
    return t;
  }
  return {
    list: () => db.tools,
    get: find,
    create(fields) {
      const t = { id: db.nextId++, name: fields.name, category: fields.category ?? '', notes: fields.notes ?? '', lentTo: null };
      db.tools.push(t);
      save();
      return t;
    },
    update(id, fields) {
      const t = find(id);
      Object.assign(t, fields);
      save();
      return t;
    },
    remove(id) {
      const t = find(id);
      db.tools = db.tools.filter((x) => x !== t);
      save();
    },
    lend(id, member) {
      const t = find(id);
      if (t.lentTo) throw new HttpError(400, `"${t.name}" is already lent to ${t.lentTo}`);
      t.lentTo = member;
      save();
      return t;
    },
    giveBack(id) {
      const t = find(id);
      if (!t.lentTo) throw new HttpError(400, `"${t.name}" is not lent`);
      t.lentTo = null;
      save();
      return t;
    },
  };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      let body;
      try { body = JSON.parse(raw); } catch { return reject(new HttpError(400, 'Body is not valid JSON')); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reject(new HttpError(400, 'Body must be a JSON object'));
      resolve(body);
    });
    req.on('error', reject);
  });
}

const isText = (v) => typeof v === 'string' && v.trim() !== '';

function toolFields(body, creating) {
  const out = {};
  if (creating || 'name' in body) {
    if (!isText(body.name)) throw new HttpError(400, 'name must be a non-empty string');
    out.name = body.name.trim();
  }
  for (const key of ['category', 'notes']) {
    if (!(key in body)) continue;
    if (typeof body[key] !== 'string') throw new HttpError(400, `${key} must be a string`);
    out[key] = body[key].trim();
  }
  return out;
}

function send(res, status, data) {
  if (status === 204) { res.writeHead(204); return res.end(); }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

// parts: path segments after /api, e.g. ['tools'], ['tools', id], ['tools', id, 'lend']
async function handleApi(store, req, res, parts) {
  const [, id, action] = parts;
  const m = req.method;
  if (parts.length === 1 && m === 'GET') return send(res, 200, store.list());
  if (parts.length === 1 && m === 'POST') return send(res, 201, store.create(toolFields(await readJson(req), true)));
  if (parts.length === 2) {
    if (m === 'GET') return send(res, 200, store.get(id));
    if (m === 'PUT') { store.get(id); const body = await readJson(req); return send(res, 200, store.update(id, toolFields(body, false))); }
    if (m === 'DELETE') { store.remove(id); return send(res, 204); }
  }
  if (parts.length === 3 && m === 'POST' && action === 'lend') {
    store.get(id);
    const body = await readJson(req);
    if (!isText(body.member)) throw new HttpError(400, 'member must be a non-empty string');
    return send(res, 200, store.lend(id, body.member.trim()));
  }
  if (parts.length === 3 && m === 'POST' && action === 'return') {
    req.resume();
    return send(res, 200, store.giveBack(id));
  }
  throw new HttpError(404, 'Not found');
}

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.resolve(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Not found');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

export function createServer(store) {
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    try {
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        const parts = pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent); // after 'api'
        if (parts[0] !== 'tools' || parts.length > 3) throw new HttpError(404, 'Not found');
        return await handleApi(store, req, res, parts);
      }
      if (req.method !== 'GET') throw new HttpError(404, 'Not found');
      return serveStatic(req, res, pathname);
    } catch (err) {
      const status = err.status || (err instanceof URIError ? 400 : 500);
      if (status === 500) console.error(err);
      send(res, status, { error: status === 500 ? 'Internal error' : err.message });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.resolve(process.env.DATA_FILE || path.join(HERE, 'data', 'tools.json'));
  const port = Number(process.env.PORT) || 4400;
  createServer(createStore(file)).listen(port, () => console.log(`Tool library on http://localhost:${port}`));
}
