import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Characterization test: inspects src/components/auth/auth-form.tsx for the duplicated prefix check.
test("QA-16 (characterization): AuthForm does not duplicate identical nextPath.startsWith('/agendar/') condition", () => {
  const filePath = path.join(process.cwd(), "src", "components", "auth", "auth-form.tsx");
  const source = fs.readFileSync(filePath, "utf8");

  assert.equal(
    source.includes('nextPath.startsWith("/agendar/") || nextPath.startsWith("/agendar/")'),
    false,
    "Condição duplicada idêntica nextPath.startsWith(\"/agendar/\") || nextPath.startsWith(\"/agendar/\") não deve existir em AuthForm",
  );
});
