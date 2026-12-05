import { TRACK_REQUIREMENTS, requiredDocumentsFor, type ReviewTrack } from "./reviewTrack";

/**
 * Tahap kerja satu pengajuan dan daftar kelengkapan tunggal. Dipakai halaman
 * detail (penanda tahap + bilah kelengkapan) dan daftar pengajuan.
 */

export type WorkflowStage = "lengkapi" | "nilai" | "tinjau" | "selesai";

export const STAGES: Array<{ key: WorkflowStage; label: string }> = [
  { key: "lengkapi", label: "Lengkapi" },
  { key: "nilai", label: "Nilai" },
  { key: "tinjau", label: "Tinjau" },
  { key: "selesai", label: "Putuskan" },
];

export type CompletenessItem = {
  key: string;
  label: string;
  done: boolean;
  hint?: string;
  /** Tab halaman detail tempat kekurangan ini dilengkapi. */
  tab: "ringkasan" | "data" | "penilaian" | "bprs";
  /** Wajib sebelum penilaian SSCI (bukan hanya sebelum keputusan). */
  beforeAssessment: boolean;
};

export type CompletenessInput = {
  status: string;
  track: ReviewTrack;
  hasAssessment: boolean;
  documents: Array<{ documentType: string; status: string }>;
  surveyPhotoCount: number;
  openCustomerRequests: number;
  blockingDataIssues: number;
  bprsMissingCriteria: string[];
  /**
   * Segmen badan hukum: kelengkapan format BPRS diganti laporan keuangan
   * (neraca dan laba rugi dua periode) yang wajib ada sebelum penilaian.
   */
  badanUsaha?: boolean;
  financialStatementsMissing?: string[];
  /** Segmen produk; karyawan dan guru tidak diwajibkan NIB. */
  segment?: string | null;
};

export type Completeness = {
  percent: number;
  items: CompletenessItem[];
  missing: CompletenessItem[];
  readyToAssess: boolean;
  stage: WorkflowStage;
};

/**
 * Status unggahan terbaru per jenis dokumen. Daftar dokumen diurutkan dari yang terbaru
 * (seperti db.getDocumentFiles), jadi kemunculan pertama yang dipakai: unggahan ulang setelah
 * ditolak menggantikan status "ditolak" yang lama.
 */
export function latestStatusByType(documents: Array<{ documentType: string; status: string }>): Map<string, string> {
  const map = new Map<string, string>();
  for (const d of documents) {
    const type = d.documentType.toUpperCase();
    if (!map.has(type)) map.set(type, d.status);
  }
  return map;
}

/**
 * Butir daftar persyaratan badan hukum yang sama dengan dokumen dasar (NIB, NPWP badan).
 * Tidak ditampilkan dua kali; unggahannya memakai jenis dasar.
 */
const BASE_DOCUMENT_ALIASES = new Set(["NIB (Nomor Induk Berusaha)", "NPWP Badan Usaha"]);

/** Daftar jenis dokumen yang diunggah untuk satu pengajuan: dokumen dasar lalu daftar persyaratan segmen. */
export function uploadDocumentTypes(segment: string | null | undefined, legalDocumentTypes: string[]): string[] {
  const base = requiredDocumentsFor("lengkap", segment);
  return Array.from(new Set([...base, ...legalDocumentTypes.filter(t => !BASE_DOCUMENT_ALIASES.has(t))]));
}

/** Nama dokumen untuk tampilan. Pada badan hukum, KTP berarti KTP penanggung jawab dan NPWP berarti NPWP badan. */
export function documentLabel(type: string, badanUsaha = false): string {
  if (!badanUsaha) return type;
  const upper = type.toUpperCase();
  if (upper === "KTP") return "KTP penanggung jawab";
  if (upper === "NPWP") return "NPWP badan";
  return type;
}

export function computeCompleteness(input: CompletenessInput): Completeness {
  const required = { ...TRACK_REQUIREMENTS[input.track], verifiedDocuments: requiredDocumentsFor(input.track, input.segment) };
  const byType = latestStatusByType(input.documents);
  const notUploaded = required.verifiedDocuments.filter(t => !byType.has(t) || byType.get(t) === "rejected");
  const notVerified = required.verifiedDocuments.filter(t => byType.get(t) !== "verified");
  const names = (types: string[]) => types.map(t => documentLabel(t, input.badanUsaha)).join(", ");

  const items: CompletenessItem[] = [
    {
      key: "dokumen_unggah",
      label: `Dokumen wajib diunggah (${names(required.verifiedDocuments)})`,
      done: notUploaded.length === 0,
      hint: notUploaded.length ? `Belum ada: ${names(notUploaded)}` : undefined,
      tab: "data",
      beforeAssessment: true,
    },
    {
      key: "data_konsisten",
      label: "Data pengajuan tanpa temuan yang belum dikonfirmasi",
      done: input.hasAssessment || input.blockingDataIssues === 0,
      hint: !input.hasAssessment && input.blockingDataIssues > 0 ? `${input.blockingDataIssues} temuan perlu diperbaiki atau dikonfirmasi saat penilaian` : undefined,
      tab: "ringkasan",
      beforeAssessment: false,
    },
    input.badanUsaha
      ? {
          key: "laporan_keuangan",
          label: "Neraca & laba rugi badan usaha (Analisa Keuangan)",
          done: (input.financialStatementsMissing ?? []).length === 0,
          hint: input.financialStatementsMissing?.length ? `Belum lengkap: ${input.financialStatementsMissing.join(", ")}` : undefined,
          tab: "bprs",
          beforeAssessment: true,
        }
      : {
          key: "format_bprs",
          label: "Isian format Excel BPRS",
          done: input.bprsMissingCriteria.length === 0,
          hint: input.bprsMissingCriteria.length ? `${input.bprsMissingCriteria.length} kriteria belum diisi` : undefined,
          tab: "bprs",
          beforeAssessment: false,
        },
  ];
  if (required.minSurveyPhotos > 0) {
    items.push({
      key: "survei",
      label: `Minimal ${required.minSurveyPhotos} foto survei lapangan`,
      done: input.surveyPhotoCount >= required.minSurveyPhotos,
      tab: "data",
      beforeAssessment: false,
    });
  }
  items.push(
    {
      key: "penilaian",
      label: "Penilaian SSCI",
      done: input.hasAssessment,
      tab: "ringkasan",
      beforeAssessment: false,
    },
    {
      key: "verifikasi",
      label: "Dokumen wajib diverifikasi checker",
      done: notVerified.length === 0,
      hint: notVerified.length ? `Belum terverifikasi: ${names(notVerified)}` : undefined,
      tab: "data",
      beforeAssessment: false,
    },
    {
      key: "permintaan",
      label: "Permintaan nasabah sudah ditanggapi",
      done: input.openCustomerRequests === 0,
      hint: input.openCustomerRequests ? `${input.openCustomerRequests} permintaan terbuka` : undefined,
      tab: "ringkasan",
      beforeAssessment: false,
    },
  );

  const done = items.filter(i => i.done).length;
  const missing = items.filter(i => !i.done);
  const readyToAssess = items.filter(i => i.beforeAssessment).every(i => i.done);
  return {
    percent: Math.round((done / items.length) * 100),
    items,
    missing,
    readyToAssess,
    stage: stageFor(input.status, readyToAssess),
  };
}

