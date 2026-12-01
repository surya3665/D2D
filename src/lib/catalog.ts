import type { Catalog, LaundryItem, LaundryPrice, LaundryService, LegacyCatalog } from "../types";

export const STORAGE_KEY = "day-to-day-catalog-draft-v1";
export const SESSION_KEY = "day-to-day-admin-session";

const defaultServices = [
  { id: "steam-ironing", name: "Steam Ironing", icon: "sparkles", topicId: "clothing", priceKey: "steamIroning" },
  { id: "wash-ironing", name: "Wash & Ironing", icon: "package", topicId: "clothing", priceKey: "wash" },
  { id: "dry-cleaning", name: "Dry Cleaning", icon: "shirt", topicId: "clothing", priceKey: "dryCleaning" },
  { id: "household-laundry", name: "Household Laundry", icon: "basket", topicId: "household", priceKey: "amountRate" },
  { id: "wash-and-starch", name: "Wash & Starch", icon: "spray", topicId: "clothing", priceKey: "washAndStarch" },
];

type LegacyServiceLink = { id: string; name: string; icon: string; active: boolean; displayOrder: number; topicId: string; priceKey: string };

function inferPriceType(amount: string): LaundryPrice["priceType"] {
  if (/\bper\s+kg\b/i.test(amount)) return "perKg";
  if (/\+/.test(amount)) return "starting";
  return "fixed";
}

function migrateLegacyCatalog(source: LegacyCatalog): Catalog {
  const existingServices = source.services?.length
    ? source.services.map((service) => ({ ...service, displayOrder: service.sortOrder }))
    : defaultServices.map((service, displayOrder) => ({ ...service, active: true, displayOrder }));
  const serviceLinks: LegacyServiceLink[] = existingServices
    .filter((service) => service.id !== "saree-roll-polishing" && service.name.toLowerCase() !== "saree roll polishing" && service.priceKey !== "sareeRollPolishing")
    .map((service) => ({ ...service }));
  let nextOrder = Math.max(-1, ...serviceLinks.map((service) => service.displayOrder)) + 1;

  source.topics.forEach((topic) => {
    topic.columns.forEach((column) => {
      if (column.key === "sareeRollPolishing" || column.label.toLowerCase() === "saree roll polishing") return;
      const alreadyLinked = serviceLinks.some((service) => service.topicId === topic.id && service.priceKey === column.key);
      if (alreadyLinked) return;
      const canonical = defaultServices.find((service) => service.topicId === topic.id && service.priceKey === column.key);
      serviceLinks.push({
        id: canonical?.id ?? `legacy-${topic.id}-${column.key}`,
        name: canonical?.name ?? column.label,
        icon: canonical?.icon ?? "spray",
        active: true,
        displayOrder: canonical?.id ? defaultServices.findIndex((entry) => entry.id === canonical.id) : nextOrder++,
        topicId: topic.id,
        priceKey: column.key,
      });
    });
  });

  const services: LaundryService[] = serviceLinks
    .filter((service) => service.id !== "saree-roll-polishing" && service.name.toLowerCase() !== "saree roll polishing" && service.priceKey !== "sareeRollPolishing")
    .map(({ id, name, icon, active, displayOrder }) => ({ id, name, icon, active, displayOrder }));
  const itemMap = new Map<string, LaundryItem>();
  const priceMap = new Map<string, LaundryPrice>();

  source.topics.forEach((topic) => {
    topic.items.forEach((legacyItem, index) => {
      const group = legacyItem.group ?? (topic.id === "household" ? "household" : "clothing");
      let itemId = legacyItem.id;
      const collision = itemMap.get(itemId);
      if (collision && (collision.name !== legacyItem.name || collision.group !== group)) itemId = `${group}-${legacyItem.id}`;
      let item = itemMap.get(itemId);
      if (!item) {
        item = {
          id: itemId,
          name: legacyItem.name,
          tamilName: legacyItem.tamilName ?? "",
          group,
          active: legacyItem.active ?? true,
          sortOrder: legacyItem.sortOrder ?? index,
          applicableServiceIds: [],
        };
        itemMap.set(itemId, item);
      }

      topic.columns.forEach((column) => {
        if (column.key === "sareeRollPolishing" || column.label.toLowerCase() === "saree roll polishing") return;
        const service = serviceLinks.find((entry) => entry.topicId === topic.id && entry.priceKey === column.key);
        if (!service) return;
        const rawAmount = legacyItem.prices[column.key]?.trim();
        if (!rawAmount || rawAmount === "—") return;
        if (!item!.applicableServiceIds.includes(service.id)) item!.applicableServiceIds.push(service.id);
        const priceId = `${service.id}:${itemId}`;
        priceMap.set(priceId, {
          id: priceId,
          serviceId: service.id,
          itemId,
          amount: rawAmount,
          priceType: inferPriceType(rawAmount),
          unit: /\bper\s+kg\b/i.test(rawAmount) ? "kg" : /\bper\s+(?:piece|pieces|item|items)\b/i.test(rawAmount) ? "piece" : undefined,
        });
      });
    });
  });

  return { business: structuredClone(source.business), services, items: [...itemMap.values()], prices: [...priceMap.values()], updatedAt: source.updatedAt };
}

function normalizeService(value: unknown, index: number): LaundryService {
  const service = value as Partial<LaundryService>;
  return {
    id: String(service.id ?? makeId(String(service.name ?? "service"))),
    name: String(service.name ?? "Unnamed service"),
    icon: String(service.icon ?? "sparkles"),
    active: service.active !== false,
    displayOrder: Number(service.displayOrder ?? index),
    updatedAt: service.updatedAt,
  };
}

