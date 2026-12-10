// Triage: score a ticket from category, impact and urgency, then map the
// score to a priority. Pure function — easy to test in isolation.
export function triageScore({ category, impact, urgency }) {
  const categoryWeight = {
    bug_report: 3,
    performance: 3,
    billing: 2,
    login_access: 2,
    account: 1,
    feature_request: 0,
  }[category] ?? 0;
  // impact / urgency are 1..5
  return categoryWeight + impact + urgency;
}

export function scoreToPriority(score) {
  if (score >= 12) return 'critical';
  if (score >= 9) return 'high';
  if (score >= 6) return 'medium';
  return 'low';
}

export function triage({ category, impact, urgency }) {
  const score = triageScore({ category, impact, urgency });
  const priority = scoreToPriority(score);
  const slaHours = { critical: 2, high: 4, medium: 8, low: 24 }[priority];
  return { score, priority, recommended_sla_hours: slaHours };
}
