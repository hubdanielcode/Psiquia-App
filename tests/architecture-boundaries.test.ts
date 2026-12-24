import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function listTsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.endsWith(".ts") || entry.endsWith(".tsx")) {
      results.push(full);
    }
  }
  return results;
}

test("architecture: Server Actions do not import other Server Actions", () => {
  const actionsDir = path.join(ROOT, "src/actions");
  const files = listTsFiles(actionsDir);
  assert.ok(files.length > 0, "Expected files in src/actions");

  const violations: string[] = [];
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const matches = content.match(/from\s+["']@\/actions\/[^"']+["']/g);
    if (matches && matches.length > 0) {
      violations.push(`${path.relative(ROOT, file)}: ${matches.join(", ")}`);
    }
  }

  assert.deepEqual(violations, [], `Cross-action imports found:\n${violations.join("\n")}`);
});

test("architecture: src/modules and src/shared do not import src/actions or src/components", () => {
  const targets = [
    ...listTsFiles(path.join(ROOT, "src/modules")),
    ...listTsFiles(path.join(ROOT, "src/shared")),
  ];
  assert.ok(targets.length > 0, "Expected files in src/modules and src/shared");

  const violations: string[] = [];
  for (const file of targets) {
    const content = readFileSync(file, "utf8");
    const badMatches = content.match(/from\s+["']@\/(?:actions|components)\/[^"']+["']/g);
    if (badMatches && badMatches.length > 0) {
      violations.push(`${path.relative(ROOT, file)}: ${badMatches.join(", ")}`);
    }
  }

  assert.deepEqual(violations, [], `Forbidden layer imports found:\n${violations.join("\n")}`);
});

test("governance: every Prisma model table is locked down in src/prisma/rls-lockdown.sql", () => {
  const schema = readFileSync(path.join(ROOT, "src/prisma/schema.prisma"), "utf8");
  const rlsSql = readFileSync(path.join(ROOT, "src/prisma/rls-lockdown.sql"), "utf8");

  const mappedTables = [...schema.matchAll(/@@map\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(mappedTables.length > 0, "Expected @@map table names in src/prisma/schema.prisma");

  const missingRls = mappedTables.filter(
    (table) => !new RegExp(`ALTER TABLE\\s+public\\.${table}\\s+ENABLE ROW LEVEL SECURITY`, "i").test(rlsSql),
  );

  assert.deepEqual(
    missingRls,
    [],
    `Tables missing ENABLE ROW LEVEL SECURITY in src/prisma/rls-lockdown.sql: ${missingRls.join(", ")}`,
  );
});
