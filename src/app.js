// Node.js + Express ticket-triage REST API.
// Data: synthetic SLA support tickets, persisted to data/tickets.json.
// No auth, no external services — local demo only.
import express from 'express';
import { loadTickets, saveTickets, nextId, STATUSES, PRIORITIES, CATEGORIES } from './store.js';
import { triage } from './triage.js';
import { validateTicketCreate, validateTicketUpdate, validateTriage } from './validate.js';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  // Health check
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'nodejs-ticket-api', version: '1.0.0' });
  });

  // Summary stats — must be registered before /tickets/:id
  app.get('/tickets/summary', (req, res) => {
    const tickets = loadTickets();
    const byStatus = {};
    const byPriority = {};
    const byCategory = {};
    for (const t of tickets) {
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
      byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;
      byCategory[t.category] = (byCategory[t.category] || 0) + 1;
    }
    const breached = tickets.filter((t) => t.sla_breached).length;
    res.json({
      total: tickets.length,
      by_status: byStatus,
      by_priority: byPriority,
      by_category: byCategory,
      sla_breached: breached,
      sla_breach_rate: tickets.length ? +(breached / tickets.length).toFixed(3) : 0,
    });
  });

  // List tickets, with optional filters: status, priority, category, q (search)
  app.get('/tickets', (req, res) => {
    const { status, priority, category, q } = req.query;
    if (status && !STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}.` });
    }
    if (priority && !PRIORITIES.includes(priority)) {
      return res.status(400).json({ error: `priority must be one of: ${PRIORITIES.join(', ')}.` });
    }
    if (category && !CATEGORIES.includes(category)) {
      return res.status(400).json({ error: `category must be one of: ${CATEGORIES.join(', ')}.` });
    }
    let tickets = loadTickets();
    if (status) tickets = tickets.filter((t) => t.status === status);
    if (priority) tickets = tickets.filter((t) => t.priority === priority);
    if (category) tickets = tickets.filter((t) => t.category === category);
    if (q) {
      const needle = String(q).toLowerCase();
      tickets = tickets.filter((t) =>
        t.subject.toLowerCase().includes(needle) ||
        t.customer.toLowerCase().includes(needle) ||
        t.id.toLowerCase().includes(needle));
    }
    res.json({ count: tickets.length, tickets });
  });

  // Get one ticket
  app.get('/tickets/:id', (req, res) => {
    const ticket = loadTickets().find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ error: `Ticket ${req.params.id} not found.` });
    res.json(ticket);
  });

  // Create a ticket
  app.post('/tickets', (req, res) => {
    const errors = validateTicketCreate(req.body);
    if (errors.length) return res.status(400).json({ errors });
    const tickets = loadTickets();
    const now = new Date().toISOString();
    const ticket = {
      id: nextId(tickets),
      customer: req.body.customer.trim(),
      channel: req.body.channel ?? 'email',
      category: req.body.category ?? 'bug_report',
      subject: req.body.subject.trim(),
      description: req.body.description ?? '',
      priority: req.body.priority ?? 'medium',
      status: 'open',
      created_at: now,
      first_response_minutes: null,
      sla_hours: req.body.sla_hours ?? 8,
      sla_breached: false,
      assignee: 'unassigned',
    };
    tickets.push(ticket);
    saveTickets();
    res.status(201).json(ticket);
  });

  // Update a ticket
  app.patch('/tickets/:id', (req, res) => {
    const errors = validateTicketUpdate(req.body);
    if (errors.length) return res.status(400).json({ errors });
    const tickets = loadTickets();
    const ticket = tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ error: `Ticket ${req.params.id} not found.` });
    for (const [k, v] of Object.entries(req.body)) {
      ticket[k] = typeof v === 'string' ? v.trim() : v;
    }
    saveTickets();
    res.json(ticket);
  });

  // Triage a ticket: compute priority + recommended SLA from category/impact/urgency
  app.post('/tickets/:id/triage', (req, res) => {
    const errors = validateTriage(req.body);
    if (errors.length) return res.status(400).json({ errors });
    const tickets = loadTickets();
    const ticket = tickets.find((t) => t.id === req.params.id);
    if (!ticket) return res.status(404).json({ error: `Ticket ${req.params.id} not found.` });
    const result = triage(req.body);
    ticket.priority = result.priority;
    ticket.sla_hours = result.recommended_sla_hours;
    saveTickets();
    res.json({ ...ticket, triage: result });
  });

  // Unknown routes
  app.use((req, res) => res.status(404).json({ error: `Route ${req.method} ${req.path} not found.` }));

  // JSON parse errors and everything else
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      return res.status(400).json({ error: 'Request body is not valid JSON.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
