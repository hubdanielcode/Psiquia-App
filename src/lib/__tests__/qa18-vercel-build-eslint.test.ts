import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Characterization test: checks that Vercel next build will not fail/error due to missing ESLint.
test("QA-18 (characterization): package.json has no UTF-8 BOM and Next.js build ESLint requirement is satisfied or explicitly disabled", () => {
  const pkgPath = path.join(process.cwd(), "package.json");
  const pkgBytes = fs.readFileSync(pkgPath);
  const hasBom = pkgBytes.length >= 3 && pkgBytes[0] === 0xef && pkgBytes[1] === 0xbb && pkgBytes[2] === 0xbf;
  assert.equal(hasBom, false, "package.json deve ser UTF-8 sem BOM");

  const pkg = JSON.parse(pkgBytes.toString("utf8")) as {
    devDependencies?: Record<string, string>;
    dependencies?: Record<string, string>;
  };
  const hasEslint = Boolean(pkg.devDependencies?.eslint || pkg.dependencies?.eslint);

  const nextConfigPath = path.join(process.cwd(), "next.config.ts");
  const nextConfigSource = fs.readFileSync(nextConfigPath, "utf8");
  const ignoresDuringBuilds = /eslint\s*:\s*\{[\s\S]*?ignoreDuringBuilds\s*:\s*true/.test(nextConfigSource);

  assert.equal(
    hasEslint || ignoresDuringBuilds,
    true,
    "O projeto precisa ter `eslint` instalado ou `eslint: { ignoreDuringBuilds: true }` em next.config.ts para eliminar o erro no build da Vercel",
  );
});
