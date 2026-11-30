export type LaundryService = {
  id: string;
  name: string;
  icon: string;
  active: boolean;
  displayOrder: number;
  updatedAt?: string;
};

export type LaundryItem = {
  id: string;
  name: string;
  tamilName: string;
  group: "clothing" | "household";
  active: boolean;
  sortOrder: number;
  applicableServiceIds: string[];
  updatedAt?: string;
};

export type LaundryPrice = {
  id: string;
  serviceId: string;
  itemId: string;
  amount: string;
  priceType: "fixed" | "starting" | "perKg";
  unit?: string;
  updatedAt?: string;
};

export type CatalogBusiness = {
  name: string;
  tagline: string;
  phone: string;
  address: string;
  tamilAddress: string;
  doorDelivery: string;
};

export type Catalog = {
  business: CatalogBusiness;
  services: LaundryService[];
  items: LaundryItem[];
  prices: LaundryPrice[];
  updatedAt?: string;
};

// Read-only legacy shapes used to migrate the existing topic/column catalogue.
export type LegacyPriceItem = {
  id: string;
  name: string;
  tamilName?: string;
  group?: "clothing" | "household";
  active?: boolean;
  sortOrder?: number;
  prices: Record<string, string>;
};

export type LegacyPriceTopic = {
  id: string;
  title: string;
  icon: string;
  active?: boolean;
  sortOrder?: number;
  columns: { key: string; label: string }[];
  items: LegacyPriceItem[];
};

export type LegacyLaundryService = {
  id: string;
  name: string;
  icon: string;
  active: boolean;
  sortOrder: number;
  topicId: string;
  priceKey: string;
};

export type LegacyCatalog = {
  business: CatalogBusiness;
  topics: LegacyPriceTopic[];
  services?: LegacyLaundryService[];
  updatedAt?: string;
};
