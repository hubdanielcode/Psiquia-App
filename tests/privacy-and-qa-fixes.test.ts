import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  canAccessProfessionalWorkspace,
  formatAccountRoleLabel,
  normalizeAccountRole,
} from "@/modules/authentication/domain/professional-access";
import { adminUpdateUserRoleSchema } from "@/modules/admin/presentation/schemas/admin.schema";

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Modo Discreto CSS blurs both .discreet-blur and [data-privacy-blur='true']", () => {
  const css = readRepoFile("src/app/globals.css");
  assert.match(css, /html\[data-discreet="true"\]\s+\.discreet-blur/);
  assert.match(css, /html\[data-discreet="true"\]\s+\[data-privacy-blur="true"\]/);
});

test("Modo Discreto covers sensitive fiscal, Pix, CRP, profile, marketing, and WhatsApp log fields", () => {
  const tax = readRepoFile("src/components/tax/tax-workspace.tsx");
  for (const fieldId of ["booking-price", "prof-reg", "prof-cpf", "pix-key", "pix-receiver"]) {
    const idx = tax.indexOf(`id="${fieldId}"`);
    assert.ok(idx !== -1, `Expected field id="${fieldId}" in tax-workspace.tsx`);
    const snippet = tax.slice(idx, idx + 400);
    assert.match(snippet, /discreet-blur/, `Expected discreet-blur on ${fieldId}`);
  }

  const profile = [
    readRepoFile("src/components/profile/profile-hub-client.tsx"),
    readRepoFile("src/components/profile/profile-professional-card.tsx"),
  ].join("\n");
  for (const fieldId of ["profile-email", "prof-registry", "prof-price"]) {
    const idx = profile.indexOf(`id="${fieldId}"`);
    assert.ok(idx !== -1, `Expected field id="${fieldId}" in profile-hub-client.tsx`);
    const snippet = profile.slice(idx, idx + 400);
    assert.match(snippet, /discreet-blur/, `Expected discreet-blur on ${fieldId}`);
  }

  const integrations = readRepoFile("src/components/integrations/integrations-workspace.tsx");
  assert.match(integrations, /discreet-blur[^>]*>\{overview\.googleCalendar\.accountEmail\}/);
  assert.match(integrations, /discreet-blur[^>]*>\{log\.patientName\}/);
  assert.match(integrations, /discreet-blur[^>]*>\{masks\.phoneNumber\(log\.phoneE164\)\}/);

  const marketing = readRepoFile("src/components/marketing/marketing-dashboard-client.tsx");
  assert.match(marketing, /discreet-blur[^>]*>\{formatBRL\(initialData\.summary\.totalRevenueCents\)\}/);
  assert.match(marketing, /discreet-blur[^>]*>\{formatBRL\(initialData\.summary\.pendingCommissionCents\)\}/);
});

test("CRP submission persists to DB before AI pre-check and revalidates /admin", () => {
  const directory = readRepoFile("src/modules/directory/application/crp-submission.application.ts");
  const directoryAction = readRepoFile("src/actions/directory.ts");
  const upsertIdx = directory.indexOf("prisma.clinicScheduleConfig.upsert");
  const aiCheckIdx = directory.indexOf("runDualCrpDocumentAiCheck(");

  assert.ok(upsertIdx !== -1, "Expected prisma.clinicScheduleConfig.upsert in crp-submission.application.ts");
  assert.ok(aiCheckIdx !== -1, "Expected runDualCrpDocumentAiCheck in crp-submission.application.ts");
  assert.ok(
    upsertIdx < aiCheckIdx,
    "CRP document must be persisted before running AI pre-check so serverless timeouts cannot drop submissions",
  );
  assert.match(directoryAction, /revalidatePath\("\/admin"\)/);
});

test("Clinical documents resolve share URL via getAppBaseUrl before DB insert and parse /documentos/ token", () => {
  const docsAction = readRepoFile("src/modules/clinical/application/clinical-documents.application.ts");
  assert.doesNotMatch(docsAction, /getPublicAppUrl/);
  assert.match(docsAction, /getAppBaseUrl\(\)/);

  const shareUrlIdx = docsAction.indexOf("const shareUrl = `${getAppBaseUrl()}/documentos/${token}`");
  const createIdx = docsAction.indexOf("prisma.clinicalDocument.create(");
  assert.ok(shareUrlIdx !== -1 && createIdx !== -1 && shareUrlIdx < createIdx);

  const sendDialog = readRepoFile("src/components/patients/document-send-dialog.tsx");
  assert.match(sendDialog, /\\\/documentos\\\//);
  assert.doesNotMatch(sendDialog, /\\\/documents\\\//);
});

test("ADMIN role unlocks full professional workspace without CRP and is accepted by adminUpdateUserRoleSchema", () => {
  assert.equal(normalizeAccountRole("admin"), "ADMIN");
  assert.equal(formatAccountRoleLabel("ADMIN"), "Admin");
  assert.equal(
    canAccessProfessionalWorkspace({
      role: "ADMIN",
      crpCode: null,
      professionalRegistry: null,
    }),
    true,
  );
  assert.equal(
    canAccessProfessionalWorkspace({
      role: "PATIENT",
      isAdmin: true,
      crpCode: null,
    }),
    true,
  );
  assert.equal(
    canAccessProfessionalWorkspace({
      role: "PROFESSIONAL",
      crpCode: null,
    }),
    false,
  );

  const parsedAdmin = adminUpdateUserRoleSchema.safeParse({
    userId: "11111111-1111-4111-8111-111111111111",
    role: "ADMIN",
    crpCode: null,
  });
  assert.equal(parsedAdmin.success, true);
});
