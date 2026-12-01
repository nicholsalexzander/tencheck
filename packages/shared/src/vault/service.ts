import { localCalendarDate } from "./date";
import { applyVaultQuery, historySeries, totalValue as sumValue } from "./queries";
import {
  buildVaultExport,
  mergeImportedItems,
  mergeImportedSnapshots,
  parseVaultImportBytes,
  parseVaultImportJson,
  type VaultExportResult,
} from "./export";
import type { PhotoStore } from "./photos";
import type { PriceProvider } from "./providers";
import type { VaultRepository } from "./repository";
import {
  VAULT_SCHEMA_VERSION,
  newVaultId,
  toPriceLookupItem,
  type HistoryPoint,
  type HistoryRange,
  type ImportResult,
  type NewVaultItemInput,
  type PriceQuote,
  type RefreshResult,
  type VaultItem,
  type VaultQuery,
  type ValueSnapshot,
} from "./types";

export type VaultServiceOptions = {
  timeZone?: string;
  now?: () => Date;
};

function iso(now: Date): string {
  return now.toISOString();
}

function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export class VaultService {
  constructor(
    private readonly repo: VaultRepository,
    private readonly provider: PriceProvider,
    private readonly photos?: PhotoStore,
    private readonly options: VaultServiceOptions = {},
  ) {}

  private now(override?: Date): Date {
    return override ?? this.options.now?.() ?? new Date();
  }

  private calendarDate(now: Date): string {
    return localCalendarDate(now, this.options.timeZone);
  }

  async save(input: NewVaultItemInput, at?: Date): Promise<VaultItem> {
    const now = this.now(at);
    const existing = input.scanId ? await this.repo.getByScanId(input.scanId) : undefined;
    const id = existing?.id ?? input.id ?? newVaultId();
    const photos = this.photos ? await this.photos.persist(id, input.photos) : input.photos;
    const quote = await this.quoteOne(
      {
        id,
        ownerId: input.ownerId ?? existing?.ownerId ?? null,
        createdAt: existing?.createdAt ?? iso(now),
        updatedAt: iso(now),
        deletedAt: null,
        schemaVersion: VAULT_SCHEMA_VERSION,
        sync: { dirty: true, lastSyncedAt: existing?.sync.lastSyncedAt ?? null },
        card: input.card,
        grader: input.grader,
        grade: input.grade,
        photos,
        scanDate: input.scanDate,
        scanId: input.scanId ?? existing?.scanId ?? null,
        value: existing?.value ?? {
          amount: 0,
          currency: "USD",
          source: this.provider.id,
          isSample: true,
        },
      },
      now,
    );
    const item: VaultItem = {
      id,
      createdAt: existing?.createdAt ?? iso(now),
      updatedAt: iso(now),
      deletedAt: null,
      schemaVersion: VAULT_SCHEMA_VERSION,
      ownerId: input.ownerId ?? existing?.ownerId ?? null,
      sync: { dirty: true, lastSyncedAt: existing?.sync.lastSyncedAt ?? null },
      card: input.card,
      grader: input.grader,
      grade: input.grade,
      photos,
      scanDate: input.scanDate,
      scanId: input.scanId ?? existing?.scanId ?? null,
      value: {
        amount: quote.amount,
        currency: "USD",
        source: quote.providerId,
        isSample: quote.isSample,
      },
    };
    await this.repo.put(item);
    return item;
  }

  async get(id: string): Promise<VaultItem | undefined> {
    return this.repo.get(id);
  }

  async getByScanId(scanId: string): Promise<VaultItem | undefined> {
    const item = await this.repo.getByScanId(scanId);
    if (!item || item.deletedAt) return undefined;
    return item;
  }

  async list(query: VaultQuery = {}): Promise<VaultItem[]> {
    return applyVaultQuery(await this.repo.list(), query);
  }

  async totalValue(query: VaultQuery = {}): Promise<number> {
    return roundMoney(sumValue(await this.repo.list(), query));
  }

  async history(range: HistoryRange, at?: Date): Promise<HistoryPoint[]> {
    const today = this.calendarDate(this.now(at));
    return historySeries(await this.repo.listSnapshots(), range, today);
  }

  async remove(id: string, at?: Date): Promise<VaultItem> {
    const item = await this.requireItem(id);
    const now = this.now(at);
    const next: VaultItem = {
      ...item,
      deletedAt: iso(now),
      updatedAt: iso(now),
      sync: { ...item.sync, dirty: true },
    };
    await this.repo.put(next);
    return next;
  }

  async restore(id: string, at?: Date): Promise<VaultItem> {
    const item = await this.requireItem(id);
    const now = this.now(at);
    const next: VaultItem = {
      ...item,
      deletedAt: null,
      updatedAt: iso(now),
      sync: { ...item.sync, dirty: true },
    };
    await this.repo.put(next);
    return next;
  }

  /**
   * At most one snapshot per local calendar day. A second call the same day
   * returns the existing row and does not re-quote.
   */
  async refreshIfStale(nowInput?: Date): Promise<RefreshResult> {
    const now = this.now(nowInput);
    const date = this.calendarDate(now);
    const existing = await this.repo.getSnapshot(date);
    if (existing) return { date, snapshot: existing, created: false };

    const items = applyVaultQuery(await this.repo.list(), { includeDeleted: false });
    const quotes = await this.quoteAll(items, now);
    const perItem = items.map((item) => {
      const quote = quotes.get(item.id);
      return { itemId: item.id, value: quote?.amount ?? item.value.amount };
    });
    const collectionTotal = roundMoney(perItem.reduce((sum, row) => sum + row.value, 0));
    const snapshot: ValueSnapshot = {
      date,
      perItem,
      collectionTotal,
      providerId: this.provider.id,
      isSample: items.length === 0 ? true : perItem.every((_, i) => {
        const item = items[i]!;
        return (quotes.get(item.id)?.isSample ?? item.value.isSample) === true;
      }),
    };
    await this.repo.putSnapshot(snapshot);

    for (const item of items) {
      const quote = quotes.get(item.id);
      if (!quote) continue;
      await this.repo.put({
        ...item,
        updatedAt: iso(now),
        sync: { ...item.sync, dirty: true },
        value: {
          amount: quote.amount,
          currency: "USD",
          source: quote.providerId,
          isSample: quote.isSample,
        },
      });
    }

    return { date, snapshot, created: true };
  }

  async exportVault(options: { includePhotos?: boolean } = {}): Promise<VaultExportResult> {
    const items = await this.repo.list();
    const snapshots = await this.repo.listSnapshots();
    return buildVaultExport({
      items,
      snapshots,
      includePhotos: options.includePhotos,
      photoStore: this.photos,
    });
  }

  async importVault(raw: unknown, _at?: Date): Promise<ImportResult> {
    const parsed =
      raw instanceof Uint8Array
        ? parseVaultImportBytes(raw)
        : { document: parseVaultImportJson(raw), photos: new Map<string, Uint8Array>() };
    const existingItems = await this.repo.list();
    const merged = mergeImportedItems(existingItems, parsed.document.items);
    const existingSnaps = await this.repo.listSnapshots();
    const snaps = mergeImportedSnapshots(existingSnaps, parsed.document.snapshots);

    for (const item of merged.items) {
      let photos = item.photos;
      if (this.photos && parsed.photos.size) {
        const frontKey = `import://${item.id}-front`;
        const backKey = `import://${item.id}-back`;
        const front = parsed.photos.get(`photos/${item.id}-front.jpg`);
        const back = parsed.photos.get(`photos/${item.id}-back.jpg`);
        if (front && this.photos.write) await this.photos.write(frontKey, front);
        if (back && this.photos.write) await this.photos.write(backKey, back);
        photos = await this.photos.persist(item.id, {
          frontUri: front ? frontKey : item.photos.frontUri,
          backUri: back ? backKey : item.photos.backUri,
        });
      }
      await this.repo.put({
        ...item,
        photos,
        sync: { dirty: true, lastSyncedAt: item.sync.lastSyncedAt },
      });
    }
    for (const snap of snaps) await this.repo.putSnapshot(snap);
    return { added: merged.added, updated: merged.updated, skipped: merged.skipped };
  }

  private async requireItem(id: string): Promise<VaultItem> {
    const item = await this.repo.get(id);
    if (!item) throw new Error(`Vault item not found: ${id}`);
    return item;
  }

  private async quoteOne(item: VaultItem, now: Date): Promise<PriceQuote> {
    const quotes = await this.quoteAll([item], now);
    const quote = quotes.get(item.id);
    if (!quote) {
      throw new Error(`Price provider ${this.provider.id} returned no quote for ${item.id}`);
    }
    return quote;
  }

  private async quoteAll(items: VaultItem[], now: Date): Promise<Map<string, PriceQuote>> {
    const asOf = this.calendarDate(now);
    const groups = new Map<string, VaultItem[]>();
    for (const item of items) {
      const key = `${item.grader}:${item.grade.predicted}`;
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }
    const out = new Map<string, PriceQuote>();
    for (const group of groups.values()) {
      const head = group[0]!;
      const quotes = await this.provider.getQuotes(
        group.map(toPriceLookupItem),
        head.grader,
        head.grade.predicted,
        { asOf, now, timeZone: this.options.timeZone },
      );
      for (const quote of quotes) out.set(quote.itemId, quote);
    }
    return out;
  }
}
