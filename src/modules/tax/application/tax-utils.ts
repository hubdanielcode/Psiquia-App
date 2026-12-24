import { formatDateDDMMYY, formatHourUTC3, getUTC3Parts } from "@/shared/datetime/date-utils";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatCPF } from "@/modules/clinical/domain/clinic-utils";

export interface ReceiptData {
  receiptNumber: string;
  professionalName: string;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  patientName: string;
  patientCpf: string | null;
  sessionDate: Date;
  durationMinutes: number;
  priceCents: number;
  issuedAt: Date;
}

export interface ReceitaSaudeEntry {
  appointmentId: string;
  receiptNumber: string;
  sessionDate: Date;
  paymentDate: Date;
  patientName: string;
  patientCpf: string | null;
  priceCents: number;
}

export interface ProfessionalFiscalProfile {
  name: string;
  registry: string | null;
  cpf: string | null;
}

const UNITS = ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove"];
const TEENS = ["dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const TENS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const HUNDREDS = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];

function under1000ToPTBR(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cem";

  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];

  if (h > 0) parts.push(HUNDREDS[h]);

  if (rem >= 10 && rem <= 19) {
    parts.push(TEENS[rem - 10]);
  } else {
    const t = Math.floor(rem / 10);
    const u = rem % 10;
    if (t > 0) parts.push(TENS[t]);
    if (u > 0) parts.push(UNITS[u]);
  }

  return parts.join(" e ");
}

/**
 * Converts integer BRL centavos into Portuguese words for official Brazilian receipts.
 *
 * @param cents - Monetary value in integer BRL centavos (negatives are clamped to `0`).
 * @returns PT-BR written-out currency string (e.g. `"duzentos reais"`).
 */
export function brlCentsToWordsPTBR(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  if (safe === 0) return "zero reais";

  const reais = Math.floor(safe / 100);
  const remCents = safe % 100;
  const segments: string[] = [];

  if (reais > 0) {
    const thousands = Math.floor(reais / 1000);
    const rest = reais % 1000;
    const reaisWords: string[] = [];

    if (thousands > 0) {
      reaisWords.push(thousands === 1 ? "mil" : `${under1000ToPTBR(thousands)} mil`);
    }
    if (rest > 0) {
      reaisWords.push(under1000ToPTBR(rest));
    }

    const joinedReais =
      thousands > 0 && rest > 0
        ? rest < 100 || rest % 100 === 0
          ? `${reaisWords[0]} e ${reaisWords[1]}`
          : `${reaisWords[0]} ${reaisWords[1]}`
        : reaisWords[0];

    segments.push(`${joinedReais} ${reais === 1 ? "real" : "reais"}`);
  }

  if (remCents > 0) {
    const centsWord = under1000ToPTBR(remCents);
    segments.push(`${centsWord} ${remCents === 1 ? "centavo" : "centavos"}`);
  }

  return segments.join(" e ");
}

function formatDateDDMMYYYYUTC3(date: Date): string {
  const p = getUTC3Parts(date);
  return `${String(p.day).padStart(2, "0")}/${String(p.monthIndex + 1).padStart(2, "0")}/${p.year}`;
}

