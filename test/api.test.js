// Integration tests: boot the real Express app on an ephemeral port and
// exercise it over HTTP with the built-in fetch.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { resetStore } from '../src/store.js';

let server;
let base;

before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => resetStore());

async function req(path, options = {}) {
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

test('health endpoint returns ok', async () => {
  const { status, body } = await req('/health');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.service, 'nodejs-ticket-api');
});

test('seed loads 12 tickets', async () => {
  const { status, body } = await req('/tickets');
  assert.equal(status, 200);
  assert.equal(body.count, 12);
  assert.equal(body.tickets.length, 12);
  assert.equal(body.tickets[0].id, 'TKT-1001');
});

test('list filters by status and priority', async () => {
  const open = await req('/tickets?status=open');
  assert.equal(open.status, 200);
  assert.ok(open.body.count > 0);
  assert.ok(open.body.tickets.every((t) => t.status === 'open'));

  const critical = await req('/tickets?priority=critical');
  assert.equal(critical.status, 200);
  assert.ok(critical.body.tickets.every((t) => t.priority === 'critical'));
  assert.equal(critical.body.count, 2); // seed has 2 critical tickets
});

test('list filters by category and search query', async () => {
  const billing = await req('/tickets?category=billing');
  assert.equal(billing.status, 200);
  assert.ok(billing.body.tickets.every((t) => t.category === 'billing'));

  const search = await req('/tickets?q=invoice');
  assert.equal(search.status, 200);
  assert.equal(search.body.count, 1);
  assert.equal(search.body.tickets[0].id, 'TKT-1001');
});

test('invalid filter value returns 400', async () => {
  const { status, body } = await req('/tickets?status=bogus');
  assert.equal(status, 400);
  assert.match(body.error, /status must be one of/);
});

test('get one ticket by id, 404 for unknown id', async () => {
  const found = await req('/tickets/TKT-1003');
  assert.equal(found.status, 200);
  assert.equal(found.body.id, 'TKT-1003');
  assert.equal(found.body.subject, 'Dashboard loads slowly during peak hours');

  const missing = await req('/tickets/TKT-9999');
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /not found/);
});

test('summary stats add up', async () => {
  const { status, body } = await req('/tickets/summary');
  assert.equal(status, 200);
  assert.equal(body.total, 12);
  assert.equal(Object.values(body.by_status).reduce((a, b) => a + b, 0), 12);
  assert.equal(Object.values(body.by_priority).reduce((a, b) => a + b, 0), 12);
  assert.equal(body.sla_breached, 2); // seed: 2 tickets breached first-response SLA
  assert.equal(body.sla_breach_rate, 0.167);
});

test('create ticket succeeds with defaults and persists', async () => {
  const { status, body } = await req('/tickets', {
    method: 'POST',
    body: JSON.stringify({ customer: 'Test Corp', subject: 'New login issue' }),
  });
  assert.equal(status, 201);
  assert.equal(body.id, 'TKT-1013');
  assert.equal(body.status, 'open');
  assert.equal(body.priority, 'medium'); // default
  assert.equal(body.channel, 'email'); // default
  assert.equal(body.assignee, 'unassigned');

  const again = await req('/tickets/TKT-1013');
  assert.equal(again.status, 200);
  assert.equal(again.body.subject, 'New login issue');
});

test('create ticket rejects missing required fields', async () => {
  const { status, body } = await req('/tickets', {
    method: 'POST',
    body: JSON.stringify({ customer: 'Test Corp' }),
  });
  assert.equal(status, 400);
  assert.ok(body.errors.some((e) => e.includes('subject')));
});

test('create ticket rejects invalid enum values', async () => {
  const { status, body } = await req('/tickets', {
    method: 'POST',
    body: JSON.stringify({ customer: 'X', subject: 'Y', priority: 'urgent' }),
  });
  assert.equal(status, 400);
  assert.ok(body.errors.some((e) => e.includes('priority')));
});

test('update ticket changes status and priority', async () => {
  const { status, body } = await req('/tickets/TKT-1001', {
    method: 'PATCH',
    body: JSON.stringify({ status: 'in_progress', priority: 'critical', assignee: 'meera' }),
  });
  assert.equal(status, 200);
  assert.equal(body.status, 'in_progress');
  assert.equal(body.priority, 'critical');
  assert.equal(body.assignee, 'meera');
});

test('update rejects unknown fields and bad status', async () => {
  const bad = await req('/tickets/TKT-1001', {
    method: 'PATCH',
    body: JSON.stringify({ status: 'done' }),
  });
  assert.equal(bad.status, 400);

  const unknown = await req('/tickets/TKT-1001', {
    method: 'PATCH',
    body: JSON.stringify({ frobnicate: true }),
  });
  assert.equal(unknown.status, 400);
  assert.ok(unknown.body.errors.some((e) => e.includes('Unknown field')));
});

test('update on missing ticket returns 404', async () => {
  const { status } = await req('/tickets/TKT-9999', {
    method: 'PATCH',
    body: JSON.stringify({ status: 'resolved' }),
  });
  assert.equal(status, 404);
});

test('triage upgrades a high-impact bug to critical with 2h SLA', async () => {
  const { status, body } = await req('/tickets/TKT-1005/triage', {
    method: 'POST',
    body: JSON.stringify({ category: 'bug_report', impact: 5, urgency: 5 }),
  });
  assert.equal(status, 200);
  assert.equal(body.triage.score, 13);
  assert.equal(body.triage.priority, 'critical');
  assert.equal(body.triage.recommended_sla_hours, 2);
  assert.equal(body.priority, 'critical');
  assert.equal(body.sla_hours, 2);
});

test('triage scores a low-impact feature request as low', async () => {
  const { status, body } = await req('/tickets/TKT-1005/triage', {
    method: 'POST',
    body: JSON.stringify({ category: 'feature_request', impact: 1, urgency: 1 }),
  });
  assert.equal(status, 200);
  assert.equal(body.triage.score, 2);
  assert.equal(body.triage.priority, 'low');
  assert.equal(body.triage.recommended_sla_hours, 24);
});

test('triage rejects out-of-range impact/urgency', async () => {
  const { status, body } = await req('/tickets/TKT-1001/triage', {
    method: 'POST',
    body: JSON.stringify({ category: 'bug_report', impact: 9, urgency: 0 }),
  });
  assert.equal(status, 400);
  assert.equal(body.errors.length, 2);
});

test('malformed JSON returns 400, unknown route returns 404', async () => {
  const badJson = await fetch(`${base}/tickets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not json',
  });
  assert.equal(badJson.status, 400);
  const badBody = await badJson.json();
  assert.match(badBody.error, /not valid JSON/);

  const { status, body } = await req('/nope');
  assert.equal(status, 404);
  assert.match(body.error, /not found/);
});
