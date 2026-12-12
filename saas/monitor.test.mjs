import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { monitor } from './monitor.mjs';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE findings(id TEXT PRIMARY KEY, tenant TEXT, system TEXT, title TEXT,
      state TEXT, risk TEXT, next_review TEXT);
    CREATE TABLE alerts(tenant TEXT, finding_id TEXT, kind TEXT, created TEXT,
      PRIMARY KEY(tenant, finding_id, kind));
  `);
  const env = { DB: {
    prepare: sql => ({ bind: (...params) => () => ({ meta: db.prepare(sql).run(...params) }) }),
    batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(run => run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  }};
  const list = () => db.prepare('SELECT * FROM alerts ORDER BY tenant, finding_id, kind')
    .all().map(row => Object.values(row));
  return { db, list, run: iso => monitor(env, new Date(iso)) };
}

const start = '2026-12-11T23:59:59.000Z';
const next = '2026-12-12T00:00:00.000Z';

test('first run, same-day retry, UTC rollover and resolution across tenants', async t => {
  const { db, list, run } = fixture(t);
  db.exec(`
    INSERT INTO findings(id, tenant, state, risk, next_review) VALUES
      ('1', 'a', 'In progress', 'high', '2026-12-11'),
      ('2', 'b', 'Verified', 'high', '2026-12-12'),
      ('3', 'a', 'Open', 'low', ''),
      ('4', 'b', 'Ready for review', 'high', '');
  `);
  assert.deepEqual(await run(start), { opened: 3, cleared: 0 });
  assert.deepEqual(await run('2026-12-11T23:59:59.999Z'), { opened: 0, cleared: 0 });
  assert.deepEqual(list(), [
    ['a', '1', 'high_priority', start], ['a', '1', 'review_due', start],
    ['b', '4', 'high_priority', start]
  ]);
  db.exec("UPDATE findings SET risk='medium' WHERE id='4'");
  assert.deepEqual(await run(next), { opened: 2, cleared: 2 });
  assert.deepEqual(list(), [
    ['a', '1', 'high_priority', start], ['a', '1', 'review_overdue', next],
    ['b', '2', 'review_due', next]
  ]);
  db.exec(`
    UPDATE findings SET state='Verified', next_review='2027-01-01' WHERE id='1';
    DELETE FROM findings WHERE id='2';
  `);
  assert.deepEqual(await run(next), { opened: 0, cleared: 3 });
  assert.deepEqual(list(), []);
});

test('stale cross-tenant references clear without changing unrelated alerts', async t => {
  const { db, list, run } = fixture(t);
  db.exec(`
    INSERT INTO findings(id, tenant, state, risk, next_review)
      VALUES ('1', 'a', 'Open', 'high', '');
    INSERT INTO alerts VALUES ('b','1','high_priority','old'), ('a','1','custom','old');
  `);
  await run(start);
  assert.deepEqual(list(), [['a','1','custom','old'], ['a','1','high_priority',start]]);
});

test('failed insert rolls back alert cleanup', async t => {
  const { db, list, run } = fixture(t);
  db.exec(`
    INSERT INTO findings(id, tenant, state, risk, next_review)
      VALUES ('1', 'a', 'Open', 'high', '');
    INSERT INTO alerts VALUES ('a','1','review_due','old');
    CREATE TRIGGER fail BEFORE INSERT ON alerts BEGIN SELECT RAISE(ABORT, 'failure'); END;
  `);
  await assert.rejects(run(start), /failure/);
  assert.deepEqual(list(), [['a','1','review_due','old']]);
});
