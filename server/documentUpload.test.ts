import { describe, expect, it } from "vitest";
import { BPRS_SEGMENT_DETAILS } from "@shared/bprsPolicy";
import { requiredDocumentsFor } from "@shared/reviewTrack";
import { uploadDocumentTypes } from "@shared/workflow";
import { decodeDocumentData, documentTypeSchema, extensionForContentType, sanitizeOriginalName } from "./documentUpload";

describe("document upload validation", () => {
  it("decodes base64 and rejects malformed input", () => {
    expect(decodeDocumentData(Buffer.from("file").toString("base64"))).toEqual(Buffer.from("file"));
    expect(() => decodeDocumentData("not base64!")).toThrow();
  });

  it("uses server-controlled extensions and strips path/control characters", () => {
    expect(extensionForContentType("image/jpeg")).toBe("jpg");
    expect(sanitizeOriginalName("..\\secret\nname.pdf")).toBe(".._secret_name.pdf");
  });

  it("menerima semua butir persyaratan segmen sebagai jenis dokumen (masukan BPRS mitra)", () => {
    for (const segment of Object.values(BPRS_SEGMENT_DETAILS)) {
      for (const type of segment.requiredDocuments) expect(documentTypeSchema.safeParse(type).success, type).toBe(true);
    }
    expect(documentTypeSchema.safeParse("Slip Gaji Terakhir").success).toBe(true);
    expect(documentTypeSchema.safeParse("Akta Perubahan AD/ART Terakhir & SK Kemenkumham").success).toBe(true);
    expect(documentTypeSchema.safeParse("Dokumen Asing").success).toBe(false);
  });

  it("tidak mewajibkan NIB untuk karyawan dan tidak menampilkan NIB/NPWP badan dua kali", () => {
    expect(requiredDocumentsFor("lengkap", "karyawan_swasta")).toEqual(["KTP", "NPWP"]);
    expect(requiredDocumentsFor("lengkap", "umkm")).toEqual(["KTP", "NPWP", "NIB"]);
    const karyawan = uploadDocumentTypes("karyawan_swasta", BPRS_SEGMENT_DETAILS.karyawan_swasta.requiredDocuments);
    expect(karyawan).not.toContain("NIB");
    expect(karyawan).toContain("Slip Gaji Terakhir");
    const badan = uploadDocumentTypes("non_perorangan", BPRS_SEGMENT_DETAILS.non_perorangan.requiredDocuments);
    expect(badan.slice(0, 3)).toEqual(["KTP", "NPWP", "NIB"]);
    expect(badan).not.toContain("NIB (Nomor Induk Berusaha)");
    expect(badan).not.toContain("NPWP Badan Usaha");
    expect(badan).toContain("KTP & NPWP Pemilik Saham");
  });
});
