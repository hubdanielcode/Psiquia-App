import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { formatCPF } from "@/modules/clinical/domain/clinic-utils";
import {
  CLINICAL_DOCUMENT_TYPE_META,
  type ClinicalDocumentPayload,
  type ClinicalDocumentType,
} from "@/modules/clinical/domain/clinical-documents";
import { buildQrCodePdfOps } from "@/lib/qr-code";

export interface ClinicalDocumentPdfInput {
  documentCode: string;
  documentType: ClinicalDocumentType;
  title: string;
  professionalName: string;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  cityState: string | null;
  patientName: string;
  patientCpf: string | null;
  sessionDate: Date;
  issuedAt: Date;
  payload: ClinicalDocumentPayload;
  /** Optional public verification URL (`/validar/DOC-...`) embedded as a scannable vector QR Code. */
  verificationUrl?: string | null;
  /** Optional short SHA-256 fingerprint (e.g. `A1B2-C3D4-E5F6-7890`) printed in the authenticity seal. */
  authenticityFingerprint?: string | null;
}

/**
 * Encodes a UTF-8 string into PDF WinAnsi (Latin-1) literal string bytes, escaping (), \, and high bytes.
 */
function encodePdfText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x5c) {
      out += "\\\\";
    } else if (code === 0x28) {
      out += "\\(";
    } else if (code === 0x29) {
      out += "\\)";
    } else if (code >= 0x20 && code <= 0x7e) {
      out += text[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += `\\${code.toString(8).padStart(3, "0")}`;
    } else if (code === 0x2013 || code === 0x2014) {
      out += "-";
    } else if (code === 0x201c || code === 0x201d) {
      out += '"';
    } else if (code === 0x2018 || code === 0x2019) {
      out += "'";
    } else {
      out += " ";
    }
  }
  return out;
}

function wrapParagraphs(text: string, maxChars: number): string[] {
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const output: string[] = [];

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
    const raw = paragraphs[pIdx].trim();
    if (!raw) {
      if (output.length > 0 && output[output.length - 1] !== "") {
        output.push("");
      }
      continue;
    }

    const words = raw.split(/\s+/).filter(Boolean);
    let current = "";
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current = `${current} ${word}`;
      } else {
        output.push(current);
        current = word;
      }
    }
    if (current) output.push(current);

    if (pIdx < paragraphs.length - 1) {
      output.push("");
    }
  }

  return output;
}

/**
 * Generates a standards-compliant A4 PDF 1.4 Psychological Document (single or multi-page)
 * aligned with Brazil's Resolução CFP nº 06/2019:
 * - Declaração de Comparecimento (Art. 9º)
 * - Atestado Psicológico (Art. 10)
 * - Encaminhamento Psicológico (Art. 11)
 * - Laudo Psicológico (Art. 13)
 */
