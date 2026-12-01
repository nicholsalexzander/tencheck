import type { VaultPhotos } from "./types";

/** Copy scan photos into durable on-device storage. Tests use a memory map. */
export interface PhotoStore {
  persist(itemId: string, photos: VaultPhotos): Promise<VaultPhotos>;
  read?(uri: string): Promise<Uint8Array<ArrayBufferLike> | null>;
  write?(uri: string, bytes: Uint8Array<ArrayBufferLike>): Promise<void>;
}

export class MemoryPhotoStore implements PhotoStore {
  readonly files = new Map<string, Uint8Array<ArrayBufferLike>>();

  constructor(seed?: Record<string, Uint8Array<ArrayBufferLike>>) {
    if (seed) {
      for (const [uri, bytes] of Object.entries(seed)) this.files.set(uri, bytes);
    }
  }

  async persist(itemId: string, photos: VaultPhotos): Promise<VaultPhotos> {
    return {
      frontUri: this.keep(itemId, "front", photos.frontUri),
      backUri: this.keep(itemId, "back", photos.backUri),
    };
  }

  async read(uri: string): Promise<Uint8Array<ArrayBufferLike> | null> {
    return this.files.get(uri) ?? null;
  }

  async write(uri: string, bytes: Uint8Array<ArrayBufferLike>): Promise<void> {
    this.files.set(uri, new Uint8Array(bytes));
  }

  private keep(itemId: string, side: "front" | "back", uri: string | null): string | null {
    if (!uri) return null;
    const dest = `memory://vault/${itemId}-${side}`;
    const existing = this.files.get(uri);
    this.files.set(dest, existing ? new Uint8Array(existing) : new Uint8Array());
    return dest;
  }
}
