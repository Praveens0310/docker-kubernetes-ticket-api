// Ticket store: JSON-file backed, with an in-memory cache.
// Seed data is synthetic support-ticket data in the same shape as the
// customer-support SLA analytics dataset (seed 42): ticket id, customer,
// channel, category, priority, status, timestamps, SLA fields.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const DATA_FILE = join(__dirname, '..', 'data', 'tickets.json');

export const STATUSES = ['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'];
export const PRIORITIES = ['low', 'medium', 'high', 'critical'];
export const CATEGORIES = ['billing', 'login_access', 'performance', 'feature_request', 'bug_report', 'account'];
export const CHANNELS = ['email', 'chat', 'phone', 'portal'];

function seedTickets() {
  // Deterministic synthetic seed (seed 42 shape): 12 tickets.
  const customers = [
    'Acme Retail', 'Northwind Traders', 'Globex Corp', 'Initech', 'Umbrella Health',
    'Stark Industries', 'Wayne Enterprises', 'Hooli', 'Pied Piper', 'Soylent Corp',
    'Cyberdyne Systems', 'Aperture Labs',
  ];
  const categories = ['billing', 'login_access', 'performance', 'bug_report', 'feature_request', 'account'];
  const channels = ['email', 'chat', 'phone', 'portal'];
  const base = new Date('2026-11-20T09:00:00Z').getTime();
  return customers.map((customer, i) => {
    const created = new Date(base + i * 7 * 3600_000).toISOString();
    const firstResponseMin = [12, 45, 8, 300, 22, 95, 5, 61, 180, 33, 600, 15][i];
    const slaHours = [4, 8, 24, 4, 8, 24, 4, 8, 24, 4, 8, 24][i];
    return {
      id: `TKT-${1001 + i}`,
      customer,
      channel: channels[i % channels.length],
      category: categories[i % categories.length],
      subject: [
        'Invoice total does not match the quote',
        'SSO login fails after password reset',
        'Dashboard loads slowly during peak hours',
        'Export to CSV returns empty file',
        'Request: bulk-edit for ticket tags',
        'Cannot update billing contact email',
        'Charged twice for the same subscription',
        'Mobile app session expires immediately',
        'API latency spikes above 2s',
        'Webhook deliveries failing intermittently',
        'Request: dark mode for the agent console',
        'Account locked after too many attempts',
      ][i],
      description: `Synthetic seed ticket ${i + 1} for SLA triage demo purposes.`,
      priority: ['high', 'medium', 'critical', 'high', 'low', 'medium', 'high', 'medium', 'critical', 'high', 'low', 'medium'][i],
      status: ['open', 'in_progress', 'open', 'resolved', 'open', 'waiting_on_customer', 'in_progress', 'open', 'closed', 'open', 'resolved', 'open'][i],
      created_at: created,
      first_response_minutes: firstResponseMin,
      sla_hours: slaHours,
      sla_breached: firstResponseMin > slaHours * 60,
      assignee: i % 3 === 0 ? 'unassigned' : ['aarav', 'meera', 'rohan'][i % 3],
    };
  });
}

let cache = null;

export function loadTickets() {
  if (cache) return cache;
  if (existsSync(DATA_FILE)) {
    cache = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
  } else {
    cache = seedTickets();
    saveTickets();
  }
  return cache;
}

export function saveTickets() {
  writeFileSync(DATA_FILE, JSON.stringify(cache, null, 2) + '\n', 'utf8');
}

export function resetStore() {
  cache = seedTickets();
  saveTickets();
  return cache;
}

export function nextId(tickets) {
  const max = tickets.reduce((m, t) => Math.max(m, parseInt(t.id.slice(4), 10) || 0), 1000);
  return `TKT-${max + 1}`;
}
