/**
 * Project-wide Regular Expressions for Psiquia, grouped by domain.
 */

const regex = {
  /* - Autenticação - */

  /* Nome completo: recusa títulos, que a saudação do app adiciona sozinha. */
  name: /^(?!(?:dr|dra|doutora?|profa?|professora?|psi|psic|psic[oó]log[oa]|msc|mestr[ea]|phd|esp|sr|sra|srta)(?:[.\s]|$))(?!(?:me|ma)\.)(?!.*\s(?:msc|phd)(?:[.\s]|$))(?!.*(\p{L})\1{2,})[\p{L}\p{M}]+(?:\.)?(?:['-][\p{L}\p{M}]+)*(?:\s+[\p{L}\p{M}]+(?:\.)?(?:['-][\p{L}\p{M}]+)*)+$/iu,
  singleOrFullName: /^(?!.*(\p{L})\1{2,})[\p{L}\p{M}]+(?:(?:['-]|(?:\.\s?)|\s)[\p{L}\p{M}]+)*\.?$/iu,
  email:
    /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,50}$/,
  passwordMinLength: /^.{6,72}$/,
  passwordStrong: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/,

  /* - Paciente & Contato - */

  phoneNumber: /^\(\d{2}\)\s(?:\d{4}-\d{4}|\d{5}-\d{4})$/,
  phoneMobile: /^\([1-9]{2}\)\s9\d{4}-\d{4}$/,
  phoneLandline: /^\([1-9]{2}\)\s[2-8]\d{3}-\d{4}$/,
  phoneDigitsBR: /^(?:55)?[1-9]{2}(?:9\d{8}|[2-8]\d{7})$/,
  cpf: /^\d{3}\.\d{3}\.\d{3}-\d{2}$/,
  cpfDigits: /^\d{11}$/,
  cpfRepeated: /^(\d)\1{10}$/,

  /* - Agenda & Atendimento - */

  dateUTC3Display: /^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/(\d{2})$/,
  dateIso: /^(\d{4})-(\d{2})-(\d{2})$/,
  dateBR: /^(?:0[1-9]|[12]\d|3[01])\/(?:0[1-9]|1[0-2])\/\d{4}$/,
  time: /^([01]\d|2[0-3]):([0-5]\d)$/,
  sessionPrice: /^(?:R\$\s?)?(?:\d{1,3}(?:\.\d{3})*|\d+)(?:,\d{1,2})?$/,
  noEmoji: /^(?!.*[\p{Emoji_Presentation}\p{Extended_Pictographic}]).*$/su,
  emojiChars: /[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D]/gu,

  /* - Fiscal & Agendamento Público - */

  bookingSlug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  professionalTitle: /^(?!.*(\p{L})\1{2,})[\p{L}\p{M}]+(?:(?:[-/&,.]\s?|\s)[\p{L}\p{M}]+)*\.?$/iu,
  professionalRegistry: /^[A-Za-zÀ-ÿ]{2,10}(?:[-/\s][A-Za-z0-9]{1,3})?[\s-]?(?:\d{1,3}[/-]\d{3,8}|\d{4,8})(?:-[A-Za-z]{1,2})?$/,

  /* - Utilitários - */

  onlyDigits: /\D/g,
  repeatedLetters: /(\p{L})\1{2,}/iu,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  integer: /^\d+$/,
} as const;

export { regex };
