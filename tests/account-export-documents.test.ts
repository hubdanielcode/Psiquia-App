import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAccountExportCsv,
  buildAccountExportJson,
  type FullAccountExportPayload,
} from "@/modules/patients/application/account-export";

test("account export includes clinicalDocuments in JSON and CSV", () => {
  const payload: FullAccountExportPayload = {
    schemaVersion: "1.0",
    exportedAt: "2026-12-25T20:00:00.000Z",
    timezone: "America/Sao_Paulo (UTC-3)",
    account: {
      name: "Dra. Ana Silva",
      email: "ana@psiquia.test",
      clinicName: "Clínica Ana",
      professionalTitle: "Psicóloga",
      professionalRegistry: "CRP 06/123456",
      professionalCpf: "12345678909",
      bookingSlug: "dra-ana",
      pixKey: "ana@psiquia.test",
      whatsappNeutralCopy: false,
    },
    totals: {
      patients: 0,
      appointments: 0,
      clinicalNotes: 0,
      clinicalDocuments: 1,
      blockedSlots: 0,
    },
    patients: [],
    appointments: [],
    clinicalNotes: [],
    clinicalDocuments: [
      {
        id: "doc-1",
        patientId: "pat-1",
        patientName: "João Santos",
        appointmentId: "appt-1",
        documentType: "ATESTADO",
        documentCode: "PSI-AT-001",
        status: "ISSUED",
        title: "Atestado Psicológico",
        sessionDate: "2026-12-20T15:00:00.000Z",
        sessionDateUTC3: "20/12/26",
        issuedAt: "2026-12-20T16:00:00.000Z",
        revokedAt: null,
        payload: "{\"summary\":\"Compareceu à sessão\"}",
      },
    ],
    blockedSlots: [],
  };

  const json = buildAccountExportJson(payload);
  const parsed = JSON.parse(json) as {
    totals: { clinicalDocuments?: number };
    clinicalDocuments?: Array<{ documentCode: string }>;
  };
  assert.equal(parsed.totals.clinicalDocuments, 1);
  assert.equal(parsed.clinicalDocuments?.[0]?.documentCode, "PSI-AT-001");

  const csv = buildAccountExportCsv(payload);
  assert.ok(csv.includes("DOCUMENTO_CLINICO"), "CSV must contain DOCUMENTO_CLINICO row");
  assert.ok(csv.includes("PSI-AT-001"), "CSV must include document code");
  assert.ok(csv.includes("Atestado Psicológico"), "CSV must include document title");
});
