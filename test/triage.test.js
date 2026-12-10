// Unit tests for the pure triage scoring function.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { triageScore, scoreToPriority, triage } from '../src/triage.js';

test('bug report with max impact and urgency scores 13 -> critical', () => {
  assert.equal(triageScore({ category: 'bug_report', impact: 5, urgency: 5 }), 13);
  assert.equal(scoreToPriority(13), 'critical');
});

test('performance issue with mid impact/urgency scores 9 -> high', () => {
  assert.equal(triageScore({ category: 'performance', impact: 3, urgency: 3 }), 9);
  assert.equal(scoreToPriority(9), 'high');
});

test('billing issue with low impact/urgency scores 4 -> low', () => {
  assert.equal(triageScore({ category: 'billing', impact: 1, urgency: 1 }), 4);
  assert.equal(scoreToPriority(4), 'low');
});

test('feature request never exceeds medium without high impact/urgency', () => {
  assert.equal(triage({ category: 'feature_request', impact: 2, urgency: 2 }).priority, 'low');
  assert.equal(triage({ category: 'feature_request', impact: 5, urgency: 5 }).priority, 'high');
});

test('priority boundaries: 12 critical, 9 high, 6 medium, 5 low', () => {
  assert.equal(scoreToPriority(12), 'critical');
  assert.equal(scoreToPriority(11), 'high');
  assert.equal(scoreToPriority(9), 'high');
  assert.equal(scoreToPriority(8), 'medium');
  assert.equal(scoreToPriority(6), 'medium');
  assert.equal(scoreToPriority(5), 'low');
});

test('recommended SLA hours follow priority', () => {
  assert.equal(triage({ category: 'bug_report', impact: 5, urgency: 5 }).recommended_sla_hours, 2);
  assert.equal(triage({ category: 'billing', impact: 4, urgency: 4 }).recommended_sla_hours, 4);
  assert.equal(triage({ category: 'account', impact: 3, urgency: 3 }).recommended_sla_hours, 8);
  assert.equal(triage({ category: 'feature_request', impact: 1, urgency: 1 }).recommended_sla_hours, 24);
});
