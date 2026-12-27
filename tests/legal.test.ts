import test from "node:test";
import assert from "node:assert/strict";
import {
  CDC_WITHDRAWAL_DAYS,
  getLegalOperatorIdentity,
  LEGAL_COOKIES,
  LEGAL_LAST_UPDATED,
  LEGAL_NAV_ITEMS,
  LEGAL_OPERATOR,
  LEGAL_SUBPROCESSORS,
  LEGAL_VERSION,
} from "@/shared/content/legal";
import { parseDDMMYYToUTC3Date } from "@/shared/datetime/date-utils";

test("exposes all required legal and FAQ navigation routes with complete metadata", () => {
  const hrefs = LEGAL_NAV_ITEMS.map((item) => item.href);
  assert.deepEqual(hrefs, ["/termos", "/privacidade", "/dpa", "/reembolso", "/faq"]);
  assert.equal(new Set(hrefs).size, 5);

  for (const item of LEGAL_NAV_ITEMS) {
    assert.ok(item.href.startsWith("/"));
    assert.ok(item.label.trim().length > 0);
    assert.ok(item.shortLabel.trim().length > 0);
    assert.ok(item.description.trim().length > 0);
  }
});

test("exposes valid operator identification, version, and UTC-3 DD/MM/YY last-updated date", () => {
  assert.ok(parseDDMMYYToUTC3Date(LEGAL_LAST_UPDATED, 12) instanceof Date);
  assert.ok(LEGAL_VERSION.trim().length > 0);
  assert.equal(LEGAL_OPERATOR.brandName, "Psiquia");
  assert.ok(LEGAL_OPERATOR.companyName.trim().length > 0);
  assert.equal(LEGAL_OPERATOR.companyName.includes("Ltda"), false);
  assert.equal(LEGAL_OPERATOR.companyName.includes("Razão Social"), false);
  assert.ok(LEGAL_OPERATOR.cpf.trim().length > 0);
  assert.equal(LEGAL_OPERATOR.cnpj, "");
  assert.ok(LEGAL_OPERATOR.address.trim().length > 0);
  assert.match(LEGAL_OPERATOR.supportEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  assert.match(LEGAL_OPERATOR.privacyEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  assert.ok(LEGAL_OPERATOR.dpoName.trim().length > 0);
  assert.ok(LEGAL_OPERATOR.hostProvider.trim().length > 0);
  assert.ok(LEGAL_OPERATOR.jurisdictionCity.trim().length > 0);
});

test("formats operator identity as natural person (CPF) when CNPJ is absent and as CNPJ when present", () => {
  const naturalPerson = getLegalOperatorIdentity({
    companyName: "[Nome completo de teste]",
    cnpj: "",
    cpf: "[CPF de teste]",
    address: "[Cidade/UF — Brasil]",
  });
  assert.equal(naturalPerson.name, "[Nome completo de teste]");
  assert.equal(naturalPerson.documentLabel, "CPF");
  assert.equal(naturalPerson.documentValue, "[CPF de teste]");
  assert.equal(naturalPerson.locationLabel, "Localidade");

  const legalEntity = getLegalOperatorIdentity({
    companyName: "[Empresa de teste]",
    cnpj: "[CNPJ de teste]",
    cpf: "[CPF de teste]",
    address: "[Cidade/UF — Brasil]",
  });
  assert.equal(legalEntity.name, "[Empresa de teste]");
  assert.equal(legalEntity.documentLabel, "CNPJ");
  assert.equal(legalEntity.documentValue, "[CNPJ de teste]");
  assert.equal(legalEntity.locationLabel, "Sede");
});

test("lists all required subprocessors with HTTPS privacy links including Gemini AI disclosure", () => {
  const names = LEGAL_SUBPROCESSORS.map((s) => s.name.toLowerCase());
  assert.ok(names.some((n) => n.includes("supabase")));
  assert.ok(names.some((n) => n.includes("stripe")));
  assert.ok(names.some((n) => n.includes("google") && n.includes("gemini")));
  assert.ok(names.some((n) => n.includes("anthropic") && n.includes("claude")));
  assert.equal(LEGAL_SUBPROCESSORS.length, 5);

  for (const sub of LEGAL_SUBPROCESSORS) {
    assert.ok(sub.role.trim().length > 0);
    assert.ok(sub.dataProcessed.trim().length > 0);
    assert.ok(sub.location.trim().length > 0);
    assert.ok(sub.privacyUrl.startsWith("https://"), `Expected HTTPS privacyUrl for ${sub.name}`);
  }
});

test("enforces 7-day CDC withdrawal period and documents Auth.js and Stripe cookies", () => {
  assert.equal(CDC_WITHDRAWAL_DAYS, 7);
  assert.equal(LEGAL_COOKIES.length, 4);
  assert.ok(LEGAL_COOKIES.some((c) => c.name.includes("authjs.session-token")));
  assert.ok(LEGAL_COOKIES.some((c) => c.name.includes("authjs.csrf-token")));
  assert.ok(LEGAL_COOKIES.some((c) => c.name.includes("authjs.pkce")));
  assert.ok(LEGAL_COOKIES.some((c) => c.provider === "Stripe"));

  const validCategories = new Set(["Estritamente necessário", "Pagamento e segurança"]);
  for (const cookie of LEGAL_COOKIES) {
    assert.ok(validCategories.has(cookie.category));
    assert.ok(cookie.purpose.trim().length > 0);
    assert.ok(cookie.duration.trim().length > 0);
  }
});
