import test from "node:test";
import assert from "node:assert/strict";
import { masks } from "@/shared/validation/masks";
import { regex } from "@/shared/validation/regex";
import {
  REGEX,
  hasNoEmoji,
  isStrongPassword,
  isValidBRLCurrency,
  isValidBookingSlugFormat,
  isValidDateBR,
  isValidEmail,
  isValidFullName,
  isValidPersonName,
  isValidPhoneBR,
  isValidProfessionalRegistry,
  isValidSpecialtyTitle,
  isValidTimeHHMM,
  unmaskDigits,
} from "@/shared/validation/masks-and-regex";
import { parseBRLInputToCents } from "@/modules/assistant/domain/assistant-utils";
import {
  appointmentInputSchema,
  flexibleAppointmentInputSchema,
} from "@/modules/appointments/presentation/schemas/appointment.schema";
import {
  bookingAndFiscalProfileSchema,
  publicBookingRequestSchema,
} from "@/modules/booking/presentation/schemas/booking.schema";
import {
  patientInputSchema,
} from "@/modules/patients/presentation/schemas/patient.schema";
import {
  signUpSchema,
} from "@/modules/authentication/presentation/schemas/auth.schema";

test("masks.name applies PT-BR title case, blocks digits/symbols/emojis, and caps repeated letters", () => {
  assert.equal(masks.name("maria clara da silva"), "Maria Clara da Silva");
  assert.equal(masks.name("dra. camila dos santos e sousa"), "Dra. Camila dos Santos e Sousa");
  assert.equal(masks.name("maria d'ávila-costa"), "Maria D'Ávila-Costa");
  assert.equal(masks.name("camilla vanessa ferreira"), "Camilla Vanessa Ferreira");

  // Exact user-reported failure cases
  assert.equal(masks.name("dsadasdas1321321A   312312 @"), "Dsadasdasa ");
  assert.equal(masks.name("AAAAAAAAAAAAAAAAASSSSSSSSSSSSSs"), "Aass");
  assert.equal(masks.name("Maria 😊 Silva!@#"), "Maria Silva");
});

test("masks.cpf progressively formats up to 11 digits and stays backspace-safe", () => {
  assert.equal(masks.cpf(""), "");
  assert.equal(masks.cpf("abc"), "");
  assert.equal(masks.cpf("529"), "529");
  assert.equal(masks.cpf("5299"), "529.9");
  assert.equal(masks.cpf("529982"), "529.982");
  assert.equal(masks.cpf("5299822"), "529.982.2");
  assert.equal(masks.cpf("529982247"), "529.982.247");
  assert.equal(masks.cpf("52998224725"), "529.982.247-25");
  assert.equal(masks.cpf("529.982.247-25999"), "529.982.247-25");
  assert.equal(regex.cpf.test(masks.cpf("52998224725")), true);
  assert.equal(unmaskDigits("529.982.247-25"), "52998224725");
});

test("masks.phoneNumber handles landline, mobile, pasted +55 prefix, and truncation", () => {
  assert.equal(masks.phoneNumber(""), "");
  assert.equal(masks.phoneNumber("21"), "21");
  assert.equal(masks.phoneNumber("219888"), "(21) 9888");
  assert.equal(masks.phoneNumber("2132224444"), "(21) 3222-4444");
  assert.equal(masks.phoneNumber("21988887777"), "(21) 98888-7777");
  assert.equal(masks.phoneNumber("+55 (21) 98888-7777"), "(21) 98888-7777");
  assert.equal(masks.phoneNumber("552132224444"), "(21) 3222-4444");
  assert.equal(masks.phoneNumber("005521988887777"), "(21) 98888-7777");
  assert.equal(regex.phoneNumber.test("(21) 3222-4444"), true);
  assert.equal(regex.phoneNumber.test("(21) 98888-7777"), true);
  assert.equal(regex.phoneMobile.test("(21) 98888-7777"), true);
  assert.equal(regex.phoneLandline.test("(21) 3222-4444"), true);
});