export function stageFor(status: string, readyToAssess: boolean): WorkflowStage {
  if (status === "approved" || status === "rejected" || status === "cancelled") return "selesai";
  if (status === "assessed") return "tinjau";
  return readyToAssess ? "nilai" : "lengkapi";
}

export type NextAction = { title: string; detail: string; tab: CompletenessItem["tab"] | "riwayat" };

/** Satu kalimat "apa yang harus dilakukan sekarang" sesuai tahap dan peran. */
export function nextAction(params: {
  stage: WorkflowStage;
  status: string;
  role: string | undefined;
  isOwnWork: boolean;
  completeness: Completeness;
}): NextAction {
  const { stage, role, isOwnWork, completeness } = params;
  const isMaker = role === "maker" || role === "admin";
  const isChecker = role === "checker" || role === "admin";
  if (stage === "selesai") {
    return {
      title: params.status === "approved" ? "Pengajuan disetujui" : params.status === "rejected" ? "Pengajuan ditolak" : "Pengajuan dibatalkan",
      detail: "Tidak ada tindakan lanjutan. Riwayat dan laporan tetap dapat dibuka.",
      tab: "riwayat",
    };
  }
  if (stage === "lengkapi") {
    const first = completeness.missing.find(i => i.beforeAssessment) ?? completeness.missing[0];
    const financial = first?.key === "laporan_keuangan";
    return {
      title: financial
        ? isMaker ? "Lengkapi laporan keuangan badan usaha" : "Menunggu maker melengkapi laporan keuangan"
        : isMaker ? "Lengkapi dokumen wajib" : "Menunggu maker melengkapi dokumen",
      detail: first?.hint ?? first?.label ?? "Unggah dokumen wajib sebelum penilaian.",
      tab: financial ? "bprs" : "data",
    };
  }
  if (stage === "nilai") {
    return {
      title: isMaker ? "Jalankan penilaian SSCI" : "Menunggu penilaian oleh maker",
      detail: "Dokumen wajib sudah ada. Tekan \"Lakukan Penilaian SSCI\"; pemeriksaan data dan asisten AI berjalan otomatis.",
      tab: "ringkasan",
    };
  }
  // tinjau
  const pending = completeness.missing.filter(i => i.key !== "format_bprs");
  if (isChecker && !isOwnWork) {
    return pending.length
      ? { title: "Lengkapi syarat sebelum memutuskan", detail: pending.map(i => i.hint ?? i.label).join("; "), tab: pending[0]!.tab }
      : { title: "Siap diputuskan", detail: "Semua syarat terpenuhi. Baca ringkasan komite, lalu Setujui atau Tolak.", tab: "ringkasan" };
  }
  return {
    title: "Menunggu keputusan checker",
    detail: pending.length ? `Masih kurang: ${pending.map(i => i.hint ?? i.label).join("; ")}` : "Semua syarat terpenuhi.",
    tab: pending[0]?.tab ?? "ringkasan",
  };
}

type LegalDocument = { type: string; status: string; notes?: string };

const UPLOAD_TO_LEGAL_STATUS: Record<string, string> = {
  verified: "verified",
  uploaded: "complete",
  rejected: "missing",
};

/**
 * Status dokumen legal diambil dari unggahan nyata (dan verifikasi checker),
 * bukan dari pilihan manual di formulir. Dokumen tanpa unggahan memakai status
 * yang diisi analis, tetapi tidak bisa "terverifikasi" tanpa berkas.
 */
export function syncLegalDocuments(legalDocuments: LegalDocument[], uploads: Array<{ documentType: string; status: string }>): LegalDocument[] {
  const uploadStatus = latestStatusByType(uploads);
  return legalDocuments.map(doc => {
    const uploaded = uploadStatus.get(doc.type.toUpperCase());
    if (uploaded) return { ...doc, status: UPLOAD_TO_LEGAL_STATUS[uploaded] ?? doc.status };
    return doc.status === "verified" ? { ...doc, status: "complete" } : doc;
  });
}
