// Validation helpers. Every validator returns an array of error strings
// (empty = valid) so handlers can return a single 400 with all problems.
import { STATUSES, PRIORITIES, CATEGORIES, CHANNELS } from './store.js';

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isIntInRange(v, min, max) {
  return Number.isInteger(v) && v >= min && v <= max;
}

export function validateTicketCreate(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['Request body must be a JSON object.'];
  if (!isNonEmptyString(body.customer)) errors.push('customer is required and must be a non-empty string.');
  if (!isNonEmptyString(body.subject)) errors.push('subject is required and must be a non-empty string.');
  if (body.channel !== undefined && !CHANNELS.includes(body.channel)) {
    errors.push(`channel must be one of: ${CHANNELS.join(', ')}.`);
  }
  if (body.category !== undefined && !CATEGORIES.includes(body.category)) {
    errors.push(`category must be one of: ${CATEGORIES.join(', ')}.`);
  }
  if (body.priority !== undefined && !PRIORITIES.includes(body.priority)) {
    errors.push(`priority must be one of: ${PRIORITIES.join(', ')}.`);
  }
  if (body.sla_hours !== undefined && !isIntInRange(body.sla_hours, 1, 720)) {
    errors.push('sla_hours must be an integer between 1 and 720.');
  }
  return errors;
}

export function validateTicketUpdate(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['Request body must be a JSON object.'];
  const allowed = ['customer', 'subject', 'description', 'channel', 'category', 'priority', 'status', 'assignee', 'sla_hours'];
  const keys = Object.keys(body);
  if (keys.length === 0) errors.push('At least one updatable field is required.');
  for (const k of keys) {
    if (!allowed.includes(k)) errors.push(`Unknown field: ${k}.`);
  }
  if (body.customer !== undefined && !isNonEmptyString(body.customer)) errors.push('customer must be a non-empty string.');
  if (body.subject !== undefined && !isNonEmptyString(body.subject)) errors.push('subject must be a non-empty string.');
  if (body.description !== undefined && typeof body.description !== 'string') errors.push('description must be a string.');
  if (body.channel !== undefined && !CHANNELS.includes(body.channel)) errors.push(`channel must be one of: ${CHANNELS.join(', ')}.`);
  if (body.category !== undefined && !CATEGORIES.includes(body.category)) errors.push(`category must be one of: ${CATEGORIES.join(', ')}.`);
  if (body.priority !== undefined && !PRIORITIES.includes(body.priority)) errors.push(`priority must be one of: ${PRIORITIES.join(', ')}.`);
  if (body.status !== undefined && !STATUSES.includes(body.status)) errors.push(`status must be one of: ${STATUSES.join(', ')}.`);
  if (body.assignee !== undefined && !isNonEmptyString(body.assignee)) errors.push('assignee must be a non-empty string.');
  if (body.sla_hours !== undefined && !isIntInRange(body.sla_hours, 1, 720)) errors.push('sla_hours must be an integer between 1 and 720.');
  return errors;
}

export function validateTriage(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['Request body must be a JSON object.'];
  if (!CATEGORIES.includes(body.category)) errors.push(`category must be one of: ${CATEGORIES.join(', ')}.`);
  if (!isIntInRange(body.impact, 1, 5)) errors.push('impact must be an integer between 1 and 5.');
  if (!isIntInRange(body.urgency, 1, 5)) errors.push('urgency must be an integer between 1 and 5.');
  return errors;
}
