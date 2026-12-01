import { describe, expect, it } from "vitest";
import { sampleInput } from "./fixtures";
import { MemoryPhotoStore } from "./photos";
import { MemoryVaultRepository } from "./memory";
import { SampleProvider } from "./providers";
import { VaultService } from "./service";
import { parseVaultImportBytes, parseVaultImportJson } from "./export";
import { crc32, readZip, writeZip } from "./zip";
import { VAULT_SCHEMA_VERSION } from "./types";

function makeVault(photos?: MemoryPhotoStore) {
  photos?.write?.("file:///tmp/front.jpg", new Uint8Array([1, 2, 3, 4]));
  photos?.write?.("file:///tmp/back.jpg", new Uint8Array([9, 8, 7]));
  return new VaultService(new MemoryVaultRepository(), new SampleProvider(), photos, {
    timeZone: "UTC",
    now: () => new Date("2026-11-28T15:00:00.000Z"),
  });
}

describe("export / import round trip", () => {
  it("round-trips items and snapshots as JSON with schemaVersion", async () => {
    const vault = makeVault();
    const saved = await vault.save(sampleInput({ scanId: "exp" }));
    await vault.refreshIfStale();
    const exported = await vault.exportVault();
    expect(exported.document.schemaVersion).toBe(VAULT_SCHEMA_VERSION);
    expect(exported.document.photos).toBe("skipped");
    expect(exported.zip).toBeNull();
    expect(exported.document.items).toHaveLength(1);
    expect(exported.document.snapshots).toHaveLength(1);

    const other = makeVault();
    const result = await other.importVault(JSON.parse(exported.json));
    expect(result.added).toBe(1);
    expect(result.updated).toBe(0);
    const loaded = await other.get(saved.id);
    expect(loaded?.card.name).toBe(saved.card.name);
    expect(loaded?.value.amount).toBe(saved.value.amount);
    expect((await other.history("all"))[0]!.date).toBe("2026-11-28");
  });

  it("merges by id using updatedAt", async () => {
    const vault = makeVault();
    const saved = await vault.save(sampleInput({ scanId: "merge" }));
    const exported = await vault.exportVault();
    const incoming = JSON.parse(exported.json) as ReturnType<typeof parseVaultImportJson>;
    incoming.items[0]!.value.amount = 1;
    incoming.items[0]!.updatedAt = "2020-01-01T00:00:00.000Z";
    const stale = await vault.importVault(incoming);
    expect(stale.skipped).toBe(1);
    expect((await vault.get(saved.id))?.value.amount).toBe(saved.value.amount);

    incoming.items[0]!.updatedAt = "2099-01-01T00:00:00.000Z";
    incoming.items[0]!.value.amount = 12;
    const newer = await vault.importVault(incoming);
    expect(newer.updated).toBe(1);
    expect((await vault.get(saved.id))?.value.amount).toBe(12);
  });

  it("zips photos when requested and imports them back", async () => {
    const photos = new MemoryPhotoStore();
    const vault = makeVault(photos);
    const saved = await vault.save(sampleInput({ scanId: "zip" }));
    const exported = await vault.exportVault({ includePhotos: true });
    expect(exported.document.photos).toBe("zipped");
    expect(exported.zip).toBeInstanceOf(Uint8Array);
    const entries = readZip(exported.zip!);
    expect(entries.map((e) => e.name).sort()).toEqual(
      expect.arrayContaining(["vault.json", `photos/${saved.id}-front.jpg`, `photos/${saved.id}-back.jpg`]),
    );

    const otherPhotos = new MemoryPhotoStore();
    const other = makeVault(otherPhotos);
    const imported = await other.importVault(exported.zip!);
    expect(imported.added).toBe(1);
    const loaded = await other.get(saved.id);
    expect(loaded?.photos.frontUri).toContain(saved.id);
    const bytes = await otherPhotos.read(loaded!.photos.frontUri!);
    expect(bytes?.length).toBeGreaterThan(0);
  });

  it("rejects invalid exports", () => {
    expect(() => parseVaultImportJson({ schemaVersion: 99, items: [], snapshots: [] })).toThrow();
    expect(() => parseVaultImportBytes(new TextEncoder().encode("{not json"))).toThrow();
  });
});

describe("store-method zip", () => {
  it("round-trips bytes and verifies CRC", () => {
    const payload = new TextEncoder().encode("hello vault");
    const zip = writeZip([{ name: "vault.json", data: payload }]);
    const back = readZip(zip);
    expect(back[0]!.name).toBe("vault.json");
    expect([...back[0]!.data]).toEqual([...payload]);
    expect(crc32(payload)).toBe(crc32(back[0]!.data));
  });
});
