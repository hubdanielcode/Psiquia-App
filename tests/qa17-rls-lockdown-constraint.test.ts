import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Characterization test: validates src/prisma/rls-lockdown.sql static definition without connecting to Postgres.
test("QA-17 (characterization): src/prisma/rls-lockdown.sql uses immutable tsrange in UTC, is idempotent without DO $$, and includes verification query", () => {
  const sqlPath = path.join(process.cwd(), "src", "prisma", "rls-lockdown.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");

  assert.equal(/\bDO\s+\$\$/i.test(sql), false, "Não deve conter bloco DO $$ (quebra no editor SQL do Supabase)");
  assert.equal(/\btstzrange\s*\(/i.test(sql), false, "Não deve usar tstzrange() sobre timestamptz na exclusion constraint");
  assert.match(sql, /\btsrange\s*\(/i, "Deve usar tsrange() na exclusion constraint");
  assert.match(sql, /AT TIME ZONE 'UTC'/i, "Deve converter date com AT TIME ZONE 'UTC'");
  assert.match(
    sql,
    /DROP CONSTRAINT IF EXISTS\s+appointments_no_overlapping_active_slots/i,
    "Deve ser idempotente via DROP CONSTRAINT IF EXISTS antes do ADD CONSTRAINT",
  );
  assert.match(sql, /Optional/i, "Deve manter comentário indicando que a constraint é opcional");
  assert.match(sql, /pg_constraint/i, "Deve incluir consulta de verificação em pg_constraint");
});
