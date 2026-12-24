import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import fs from "node:fs";
import path from "node:path";

let mockedSession: { user?: { id?: string; email?: string; name?: string } } | null = {
  user: { id: "prof-qa13-1", email: "psico.qa13@psiquia.test", name: "Dra. Camila" },
};

const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;

(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === "next/cache") {
    return { revalidatePath: () => {} };
  }
  if (request === "server-only") {
    return {};
  }
  if (request === "react") {
    const actualReact = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualReact,
      cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    };
  }
  if (request === "@/auth" || request.endsWith("/auth") || request.endsWith("\\auth")) {
    return { auth: async () => mockedSession };
  }
  return origLoad.call(this, request, parent, isMain);
};

test("QA-13 (/fiscal): detectPixKeyType e getPixKeyConfirmationPreview cobrem todos os tipos e so pedem confirmacao quando a chave muda", async () => {
  const pixModule = (await import("@/modules/billing/domain/pix-brcode")) as Record<string, unknown>;
  assert.equal(typeof pixModule.detectPixKeyType, "function", "detectPixKeyType deve ser exportada em pix-brcode.ts");
  assert.equal(
    typeof pixModule.getPixKeyConfirmationPreview,
    "function",
    "getPixKeyConfirmationPreview deve ser exportada em pix-brcode.ts",
  );

  const detectPixKeyType = pixModule.detectPixKeyType as (raw: string | null | undefined) => string | null;
  const getPixKeyConfirmationPreview = pixModule.getPixKeyConfirmationPreview as (
    draft: string | null | undefined,
    saved: string | null | undefined,
  ) => { type: string; normalizedKey: string } | null;

  assert.equal(detectPixKeyType("529.982.247-25"), "CPF");
  assert.equal(detectPixKeyType("11.222.333/0001-81"), "CNPJ");
  assert.equal(detectPixKeyType("12.abc.345/01de-35"), "CNPJ");
  assert.equal(detectPixKeyType("Dra.Camila+pix_01@Clinica-SP.com.br"), "e-mail");
  assert.equal(detectPixKeyType("+55 (11) 99999-8888"), "telefone");
  assert.equal(detectPixKeyType("123E4567-E89B-12D3-A456-426614174000"), "chave aleatória");
  assert.equal(detectPixKeyType("11.222.333/0001-99"), null);

  // Nova chave -> pede confirmacao com tipo e chave normalizada
  assert.deepEqual(getPixKeyConfirmationPreview("12.abc.345/01de-35", null), {
    type: "CNPJ",
    normalizedKey: "12ABC34501DE35",
  });
  assert.deepEqual(getPixKeyConfirmationPreview("+55 (11) 99999-8888", "52998224725"), {
    type: "telefone",
    normalizedKey: "+5511999998888",
  });

  // Chave igual a ja salva (inclusive com mascara diferente) -> nao pede confirmacao
  assert.equal(getPixKeyConfirmationPreview("+55 (11) 99999-8888", "+5511999998888"), null);
  assert.equal(getPixKeyConfirmationPreview("12.abc.345/01de-35", "12ABC34501DE35"), null);
  assert.equal(getPixKeyConfirmationPreview("", "+5511999998888"), null);
  assert.equal(getPixKeyConfirmationPreview("   ", null), null);
});

