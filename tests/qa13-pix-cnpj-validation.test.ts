import test from "node:test";
import assert from "node:assert/strict";
import { generatePixBrCode, isValidPixKey, normalizePixKey, pixSettingsSchema } from "@/modules/billing/domain/pix-brcode";

test("QA-13: isValidPixKey valida CNPJ numerico pelo Modulo 11 e rejeita digitos verificadores invalidos e todo zerado", () => {
  // CNPJs numericos validos (incluindo resto 0 e resto 1 que geram DV 0)
  assert.equal(isValidPixKey("11.222.333/0001-81"), true);
  assert.equal(isValidPixKey("11222333000181"), true);
  assert.equal(isValidPixKey("00.000.000/0001-91"), true);
  assert.equal(isValidPixKey("00.000.000/0014-06"), true); // DV1 = 0 (resto 0)
  assert.equal(isValidPixKey("00.000.000/0006-04"), true); // DV1 = 0 (resto 1)
  assert.equal(isValidPixKey("00.000.000/0026-40"), true); // DV2 = 0 (resto 1)

  // CNPJs numericos invalidos
  assert.equal(isValidPixKey("11.222.333/0001-82"), false);
  assert.equal(isValidPixKey("11.222.333/0001-91"), false);
  assert.equal(isValidPixKey("12.345.678/0001-00"), false);
  assert.equal(isValidPixKey("00.000.000/0000-00"), false);
  assert.equal(isValidPixKey("00000000000000"), false);
  assert.equal(isValidPixKey("11111111111111"), false);
  assert.equal(isValidPixKey("abc11222333000181xyz"), false);

  const invalidParsed = pixSettingsSchema.safeParse({ pixKey: "11.222.333/0001-99" });
  assert.equal(invalidParsed.success, false);
});

test("QA-13: isValidPixKey e normalizePixKey suportam CNPJ alfanumerico conforme regra oficial da RFB", () => {
  // Exemplo oficial da Receita Federal (IN RFB 2.229/2024): 12.ABC.345/01DE-35
  assert.equal(isValidPixKey("12.ABC.345/01DE-35"), true);
  assert.equal(isValidPixKey("12ABC34501DE35"), true);
  assert.equal(isValidPixKey("12.abc.345/01de-35"), true);
  assert.equal(isValidPixKey("ZZ.ZZZ.ZZZ/ZZZZ-62"), true);

  // Normalizacao: sem pontuacao e em maiusculas (padrao DICT / BR Code)
  assert.equal(normalizePixKey("12.ABC.345/01DE-35"), "12ABC34501DE35");
  assert.equal(normalizePixKey("12.abc.345/01de-35"), "12ABC34501DE35");
  assert.equal(normalizePixKey("11.222.333/0001-81"), "11222333000181");

  const parsedAlpha = pixSettingsSchema.safeParse({
    pixKey: "12.abc.345/01de-35",
    pixReceiverName: "Clinica Exemplo",
    pixCity: "Sao Paulo",
  });
  assert.equal(parsedAlpha.success, true);
  if (parsedAlpha.success) {
    assert.equal(parsedAlpha.data.pixKey, "12ABC34501DE35");
  }

  const brCode = generatePixBrCode({
    pixKey: "12.abc.345/01de-35",
    receiverName: "Clinica Exemplo",
    city: "Sao Paulo",
  });
  assert.ok(brCode);
  assert.ok(brCode.includes("011412ABC34501DE35"));

  // CNPJs alfanumericos invalidos
  assert.equal(isValidPixKey("12.ABC.345/01DE-36"), false); // DV2 errado
  assert.equal(isValidPixKey("12.ABC.345/01DE-45"), false); // DV1 errado
  assert.equal(isValidPixKey("12.ABC.345/01DE-3A"), false); // letra no DV
  assert.equal(isValidPixKey("12.ABC.345/01DE-AA"), false); // letras nos DVs
  assert.equal(isValidPixKey("12.ABÇ.345/01DE-35"), false); // caractere fora de A-Z
  assert.equal(isValidPixKey("12.ABC.345/01DE-359"), false); // tamanho > 14
  assert.equal(isValidPixKey("12.ABC.345/01D-35"), false); // tamanho < 14

  const invalidAlpha = pixSettingsSchema.safeParse({ pixKey: "12.ABC.345/01DE-99" });
  assert.equal(invalidAlpha.success, false);
});

