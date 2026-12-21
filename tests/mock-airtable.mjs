// A tiny in-memory stand-in for the parts of the Airtable Web API that the seed script and the
// build use. Used by the tests only, so they run without a real Airtable account or network.
import http from 'node:http';

const CREATABLE = new Set(['singleLineText', 'multilineText', 'number', 'checkbox', 'singleSelect', 'email', 'url', 'multipleAttachments']);
const empty = (v) => v === '' || v === false || v == null || (Array.isArray(v) && v.length === 0);

export async function startMockAirtable({ token = 'test-token', baseId = 'appTEST', pageSize = 3, refuseLastModified = true } = {}) {
  const tables = []; // { id, name, fields: [{id,name,type}], records: [{id, fields}] }
  let n = 0;
  const id = (p) => `${p}${String(++n).padStart(14, '0')}`;
  const requests = [];

  const server = http.createServer(async (req, res) => {
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const url = new URL(req.url, 'http://x');
    requests.push(`${req.method} ${url.pathname}`);
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: { type: 'AUTHENTICATION_REQUIRED' } });
    let body = '';
    for await (const chunk of req) body += chunk;
    const json = body ? JSON.parse(body) : {};
    const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);

    // Schema API
    if (parts[0] === 'v0' && parts[1] === 'meta' && parts[2] === 'bases') {
      if (parts[3] !== baseId) return send(404, { error: 'NOT_FOUND' });
      if (parts[4] !== 'tables') return send(404, { error: 'NOT_FOUND' });
      if (req.method === 'GET' && parts.length === 5) {
        return send(200, { tables: tables.map((t) => ({ id: t.id, name: t.name, fields: t.fields })) });
      }
      if (req.method === 'POST' && parts.length === 5) {
        if (tables.some((t) => t.name === json.name)) return send(422, { error: { type: 'DUPLICATE_TABLE_NAME' } });
        for (const f of json.fields) {
          if (!CREATABLE.has(f.type)) return send(422, { error: { type: 'INVALID_FIELD_TYPE', message: f.type } });
          if (f.type === 'checkbox' && !f.options?.icon) return send(422, { error: { type: 'INVALID_OPTIONS', message: 'checkbox needs options' } });
          if (f.type === 'number' && f.options?.precision == null) return send(422, { error: { type: 'INVALID_OPTIONS', message: 'number needs precision' } });
          if (f.type === 'singleSelect' && !f.options?.choices) return send(422, { error: { type: 'INVALID_OPTIONS', message: 'select needs choices' } });
        }
        const t = { id: id('tbl'), name: json.name, fields: json.fields.map((f) => ({ id: id('fld'), ...f })), records: [] };
        tables.push(t);
        return send(200, { id: t.id, name: t.name, fields: t.fields });
      }
      if (req.method === 'POST' && parts[6] === 'fields') {
        const t = tables.find((x) => x.id === parts[5]);
        if (!t) return send(404, { error: 'NOT_FOUND' });
        if (json.type === 'lastModifiedTime' && refuseLastModified) return send(422, { error: { type: 'UNSUPPORTED_FIELD_TYPE_FOR_CREATE' } });
        const f = { id: id('fld'), ...json };
        t.fields.push(f);
        return send(200, f);
      }
      return send(404, { error: 'NOT_FOUND' });
    }

    // Records API
    if (parts[0] === 'v0' && parts.length === 3) {
      if (parts[1] !== baseId) return send(404, { error: 'NOT_FOUND' });
      const t = tables.find((x) => x.name === parts[2] || x.id === parts[2]);
      if (!t) return send(404, { error: { type: 'TABLE_NOT_FOUND' } });
      if (req.method === 'POST') {
        if (!Array.isArray(json.records) || json.records.length > 10) return send(422, { error: { type: 'INVALID_RECORDS' } });
        const names = new Set(t.fields.map((f) => f.name));
        const created = [];
        for (const r of json.records) {
          const unknown = Object.keys(r.fields).find((k) => !names.has(k));
          if (unknown) return send(422, { error: { type: 'UNKNOWN_FIELD_NAME', message: unknown } });
          const fields = Object.fromEntries(Object.entries(r.fields).filter(([, v]) => !empty(v)));
          const rec = { id: id('rec'), createdTime: new Date().toISOString(), fields };
          t.records.push(rec);
          created.push(rec);
        }
        return send(200, { records: created });
      }
      if (req.method === 'GET') {
        const size = Math.min(Number(url.searchParams.get('pageSize') || 100), pageSize);
        const start = Number(url.searchParams.get('offset') || 0);
        const page = t.records.slice(start, start + size);
        const next = start + size < t.records.length ? String(start + size) : undefined;
        return send(200, { records: page, ...(next && { offset: next }) });
      }
    }
    return send(404, { error: 'NOT_FOUND' });
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    token,
    baseId,
    tables,
    requests,
    close: () => new Promise((r) => server.close(r)),
  };
}
