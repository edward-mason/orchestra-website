// Tests for the question chat (api/chat.js) against a local stand-in for the Claude API.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const knowledge = { site_name: 'Test Orchestra', email: 'orch@example.org', text: '## Rehearsals\nFridays 7:30 PM.' };
let requests = [];
let nextReply = () => ({ status: 200, body: message('We rehearse on Fridays at 7:30 PM.') });
let server; let base;

function message(text, stop = 'end_turn') {
  return {
    id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: stop, stop_sequence: null,
    content: text ? [{ type: 'text', text }] : [], usage: { input_tokens: 10, output_tokens: 5 },
  };
}

before(async () => {
  server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      if (req.url === '/chat-knowledge.json') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(knowledge));
      } else if (req.url.startsWith('/v1/messages')) {
        requests.push({ headers: req.headers, body: JSON.parse(data) });
        const r = nextReply();
        res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.body));
      } else res.writeHead(404).end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  process.env.ANTHROPIC_BASE_URL = base;
});
after(() => server.close());

const { POST, _internal } = await import('../api/chat.js');

beforeEach(() => {
  requests = [];
  _internal.reset();
  process.env.ANTHROPIC_API_KEY = 'test-key';
  delete process.env.CHAT_MODEL;
  nextReply = () => ({ status: 200, body: message('We rehearse on Fridays at 7:30 PM.') });
});

const ask = (body, headers = {}) => POST(new Request(`${base}/api/chat`, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
}));

test('answers from the site text, with the site text in the system prompt', async () => {
  const res = await ask({ question: 'When are rehearsals?' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).reply, 'We rehearse on Fridays at 7:30 PM.');
  const sent = requests[0].body;
  assert.equal(sent.model, 'claude-opus-5-5');
  assert.match(sent.system, /<website>\n## Rehearsals\nFridays 7:30 PM\.\n<\/website>/);
  assert.match(sent.system, /orch@example\.org/);
  assert.deepEqual(sent.messages, [{ role: 'user', content: 'When are rehearsals?' }]);
  assert.equal(sent.fallbacks, 'default');
  assert.match(requests[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
});

test('a cheaper model can be chosen, without the fallback option it does not support', async () => {
  process.env.CHAT_MODEL = 'claude-haiku-5-5';
  await ask({ question: 'Hi?' });
  assert.equal(requests[0].body.model, 'claude-haiku-5-5');
  assert.equal(requests[0].body.fallbacks, undefined);
});

test('refusals, empty answers and API errors all point to the email', async () => {
  for (const r of [
    { status: 200, body: message('', 'refusal') },
    { status: 200, body: message('') },
    { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'boom' } } },
    { status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'bad key' } } },
  ]) {
    nextReply = () => r;
    _internal.reset();
    const { reply } = await (await ask({ question: 'Anything?' })).json();
    assert.match(reply, /orch@example\.org/, JSON.stringify(r));
  }
});

test('without an API key it replies with the email and does not call Claude', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const res = await ask({ question: 'Hello?' });
  assert.equal(res.status, 503);
  assert.match((await res.json()).reply, /orch@example\.org/);
  assert.equal(requests.length, 0);
});

test('rejects bad input and other websites', async () => {
  assert.equal((await ask({ question: '' })).status, 400);
  assert.equal((await ask({ question: 'x'.repeat(501) })).status, 400);
  assert.equal((await ask({ question: 'Hi' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal(requests.length, 0);
});

test('limits how many questions one visitor can ask', async () => {
  const statuses = [];
  for (let i = 0; i < 10; i++) statuses.push((await ask({ question: 'Hi' }, { 'x-forwarded-for': '1.2.3.4' })).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 200, 200, 429, 429]);
  assert.equal(requests.length, 8);
});

test('keeps only a short, well-formed history', () => {
  const { cleanHistory } = _internal;
  assert.deepEqual(cleanHistory([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]),
    [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]);
  assert.deepEqual(cleanHistory([{ role: 'assistant', content: 'b' }]), []);
  assert.deepEqual(cleanHistory([{ role: 'system', content: 'x' }]), []);
  assert.deepEqual(cleanHistory([{ role: 'user', content: 'a' }]), []);
  assert.equal(cleanHistory(Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x' }))).length, 6);
});