test("QA-13: CPF aceita mascara normal, recusa texto/letras misturados e recusa digitos repetidos", () => {
  assert.equal(isValidPixKey("529.982.247-25"), true);
  assert.equal(isValidPixKey("52998224725"), true);
  assert.equal(normalizePixKey("529.982.247-25"), "52998224725");

  // Texto ou letras misturados devem ser recusados
  assert.equal(isValidPixKey("CPF: 529.982.247-25"), false);
  assert.equal(isValidPixKey("abc52998224725xyz"), false);

  // Todos os digitos iguais devem ser recusados
  assert.equal(isValidPixKey("000.000.000-00"), false);
  assert.equal(isValidPixKey("111.111.111-11"), false);
  assert.equal(isValidPixKey("22222222222"), false);
  assert.equal(isValidPixKey("999.999.999-99"), false);
});

test("QA-13: telefone aceita mascara (2A), exige celular valido para +55 (2B) e mantem regra para outros paises", () => {
  // 2A: celular +55 com e sem mascara
  assert.equal(isValidPixKey("+5511999998888"), true);
  assert.equal(isValidPixKey("+55 (11) 99999-8888"), true);
  assert.equal(isValidPixKey("+55 21 98888-7777"), true);
  assert.equal(normalizePixKey("+55 (21) 98888-7777"), "+5521988887777");

  const parsedPhone = pixSettingsSchema.safeParse({ pixKey: "+55 (11) 99999-8888" });
  assert.equal(parsedPhone.success, true);
  if (parsedPhone.success) {
    assert.equal(parsedPhone.data.pixKey, "+5511999998888");
  }

  // 2B: +55 invalido (sem 9, DDD com 0, faltando ou sobrando digito, texto misturado)
  assert.equal(isValidPixKey("+5511812345678"), false);
  assert.equal(isValidPixKey("+55 (11) 81234-5678"), false);
  assert.equal(isValidPixKey("+5500999998888"), false);
  assert.equal(isValidPixKey("+5510999998888"), false);
  assert.equal(isValidPixKey("+551199999888"), false);
  assert.equal(isValidPixKey("+55119999988889"), false);
  assert.equal(isValidPixKey("+55 11 99999-8888abc"), false);

  // Outros paises mantem a regra E.164 (11 a 15 digitos apos +, com ou sem mascara)
  assert.equal(isValidPixKey("+14155552671"), true);
  assert.equal(isValidPixKey("+1 (415) 555-2671"), true);
  assert.equal(isValidPixKey("+351912345678"), true);
  assert.equal(isValidPixKey("+12345"), false);
});

test("QA-13: e-mail recusa formatos invalidos e continua aceitando enderecos validos com +, _ e -", () => {
  assert.equal(isValidPixKey("DRA.CAMILA@Clinica.com"), true);
  assert.equal(normalizePixKey("DRA.CAMILA@Clinica.com"), "dra.camila@clinica.com");
  assert.equal(isValidPixKey("dra.camila+pix_01@clinica-sp.com.br"), true);
  assert.equal(isValidPixKey("ana_maria-silva@sub.dominio.com"), true);

  // Formatos invalidos listados
  assert.equal(isValidPixKey("maria..silva@gmail.com"), false);
  assert.equal(isValidPixKey(".maria@gmail.com"), false);
  assert.equal(isValidPixKey("maria.@gmail.com"), false);
  assert.equal(isValidPixKey("maria@-gmail.com"), false);
  assert.equal(isValidPixKey("maria@gmail-.com"), false);
  assert.equal(isValidPixKey("maria@gmail..com"), false);
  assert.equal(isValidPixKey("maria@clínica.com"), false);
  assert.equal(isValidPixKey("maria@clinica.12"), false);
});

test("QA-13: chave aleatoria usa formato completo do UUID em normalizePixKey (4A) e recusa UUID todo zerado (4B-1)", () => {
  // UUID valido (incluindo nao-v4, mantendo 4B-1)
  assert.equal(isValidPixKey("123E4567-E89B-12D3-A456-426614174000"), true);
  assert.equal(normalizePixKey("123E4567-E89B-12D3-A456-426614174000"), "123e4567-e89b-12d3-a456-426614174000");

  // 4B-1: UUID todo zerado deve ser recusado
  assert.equal(isValidPixKey("00000000-0000-0000-0000-000000000000"), false);

  // 4A: string que apenas comeca com 8 hex + hifen nao deve ser tratada como UUID em normalizePixKey
  assert.equal(normalizePixKey("DEADBEEF-NAO-E-UUID"), "DEADBEEF-NAO-E-UUID");
});
