// A future review can become due even after the last fix was verified.
// ISO calendar dates use the UTC day of this run.
const expected = `
  WITH expected(tenant, finding_id, kind) AS (
    SELECT tenant, id, CASE WHEN next_review = ?1 THEN 'review_due' ELSE 'review_overdue' END
    FROM findings WHERE next_review <> '' AND next_review <= ?1
    UNION ALL
    SELECT tenant, id, 'high_priority'
    FROM findings WHERE risk = 'high' AND state <> 'Verified'
  )
`;

export async function monitor(env, now = new Date()) {
  const created = now.toISOString();
  const day = created.slice(0, 10);
  const db = env.DB;
  // Reconcile both sets atomically. Retries must preserve the first observed time.
  const [cleared, opened] = await db.batch([
    db.prepare(expected + `
      DELETE FROM alerts
      WHERE kind IN ('review_due', 'review_overdue', 'high_priority')
        AND NOT EXISTS (
          SELECT 1 FROM expected e
          WHERE e.tenant = alerts.tenant
            AND e.finding_id = alerts.finding_id
            AND e.kind = alerts.kind
        )
    `).bind(day),
    db.prepare(expected + `
      INSERT INTO alerts (tenant, finding_id, kind, created)
      SELECT tenant, finding_id, kind, ?2 FROM expected WHERE true
      ON CONFLICT (tenant, finding_id, kind) DO NOTHING
    `).bind(day, created)
  ]);
  return { cleared: cleared.meta.changes, opened: opened.meta.changes };
}