function normalizeItem(value: unknown, index: number): LaundryItem {
  const item = value as Partial<LaundryItem>;
  const rawOrder = Number(item.sortOrder);
  return {
    id: String(item.id ?? makeId(String(item.name ?? "item"))),
    name: String(item.name ?? "Unnamed item"),
    tamilName: String(item.tamilName ?? ""),
    group: item.group === "household" ? "household" : "clothing",
    active: item.active !== false,
    sortOrder: Number.isFinite(rawOrder) ? rawOrder : index,
    applicableServiceIds: Array.isArray(item.applicableServiceIds) ? [...new Set(item.applicableServiceIds.map(String))] : [],
    updatedAt: item.updatedAt,
  };
}

function normalizeItemOrder(items: LaundryItem[]): LaundryItem[] {
  const hasUniqueOrders = items.every((item) => Number.isFinite(item.sortOrder)) && new Set(items.map((item) => item.sortOrder)).size === items.length;
  const ordered = [...items].sort((a, b) => hasUniqueOrders
    ? a.sortOrder - b.sortOrder
    : a.group.localeCompare(b.group) || a.sortOrder - b.sortOrder);
  return ordered.map((item, sortOrder) => ({ ...item, sortOrder }));
}

function normalizePrice(value: unknown): LaundryPrice | null {
  const price = value as Partial<LaundryPrice>;
  if (!price.serviceId || !price.itemId || !price.amount) return null;
  const amount = String(price.amount);
  return {
    id: String(price.id ?? `${price.serviceId}:${price.itemId}`),
    serviceId: String(price.serviceId),
    itemId: String(price.itemId),
    amount,
    priceType: price.priceType === "starting" || price.priceType === "perKg" ? price.priceType : inferPriceType(amount),
    unit: price.unit ?? (/\bper\s+kg\b/i.test(amount) ? "kg" : undefined),
    updatedAt: price.updatedAt,
  };
}

export function normalizeCatalog(input: unknown): Catalog {
  if (!input || typeof input !== "object") throw new Error("Invalid catalogue format.");
  const source = input as Record<string, unknown>;
  if (!source.business || typeof source.business !== "object") throw new Error("Invalid catalogue format.");

  if (Array.isArray(source.services) && Array.isArray(source.items) && Array.isArray(source.prices)) {
    const services = source.services.map(normalizeService).filter((service) => service.id !== "saree-roll-polishing" && service.name.toLowerCase() !== "saree roll polishing");
    const removedServiceIds = new Set(source.services.map((value) => normalizeService(value, 0)).filter((service) => !services.some((kept) => kept.id === service.id)).map((service) => service.id));
    const items = normalizeItemOrder(source.items.map(normalizeItem));
    items.forEach((item) => { item.applicableServiceIds = item.applicableServiceIds.filter((id) => !removedServiceIds.has(id)); });
    const itemIds = new Set(items.map((item) => item.id));
    const serviceIds = new Set(services.map((service) => service.id));
    const pricesByPair = new Map<string, LaundryPrice>();
    source.prices.map(normalizePrice).filter((price): price is LaundryPrice => !!price).forEach((price) => {
      if (!itemIds.has(price.itemId) || !serviceIds.has(price.serviceId)) return;
      pricesByPair.set(`${price.serviceId}:${price.itemId}`, price);
      const item = items.find((entry) => entry.id === price.itemId);
      if (item && !item.applicableServiceIds.includes(price.serviceId)) item.applicableServiceIds.push(price.serviceId);
    });
    return { business: structuredClone(source.business) as Catalog["business"], services, items, prices: [...pricesByPair.values()], updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : undefined };
  }

  if (!Array.isArray(source.topics)) throw new Error("Invalid catalogue format.");
  const migrated = migrateLegacyCatalog(source as unknown as LegacyCatalog);
  return { ...migrated, items: normalizeItemOrder(migrated.items) };
}

export async function loadPublishedCatalog(): Promise<Catalog> {
  try {
    const sharedResponse = await fetch(`${import.meta.env.BASE_URL}api/catalog`, { cache: "no-store" });
    if (sharedResponse.ok) return normalizeCatalog(await sharedResponse.json());
  } catch {
    // Static hosting and local Vite development continue using the bundled catalogue.
  }
  const response = await fetch(`${import.meta.env.BASE_URL}catalog.json`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load public/catalog.json");
  return normalizeCatalog(await response.json());
}

export function loadAdminDraft(published: Catalog): Catalog {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(published);
    const local = normalizeCatalog(JSON.parse(raw));
    const latestTimestamp = (catalog: Catalog) => [catalog.updatedAt, ...catalog.services.map((entry) => entry.updatedAt), ...catalog.items.map((entry) => entry.updatedAt), ...catalog.prices.map((entry) => entry.updatedAt)].filter((value): value is string => !!value).sort().at(-1) ?? "";
    return latestTimestamp(local) > latestTimestamp(published) ? local : structuredClone(published);
  } catch {
    return structuredClone(published);
  }
}

export function saveAdminDraft(catalog: Catalog): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(catalog));
}

export function downloadCatalog(catalog: Catalog): void {
  const blob = new Blob([JSON.stringify(catalog, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "catalog.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function makeId(value: string): string {
  const slug = value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug || "item"}-${Math.random().toString(36).slice(2, 7)}`;
}