function escapeCsvCell(value: string): string {
  // Formula-injection guard: also covers CR/TAB and a leading comma, which some
  // spreadsheet importers treat as a new field rather than literal text.
  const safe = /^[=+\-@\t\r,]/.test(value) ? `'${value}` : value;
  const needsQuotes = /[;"\r\n]/.test(safe);
  const escaped = safe.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

/**
 * Builds a UTF-8 BOM semicolon-delimited CSV tailored to Brazil's Receita Saúde / Carnê-Leão workflow.
 *
 * @param entries - Paid session receipt entries to export.
 * @param professional - Issuing professional's fiscal profile (name, CPF, registry).
 * @returns UTF-8 BOM semicolon-delimited CSV string with CRLF line endings.
 */
export function buildReceitaSaudeCsv(entries: ReceitaSaudeEntry[], professional: ProfessionalFiscalProfile): string {
  const header = [
    "Numero Recibo",
    "Data Pagamento",
    "Data Atendimento",
    "Paciente",
    "CPF Paciente",
    "Valor (BRL)",
    "Profissional",
    "CPF Profissional",
    "Registro Profissional",
  ];

  const rows = entries.map((e) => [
    e.receiptNumber,
    formatDateDDMMYYYYUTC3(e.paymentDate),
    formatDateDDMMYYYYUTC3(e.sessionDate),
    e.patientName,
    e.patientCpf ? formatCPF(e.patientCpf) : "",
    (e.priceCents / 100).toFixed(2).replace(".", ","),
    professional.name,
    professional.cpf ? formatCPF(professional.cpf) : "",
    professional.registry ?? "",
  ]);

  const lines = [header, ...rows].map((row) => row.map(escapeCsvCell).join(";"));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/**
 * Normalizes a Unicode string into WinAnsi-representable text.
 *
 * The PDF is emitted with the WinAnsiEncoding, which only covers code points up to 0xFF.
 * Anything above that used to be silently replaced by a space, so "José 🧠" printed as
 * "José " and "Ana - CRP" kept the dash but "—" vanished. Here every character outside
 * the encodable range is first reduced to its closest Latin form via NFKD and the
 * combining marks are dropped, so "ã" -> "a", "—" -> "-", "R$ 1.200,00" stays intact.
 *
 * @param text - Raw user-facing string.
 * @returns Text whose characters are all encodable in WinAnsi (0x20-0x7E or 0xA0-0xFF).
 */
function toWinAnsiText(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0x20;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += char;
      continue;
    }
    // Common typographic characters that NFKD leaves alone but WinAnsi does not cover.
    const typographic: Record<string, string> = {
      "\u2018": "'",
      "\u2019": "'",
      "\u201C": '"',
      "\u201D": '"',
      "\u2013": "-",
      "\u2014": "-",
      "\u2026": "...",
      "\u2022": "-",
      "\u00A0": " ",
      "\u20AC": "EUR",
    };
    if (typographic[char]) {
      out += typographic[char];
      continue;
    }
    const folded = char
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7E]/g, "");
    out += folded.length > 0 ? folded : " ";
  }
  return out;
}

/**
 * Encodes a UTF-8 string into PDF WinAnsi (Latin-1) literal string bytes, escaping (), \, and high bytes.
 */
function encodePdfText(text: string): string {
  const normalized = toWinAnsiText(text);
  let out = "";
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code === 0x5c) {
      out += "\\\\";
    } else if (code === 0x28) {
      out += "\\(";
    } else if (code === 0x29) {
      out += "\\)";
    } else if (code >= 0x20 && code <= 0x7e) {
      out += normalized[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += `\\${code.toString(8).padStart(3, "0")}`;
    } else {
      out += " ";
    }
  }
  return out;
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a clean, standards-compliant PDF 1.4 Receipt (*Recibo de Prestação de Serviços*)
 * with zero external runtime dependencies.
 *
 * @param data - Receipt metadata, patient/professional details, session date, and amount in centavos.
 * @returns Binary PDF 1.4 document buffer.
 */
