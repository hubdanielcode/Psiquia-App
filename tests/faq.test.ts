import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;
import { FAQ_ITEMS } from "@/shared/content/faq";
import { BILLING_PLANS } from "@/modules/billing/domain/billing";
import { CookieConsentProvider } from "@/components/legal/cookie-consent-provider";
import FaqPage from "@/app/(main)/faq/page";

test("FAQ_ITEMS covers both psychologists and patients with unique IDs and current pricing", () => {
  const ids = new Set(FAQ_ITEMS.map((item) => item.id));
  assert.equal(ids.size, FAQ_ITEMS.length);

  assert.ok(FAQ_ITEMS.some((item) => item.audience === "psychologist"));
  assert.ok(FAQ_ITEMS.some((item) => item.audience === "patient"));

  for (const item of FAQ_ITEMS) {
    assert.ok(item.question.trim().length > 10);
    assert.ok(item.answer.trim().length > 20);
  }

  const pricingFaq = FAQ_ITEMS.find((item) => item.id === "plans-and-pricing");
  assert.ok(pricingFaq);
  assert.ok(pricingFaq.answer.includes(BILLING_PLANS.PRO.monthly.regularPriceLabel));
  assert.ok(pricingFaq.answer.includes(BILLING_PLANS.PRO.yearly.regularPriceLabel));
  assert.ok(pricingFaq.answer.includes(BILLING_PLANS.ULTRA.monthly.regularPriceLabel));
  assert.ok(pricingFaq.answer.includes(BILLING_PLANS.ULTRA.yearly.regularPriceLabel));

  const vitrineFaq = FAQ_ITEMS.find((item) => item.id === "vitrine-commission");
  assert.ok(vitrineFaq);
  assert.ok(vitrineFaq.answer.includes("**Psiquia Pro** ou **Psiquia Ultra**"));
  assert.ok(vitrineFaq.answer.includes("/agendar/seu-nome"));
  assert.ok(vitrineFaq.answer.includes("antes de você entrar na Vitrine"));
});

test("FaqPage renders SSR markup using LegalDocumentShell with psychologist and patient sections and clickable route links", () => {
  const html = renderToStaticMarkup(
    React.createElement(CookieConsentProvider, null, React.createElement(FaqPage)),
  );
  assert.ok(html.includes("Perguntas Frequentes (FAQ)"));
  assert.ok(html.includes("Para Psicólogos"));
  assert.ok(html.includes("Para Pacientes"));
  assert.ok(html.includes("Central Legal do Psiquia"));
  assert.ok(html.includes('href="/consultas"'));
  assert.ok(!html.includes('href="/agendar/seu-nome"'));
});