export function generateClinicalDocumentPdfBytes(data: ClinicalDocumentPdfInput): Buffer {
  const meta = CLINICAL_DOCUMENT_TYPE_META[data.documentType];
  const sessionDateLabel = formatDateDDMMYY(data.sessionDate);
  const issuedDateLabel = formatDateDDMMYY(data.issuedAt);
  const patientCpfLabel = data.patientCpf ? formatCPF(data.patientCpf) : "Não informado";
  const profCpfLabel = data.professionalCpf ? formatCPF(data.professionalCpf) : "Não informado";
  const profRegistryLabel = data.professionalRegistry || "Não informado";

  const pages: string[][] = [[]];
  let currentOps = pages[0];
  let y = 726;

  const pushFooter = (ops: string[], pageNum: number, totalPages: number) => {
    ops.push("0.45 0.45 0.45 rg");
    const pageSuffix = totalPages > 1 ? `   |   Página ${pageNum} de ${totalPages}` : "";
    ops.push(
      `BT /F1 8 Tf 48 44 Td (${encodePdfText(`Documento psicológico emitido conforme Resolução CFP nº 06/2019 via Psiquia — Ref.: ${data.documentCode}${pageSuffix}`)}) Tj ET`,
    );
  };

  const startContinuationPage = () => {
    currentOps = [];
    pages.push(currentOps);
    // Compact continuation header
    currentOps.push("0.000 0.369 1.000 rg");
    currentOps.push("48 780 499 24 re f");
    currentOps.push("1 1 1 rg");
    currentOps.push(`BT /F2 10 Tf 60 788 Td (${encodePdfText(`${meta.pdfHeading} — CONTINUAÇÃO`)}) Tj ET`);
    currentOps.push(`BT /F1 8.5 Tf 440 788 Td (${encodePdfText(data.documentCode)}) Tj ET`);
    currentOps.push("0.157 0.157 0.157 rg");
    y = 754;
  };

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < 78) {
      startContinuationPage();
    }
  };

  const writeSectionHeading = (heading: string) => {
    ensureSpace(34);
    currentOps.push("0.000 0.369 1.000 rg");
    currentOps.push(`BT /F2 9.5 Tf 48 ${y} Td (${encodePdfText(heading)}) Tj ET`);
    y -= 16;
    currentOps.push("0.157 0.157 0.157 rg");
  };

  const writeWrappedBody = (text: string, fontSize = 10.5, maxChars = 80, lineHeight = 16) => {
    const lines = wrapParagraphs(text, maxChars);
    for (const line of lines) {
      if (line === "") {
        y -= 8;
        continue;
      }
      ensureSpace(lineHeight + 4);
      currentOps.push("0.157 0.157 0.157 rg");
      currentOps.push(`BT /F1 ${fontSize} Tf 48 ${y} Td (${encodePdfText(line)}) Tj ET`);
      y -= lineHeight;
    }
    y -= 10;
  };

  // --- Page 1 Header ---
  currentOps.push("0.000 0.369 1.000 rg");
  currentOps.push("48 756 499 44 re f");
  currentOps.push("1 1 1 rg");
  currentOps.push(`BT /F2 14 Tf 62 774 Td (${encodePdfText(meta.pdfHeading)}) Tj ET`);
  currentOps.push(`BT /F1 9 Tf 440 775 Td (${encodePdfText(data.documentCode)}) Tj ET`);

  currentOps.push("0.157 0.157 0.157 rg");
  currentOps.push(`BT /F2 13 Tf 48 726 Td (${encodePdfText(data.professionalName)}) Tj ET`);
  y = 710;
  if (data.professionalTitle) {
    currentOps.push(`BT /F1 10 Tf 48 ${y} Td (${encodePdfText(data.professionalTitle)}) Tj ET`);
    y -= 15;
  }
  currentOps.push(
    `BT /F1 9.5 Tf 48 ${y} Td (${encodePdfText(`Registro Profissional: ${profRegistryLabel}   |   CPF: ${profCpfLabel}`)}) Tj ET`,
  );
  y -= 14;
  currentOps.push("0.45 0.45 0.45 rg");
  currentOps.push(`BT /F1 8.5 Tf 48 ${y} Td (${encodePdfText(meta.cfpReference)}) Tj ET`);
  y -= 12;

  // Divider line
  currentOps.push("0.85 0.85 0.85 RG 1 w 48 " + y + " m 547 " + y + " l S");
  y -= 20;

  // Identification highlight box
  const boxHeight = data.payload.recipientSpecialty || data.payload.companionName ? 68 : 52;
  const boxBottom = y - boxHeight + 12;
  currentOps.push(`0.96 0.94 0.98 rg 48 ${boxBottom} 499 ${boxHeight} re f`);
  currentOps.push("0.000 0.369 1.000 rg");
  currentOps.push(`BT /F2 9 Tf 60 ${y} Td (${encodePdfText("IDENTIFICAÇÃO")}) Tj ET`);
  currentOps.push("0.157 0.157 0.157 rg");
  currentOps.push(`BT /F1 10 Tf 60 ${y - 16} Td (${encodePdfText(`Interessado(a) / Paciente: ${data.patientName}`)}) Tj ET`);
  currentOps.push(
    `BT /F1 9.5 Tf 60 ${y - 31} Td (${encodePdfText(`CPF: ${patientCpfLabel}   |   Data de referência: ${sessionDateLabel}`)}) Tj ET`,
  );

  if (data.payload.recipientSpecialty) {
    currentOps.push(
      `BT /F1 9.5 Tf 60 ${y - 46} Td (${encodePdfText(`Destinatário / Especialidade: ${data.payload.recipientSpecialty}`)}) Tj ET`,
    );
  } else if (data.payload.companionName) {
    currentOps.push(
      `BT /F1 9.5 Tf 60 ${y - 46} Td (${encodePdfText(`Acompanhante: ${data.payload.companionName}`)}) Tj ET`,
    );
  }

  y = boxBottom - 24;

  if (data.documentType === "REPORT") {
    // Structured Laudo Psicológico (CFP nº 06/2019 — Art. 13)
    if (data.payload.purpose) {
      writeSectionHeading("1. DESCRIÇÃO DA DEMANDA");
      writeWrappedBody(data.payload.purpose, 10.5, 80, 16);
    }
    if (data.payload.evaluationProcedure) {
      writeSectionHeading("2. PROCEDIMENTO");
      writeWrappedBody(data.payload.evaluationProcedure, 10.5, 80, 16);
    }
    writeSectionHeading("3. ANÁLISE");
    writeWrappedBody(data.payload.body, 10.5, 80, 16);
    if (data.payload.conclusion) {
      writeSectionHeading("4. CONCLUSÃO");
      writeWrappedBody(data.payload.conclusion, 10.5, 80, 16);
    }
  } else {
    // Declaração, Atestado ou Encaminhamento
    if (data.payload.purpose) {
      writeSectionHeading("FINALIDADE");
      writeWrappedBody(data.payload.purpose, 10, 82, 15);
    }

    if (data.documentType === "DECLARATION" && data.payload.startTime && data.payload.endTime) {
      const modalityPart = data.payload.modality ? ` (${data.payload.modality})` : "";
      ensureSpace(24);
      currentOps.push("0.157 0.157 0.157 rg");
      currentOps.push(
        `BT /F2 10 Tf 48 ${y} Td (${encodePdfText(`Período do atendimento: ${data.payload.startTime} às ${data.payload.endTime}${modalityPart}`)}) Tj ET`,
      );
      y -= 22;
    }

    writeWrappedBody(data.payload.body, 11, 78, 17);

    if (data.documentType === "CERTIFICATE" && (data.payload.daysOff || data.payload.cidCode)) {
      const extras: string[] = [];
      if (data.payload.daysOff) {
        extras.push(`Prazo sugerido de afastamento: ${data.payload.daysOff} ${data.payload.daysOff === 1 ? "dia" : "dias"}`);
      }
      if (data.payload.cidCode) {
        extras.push(`CID (com autorização expressa do paciente): ${data.payload.cidCode}`);
      }
      for (const extra of extras) {
        ensureSpace(20);
        currentOps.push("0.157 0.157 0.157 rg");
        currentOps.push(`BT /F2 10 Tf 48 ${y} Td (${encodePdfText(extra)}) Tj ET`);
        y -= 16;
      }
      y -= 8;
    }
  }

  // Signature & Authenticity Seal block (moves to a new page cleanly if not enough room)
  const hasVerificationSeal = Boolean(data.verificationUrl);
  ensureSpace(hasVerificationSeal ? 170 : 95);
  const sigBaseY = hasVerificationSeal ? Math.min(y - 16, 225) : Math.min(y - 20, 170);
  const locationLine = data.cityState
    ? `${data.cityState}, ${issuedDateLabel}`
    : `Emitido em ${issuedDateLabel}`;
  currentOps.push("0.157 0.157 0.157 rg");
  currentOps.push(`BT /F1 10 Tf 48 ${sigBaseY + 26} Td (${encodePdfText(locationLine)}) Tj ET`);

  const lineY = sigBaseY - 12;
  currentOps.push("0.157 0.157 0.157 RG 0.8 w 160 " + lineY + " m 435 " + lineY + " l S");
  currentOps.push(`BT /F2 10 Tf 175 ${lineY - 16} Td (${encodePdfText(data.professionalName)}) Tj ET`);
  currentOps.push(
    `BT /F1 9 Tf 175 ${lineY - 30} Td (${encodePdfText(`CRP / Registro: ${profRegistryLabel}  |  CPF: ${profCpfLabel}`)}) Tj ET`,
  );

  // Scannable Authenticity Verification Box (QR Code + SHA-256 fingerprint)
  if (data.verificationUrl) {
    const boxY = Math.max(66, lineY - 118);
    const boxH = 74;
    const boxX = 48;
    const boxW = 499;
    currentOps.push("0.96 0.975 0.995 rg");
    currentOps.push(`${boxX} ${boxY} ${boxW} ${boxH} re f`);
    currentOps.push("0.84 0.88 0.94 RG 0.8 w");
    currentOps.push(`${boxX} ${boxY} ${boxW} ${boxH} re S`);

    const qrSize = 62;
    const qrX = boxX + 6;
    const qrY = boxY + 6;
    try {
      currentOps.push(...buildQrCodePdfOps(data.verificationUrl, qrX, qrY, qrSize));
    } catch {
      // Fallback safely if URL exceeds QR v8 capacity
    }

    const textX = qrX + qrSize + 12;
    const displayUrl = data.verificationUrl.replace(/^https?:\/\//i, "");
    currentOps.push("0.000 0.369 1.000 rg");
    currentOps.push(`BT /F2 9 Tf ${textX} ${boxY + 55} Td (${encodePdfText("SELO DE AUTENTICIDADE DIGITAL — PSIQUIA")}) Tj ET`);
    currentOps.push("0.157 0.157 0.157 rg");
    currentOps.push(
      `BT /F1 8.5 Tf ${textX} ${boxY + 41} Td (${encodePdfText(`Código: ${data.documentCode}${data.authenticityFingerprint ? `   |   Hash SHA-256: ${data.authenticityFingerprint}` : ""}`)}) Tj ET`,
    );
    currentOps.push("0.32 0.38 0.48 rg");
    currentOps.push(
      `BT /F1 8 Tf ${textX} ${boxY + 27} Td (${encodePdfText("Aponte a câmera para o QR Code ou acesse o link abaixo para confirmar a autenticidade")}) Tj ET`,
    );
    currentOps.push(
      `BT /F2 8 Tf ${textX} ${boxY + 14} Td (${encodePdfText(displayUrl.slice(0, 78))}) Tj ET`,
    );
  }

  // Append footers to all pages
  for (let idx = 0; idx < pages.length; idx += 1) {
    pushFooter(pages[idx], idx + 1, pages.length);
  }

  // Build multi-page PDF 1.4 object table
  // Object 1: Catalog, Object 2: Pages, Object 3: Font F1, Object 4: Font F2
  // For each page i (0..N-1): Page object = 5 + i*2, Content stream = 6 + i*2
  const pageObjectIds = pages.map((_, idx) => `${5 + idx * 2} 0 R`).join(" ");
  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds}] /Count ${pages.length} >>\nendobj\n`,
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
  ];

  for (let idx = 0; idx < pages.length; idx += 1) {
    const pageObjNum = 5 + idx * 2;
    const contentObjNum = 6 + idx * 2;
    const streamContent = pages[idx].join("\n") + "\n";
    const streamBytes = Buffer.from(streamContent, "latin1");

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}endstream\nendobj\n`,
    );
  }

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