export function generateReceiptPdfBytes(data: ReceiptData): Buffer {
  const amountFormatted = formatBRL(data.priceCents);
  const amountWords = brlCentsToWordsPTBR(data.priceCents);
  const sessionDateLabel = `${formatDateDDMMYY(data.sessionDate)} às ${formatHourUTC3(data.sessionDate)}`;
  const issuedDateLabel = formatDateDDMMYY(data.issuedAt);
  const patientCpfLabel = data.patientCpf ? formatCPF(data.patientCpf) : "Não informado";
  const profCpfLabel = data.professionalCpf ? formatCPF(data.professionalCpf) : "Não informado";
  const profRegistryLabel = data.professionalRegistry || "Não informado";

  const bodyText = `Recebi de ${data.patientName} (CPF: ${patientCpfLabel}) a importância de ${amountFormatted} (${amountWords}), referente à prestação de serviços profissionais / atendimento clínico realizado em ${sessionDateLabel}, com duração de ${data.durationMinutes} minutos.`;
  const wrappedBody = wrapLines(bodyText, 78);

  const ops: string[] = [];

  // Header brand bar (#005EFF -> 0.000 0.369 1.000)
  ops.push("0.000 0.369 1.000 rg");
  ops.push("48 756 499 44 re f");

  // Header title in white
  ops.push("1 1 1 rg");
  ops.push("BT /F2 16 Tf 64 774 Td (RECIBO DE PRESTACAO DE SERVICOS) Tj ET");
  ops.push(`BT /F1 10 Tf 420 775 Td (No ${encodePdfText(data.receiptNumber)}) Tj ET`);

  // Dark text (#282828 -> 0.157)
  ops.push("0.157 0.157 0.157 rg");

  // Professional block
  ops.push(`BT /F2 13 Tf 48 724 Td (${encodePdfText(data.professionalName)}) Tj ET`);
  if (data.professionalTitle) {
    ops.push(`BT /F1 10 Tf 48 708 Td (${encodePdfText(data.professionalTitle)}) Tj ET`);
  }
  ops.push(`BT /F1 10 Tf 48 692 Td (${encodePdfText(`Registro Profissional: ${profRegistryLabel}   |   CPF: ${profCpfLabel}`)}) Tj ET`);

  // Divider line
  ops.push("0.85 0.85 0.85 RG 1 w 48 678 m 547 678 l S");

  // Value highlight box
  ops.push("0.96 0.93 0.98 rg 48 622 499 42 re f");
  ops.push("0.000 0.369 1.000 rg");
  ops.push("BT /F1 10 Tf 64 648 Td (VALOR RECEBIDO) Tj ET");
  ops.push(`BT /F2 16 Tf 64 630 Td (${encodePdfText(amountFormatted)}) Tj ET`);

  // Receipt declaration body
  ops.push("0.157 0.157 0.157 rg");
  let y = 590;
  for (const line of wrappedBody) {
    ops.push(`BT /F1 11 Tf 48 ${y} Td (${encodePdfText(line)}) Tj ET`);
    y -= 18;
  }

  // Details block
  y -= 16;
  ops.push("0.85 0.85 0.85 RG 1 w 48 " + y + " m 547 " + y + " l S");
  y -= 24;
  ops.push(`BT /F2 10 Tf 48 ${y} Td (DADOS DO ATENDIMENTO) Tj ET`);
  y -= 18;
  ops.push(`BT /F1 10 Tf 48 ${y} Td (${encodePdfText(`Paciente: ${data.patientName}`)}) Tj ET`);
  y -= 16;
  ops.push(`BT /F1 10 Tf 48 ${y} Td (${encodePdfText(`CPF do Paciente: ${patientCpfLabel}`)}) Tj ET`);
  y -= 16;
  ops.push(`BT /F1 10 Tf 48 ${y} Td (${encodePdfText(`Data e Horário: ${sessionDateLabel}`)}) Tj ET`);
  y -= 16;
  ops.push(`BT /F1 10 Tf 48 ${y} Td (${encodePdfText(`Emitido em: ${issuedDateLabel}`)}) Tj ET`);

  // Signature line
  y -= 64;
  ops.push("0.157 0.157 0.157 RG 0.8 w 180 " + y + " m 415 " + y + " l S");
  y -= 16;
  ops.push(`BT /F2 10 Tf 195 ${y} Td (${encodePdfText(data.professionalName)}) Tj ET`);
  y -= 14;
  ops.push(`BT /F1 9 Tf 195 ${y} Td (${encodePdfText(`Registro: ${profRegistryLabel} | CPF: ${profCpfLabel}`)}) Tj ET`);

  // Footer
  ops.push("0.45 0.45 0.45 rg");
  ops.push(
    `BT /F1 8 Tf 48 48 Td (${encodePdfText("Documento emitido via Psiquia Pro — Conferir dados antes do lançamento no Receita Saúde / Carnê-Leão.")}) Tj ET`,
  );

  const streamContent = ops.join("\n") + "\n";
  const streamBytes = Buffer.from(streamContent, "latin1");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
  ];

  const header = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const chunks: Buffer[] = [Buffer.from(header, "latin1")];
  const offsets: number[] = [0];
  let currentOffset = chunks[0].length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, "latin1");
    chunks.push(buf);
    currentOffset += buf.length;
  }

  const xrefStart = currentOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, "0000000000 65535 f \n"];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xrefLines.join("") + trailer, "latin1"));

  return Buffer.concat(chunks);
}