test("masks.sessionPrice formats cent-shift BRL with thousands dot (max 9.999,99) and round-trips with parseBRLInputToCents", () => {
  assert.equal(masks.sessionPrice(""), "");
  assert.equal(masks.sessionPrice("0"), "");
  assert.equal(masks.sessionPrice("0,00"), "");
  assert.equal(masks.sessionPrice("1"), "0,01");
  assert.equal(masks.sessionPrice("15"), "0,15");
  assert.equal(masks.sessionPrice("150"), "1,50");
  assert.equal(masks.sessionPrice("1500"), "15,00");
  assert.equal(masks.sessionPrice("15000"), "150,00");
  assert.equal(masks.sessionPrice("125000"), "1.250,00");
  assert.equal(masks.sessionPrice("R$ 1.250,90"), "1.250,90");
  assert.equal(masks.sessionPrice("999999"), "9.999,99");
  assert.equal(masks.sessionPrice("9999999"), "9.999,99");
  assert.equal(masks.sessionPrice("1250005"), "1.250,00");

  assert.deepEqual(parseBRLInputToCents(masks.sessionPrice("15000")), { valid: true, cents: 15000 });
  assert.deepEqual(parseBRLInputToCents(masks.sessionPrice("125090")), { valid: true, cents: 125090 });
  assert.equal(isValidBRLCurrency("1.250,90"), true);
  assert.equal(isValidBRLCurrency("200,50"), true);
  assert.equal(isValidBRLCurrency("abc"), false);
});

test("masks text, date/time, slug, registry, and enum label formatters work cleanly", () => {
  assert.equal(masks.email("  DRA.CAMILA@Clinica..com@br "), "dra.camila@clinica.combr");
  assert.equal(masks.dateDDMMYY("051226"), "05/12/26");
  assert.equal(masks.dateBR("05122026"), "05/12/2026");
  assert.equal(masks.time("0830"), "08:30");
  assert.equal(masks.packageCredits("12abc34"), "123");
  assert.equal(masks.recurrenceCount("12abc34"), "12");

  // Sentence capitalization + emoji stripping
  assert.equal(masks.appointmentNotes("primeira consulta. retorno confirmado! 😊"), "Primeira consulta. Retorno confirmado! ");
  assert.equal(masks.patientNotes("prefere tarde.   avaliação inicial ✨"), "Prefere tarde. Avaliação inicial ");
  assert.equal(masks.blockTitle("almoço clínico 🍽️"), "Almoço clínico ");
  assert.equal(masks.clinicalNoteTitle("sessão 4 — evolução 🧠"), "Sessão 4 — evolução ");
  assert.equal(masks.bookingDescription("atendimento online. duração 50 min. 💜"), "Atendimento online. Duração 50 min. ");

  // Fiscal / Public booking
  assert.equal(masks.bookingSlug("Dra. Camila São José"), "dra-camila-sao-jose");
  assert.equal(masks.clinicName("clínica vida & saúde 360 @#"), "Clínica vida & saúde 360 ");
  assert.equal(masks.professionalTitle("psicóloga clínica de casais 123"), "Psicóloga Clínica de Casais ");
  assert.equal(masks.professionalRegistry("crp 06/123456"), "CRP 06/123456");

  // Enum label masks
  assert.equal(masks.recurrenceFrequency("WEEKLY"), "Semanal (7 dias)");
  assert.equal(masks.recurrenceFrequency("BIWEEKLY"), "Quinzenal (14 dias)");
  assert.equal(masks.recurrenceFrequency("MONTHLY"), "Mensal (30 dias)");
  assert.equal(masks.slotDuration(50), "50 min");
  assert.equal(masks.paymentStatus("paid"), "Pago");
  assert.equal(masks.paymentStatus("pending"), "Cobrar");
  assert.equal(masks.whatsappTemplate("confirm"), "Confirmação");
  assert.equal(masks.planTier("PRO"), "Psiquia Pro");
  assert.equal(masks.billingInterval("yearly"), "Anual");
  assert.equal(masks.subscriptionStatus("ACTIVE"), "Ativo");
  assert.equal(masks.subscriptionStatus("PAST_DUE"), "Pagamento pendente");
});

