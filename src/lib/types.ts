export type Status = "在庫" | "已預留" | "待出貨" | "售罄" | "已出貨";
export type Product = {
  inventoryKind?: "standard" | "fanmade";
  id: string;
  dbId?: string;
  name: string;
  ownerName: string;
  ownerId: string;
  work: string;
  preorderItemName?: string;
  hasInventoryHistory?: boolean;
  category: string;
  country: string;
  source: string;
  format?: string;
  size?: string;
  crafts?: string[];
  location: string;
  primaryLocationCode?: string;
  locationLabel?: string;
  stock: number;
  status: Status;
  price: number;
  feature?: string;
  description?: string;
  accent: string;
  image?: string;
  thumbnail?: string;
  qrLabels?: {
    id?: string;
    token: string;
    batchCode?: string;
    status: "active" | "used" | "revoked";
    printedAt?: string;
  }[];
};

export type OrderItem = {
  orderItemId: string;
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  packedQuantity: number;
  scannedQuantity: number;
  unitPrice: number;
};

export type Order = {
  dbId: string;
  id: string;
  ownerId: string;
  customer: string;
  customerKey: string;
  customerNickname: string;
  customerContact: string;
  createdAt: string;
  status: string;
  payment: string;
  itemIds: string[];
  packedIds: string[];
  items: OrderItem[];
  total?: number;
  /** ISO time the order was placed, for sorting. */
  placedAt?: string;
  /** Names of hand-typed stall lines, which have no product. */
  manualItemNames?: string[];
  source?: "general" | "stall" | "claim" | "bundle";
  /** 包貨時加購另開的訂單：原訂單與包裹編號。 */
  addonOf?: import("./order-source").PackingAddon;
  claimSubmissionId?: number;
  bundleClaimOrderId?: number;
};

export type FinanceOverview = {
  revenue: number;
  cost: number;
  profit: number;
};

export type AccountData = {
  assistantSuggestions?: Record<string, import("./inventory-assistant/contract").Suggestion[]>;
  userId: string;
  inventoryOwnerId: string;
  userName: string;
  isAdmin: boolean;
  finance: FinanceOverview | null;
  financeByOwner: Record<string, FinanceOverview>;
  availableOwners: Array<{ id: string; name: string }>;
  inventoryDatabases: Array<{
    id: string;
    name: string;
    ownerIds: string[];
    qrShopeeDestinationUrl: string;
    qrOtherDestinationUrl: string;
    officialLineId: string;
    claimCompletionMessage: string;
    claimTransferEnabled: boolean;
    claimBankCode: string;
    claimBankName: string;
    claimBankBranch: string;
    claimBankAccount: string;
    claimBankAccountName: string;
  }>;
  availableUsers: Array<{ id: string; name: string }>;
};

export type DashboardView =
  | "fanmade-management"
  | "dashboard"
  | "products"
  | "claims"
  | "bundle-claims"
  | "orders"
  | "packing"
  | "checkout"
  | "stall-sales"
  | "locations"
  | "settlement"
  | "settings";