test("QA-13 (/fiscal): updateBookingAndFiscalProfileAction salva CNPJ alfanumerico, telefone com mascara, e-mail e EVP em banco simulado e recusa chave invalida", async () => {
  const { prisma } = await import("@/shared/database/prisma");
  const { updateBookingAndFiscalProfileAction } = await import("../src/actions/booking");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;

  let upsertCount = 0;
  let lastSavedPixKey: string | null = null;

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "prof-qa13-1",
    role: "PROFESSIONAL",
    email: "psico.qa13@psiquia.test",
    name: "Dra. Camila",
    image: null,
    scheduleConfig: {
      crpCode: "06/123456",
      professionalRegistry: "06/123456",
      crpVerificationStatus: "VERIFIED",
    },
  });

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = async (args: {
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }) => {
    upsertCount += 1;
    const pixKey = (args.update.pixKey ?? args.create.pixKey ?? null) as string | null;
    lastSavedPixKey = pixKey;
    return {
      bookingEnabled: false,
      bookingSlug: null,
      clinicName: "Clinica Teste",
      professionalTitle: null,
      professionalRegistry: "06/123456",
      professionalCpf: null,
      defaultBookingPriceCents: null,
      bookingDescription: null,
      pixKey,
      pixReceiverName: "Dra. Camila",
      pixCity: "Sao Paulo",
    };
  };

  try {
    const baseInput = {
      bookingEnabled: false,
      bookingSlug: null,
      clinicName: "Clinica Teste",
      professionalTitle: null,
      professionalRegistry: "CRP 06/123456",
      professionalCpf: null,
      defaultBookingPriceCents: null,
      bookingDescription: null,
      pixReceiverName: "Dra. Camila",
      pixCity: "Sao Paulo",
    };

    const validCases: Array<{ input: string; expected: string }> = [
      { input: "12.abc.345/01de-35", expected: "12ABC34501DE35" },
      { input: "+55 (11) 99999-8888", expected: "+5511999998888" },
      { input: "Dra.Camila+pix_01@Clinica-SP.com.br", expected: "dra.camila+pix_01@clinica-sp.com.br" },
      { input: "123E4567-E89B-12D3-A456-426614174000", expected: "123e4567-e89b-12d3-a456-426614174000" },
    ];

    for (const tc of validCases) {
      const res = await updateBookingAndFiscalProfileAction({ ...baseInput, pixKey: tc.input });
      assert.equal(res.success, true, `Esperava sucesso para ${tc.input}: ${res.message}`);
      assert.equal(res.data?.pixKey, tc.expected);
      assert.equal(lastSavedPixKey, tc.expected);
    }
    assert.equal(upsertCount, validCases.length);

    const invalidCases = [
      "11.222.333/0001-99",
      "+55 (11) 81234-5678",
      "maria..silva@gmail.com",
      "00000000-0000-0000-0000-000000000000",
    ];
    for (const bad of invalidCases) {
      const res = await updateBookingAndFiscalProfileAction({ ...baseInput, pixKey: bad });
      assert.equal(res.success, false, `Esperava recusa para ${bad}`);
      assert.ok(res.message.toLowerCase().includes("chave pix válida"), `Mensagem pouco clara para ${bad}: ${res.message}`);
    }
    assert.equal(upsertCount, validCases.length, "Chave invalida nunca deve chamar upsert no banco");
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
  }
});

test("QA-13 (/fiscal): FiscalWorkspace exibe confirmacao inline com Confirmar/Corrigir, aviso de nao verificacao bancaria e atualiza o campo apos salvar", () => {
  const root = path.resolve(__dirname, "..");
  const src = fs.readFileSync(path.join(root, "src/components/tax/tax-workspace.tsx"), "utf8");

  assert.ok(src.includes("getPixKeyConfirmationPreview"), "FiscalWorkspace deve usar getPixKeyConfirmationPreview");
  assert.ok(src.includes("Confirmar"), "Confirmacao inline deve ter botao Confirmar");
  assert.ok(src.includes("Corrigir"), "Confirmacao inline deve ter botao Corrigir");
  assert.ok(
    src.includes("não verifica no banco se") && src.includes("a quem ela pertence"),
    "Confirmacao inline deve avisar que o app nao verifica no banco se a chave existe ou a quem pertence",
  );
  assert.ok(src.includes("setPixKey(res.data.pixKey ?? \"\")"), "FiscalWorkspace deve atualizar pixKey exibida apos salvar");
  assert.ok(src.includes("maxLength={77}"), "Campo pix-key deve manter maxLength={77}");
  assert.equal(src.includes("window.confirm"), false, "Confirmacao deve ser inline na pagina, sem window.confirm");
});