test("centralized regex predicates and Zod schemas reject invalid names, gibberish, emojis, and bad formats", () => {
  assert.equal(isValidEmail("dra.camila@clinica.com.br"), true);
  assert.equal(isValidEmail("bad@"), false);
  assert.equal(isValidEmail("bad@localhost"), false);
  assert.equal(isValidEmail("bad@domain.123"), false);

  assert.equal(isValidPhoneBR("(21) 98888-7777"), true);
  assert.equal(isValidPhoneBR("(21) 3222-4444"), true);
  assert.equal(isValidPhoneBR("(00) 90000-0000"), false);
  assert.equal(isValidPhoneBR("12345"), false);

  assert.equal(isValidPersonName("Dra. Camila D'Ávila-Silva"), true);
  assert.equal(isValidPersonName("dsadasdas1321321A   312312 @"), false);
  assert.equal(isValidPersonName("AAAAAAAAAAAAAAAAASSSSSSSSSSSSSs"), false);

  assert.equal(isValidFullName("Maria Clara da Silva"), true);
  assert.equal(isValidFullName("Camilla Ferreira"), true);
  assert.equal(isValidFullName("Aass"), false);
  assert.equal(isValidFullName("Maria"), false);

  assert.equal(hasNoEmoji("Retorno clínico"), true);
  assert.equal(hasNoEmoji("Retorno clínico 😊"), false);

  assert.equal(isValidDateBR("29/02/2028"), true);
  assert.equal(isValidDateBR("29/02/2026"), false);
  assert.equal(isValidTimeHHMM("23:59"), true);
  assert.equal(isValidTimeHHMM("24:00"), false);

  assert.equal(isValidBookingSlugFormat("dra-camila-silva"), true);
  assert.equal(isValidBookingSlugFormat("ab"), false);

  for (const okReg of ["CRP 06/123456", "CRM-SP 123456", "CRN-3 45678", "CREFITO-3 12345-F"]) {
    assert.equal(isValidProfessionalRegistry(okReg), true);
  }
  assert.equal(isValidProfessionalRegistry("invalid"), false);
  assert.equal(isValidSpecialtyTitle("Psicóloga Clínica"), true);
  assert.equal(isValidSpecialtyTitle("Psicóloga 123 @"), false);
  assert.equal(isStrongPassword("Segura123"), true);
  assert.equal(isStrongPassword("fraca"), false);
  assert.equal(REGEX.UUID.test("550e8400-e29b-41d4-a716-446655440000"), true);

  for (const badName of ["dsadasdas1321321A   312312 @", "AAAAAAAAAAAAAAAAASSSSSSSSSSSSSs"]) {
    assert.equal(appointmentInputSchema.safeParse({ name: badName, dateFormatted: "05/12/26", hour: 10 }).success, false);
    assert.equal(flexibleAppointmentInputSchema.safeParse({ name: badName, dateFormatted: "05/12/26", hour: 10 }).success, false);
    assert.equal(patientInputSchema.safeParse({ name: badName }).success, false);
    assert.equal(
      publicBookingRequestSchema.safeParse({
        slug: "dra-camila",
        name: badName,
        phone: "(21) 98888-7777",
        dateFormatted: "05/12/26",
        hour: 10,
      }).success,
      false,
    );
    assert.equal(
      signUpSchema.safeParse({
        name: badName,
        cpf: "529.982.247-25",
        phone: "(21) 98888-7777",
        email: "dra@clinica.com.br",
        password: "Password123",
        confirmPassword: "Password123",
      }).success,
      false,
    );
  }

  assert.equal(
    bookingAndFiscalProfileSchema.safeParse({
      bookingEnabled: false,
      professionalTitle: "Psicóloga 123 @",
    }).success,
    false,
  );
});
