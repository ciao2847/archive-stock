import { z } from "zod";
import { readApiResponse } from "@/lib/api/http-client";

export type PackingAddonProduct = {
  productId: string;
  sku: string;
  name: string;
  price: number;
  available: number;
  imagePaths?: string[];
  value: string;
};
export type PackingAddon = {
  orderId: string;
  orderNo: string;
  parentOrderId: string | null;
  state: "pending" | "paid" | "cancelled" | "refunded";
  createdAt: string;
  paymentMethod: string | null;
  refundMethod?: string | null;
  refundedAt?: string | null;
  amount: number;
  quantity: number;
  unitPrice: number;
  productId: string;
  name: string;
  sku: string;
};
export type PackingAddonData = { addons: PackingAddon[] };
const money = z
  .number()
  .finite()
  .min(0)
  .max(99999999.99)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
  );
const scope = { packageId: z.string().uuid() };
export const packingAddonRequestSchema = z.discriminatedUnion("action", [
  z.object({ ...scope, action: z.literal("list") }),
  z.object({
    ...scope,
    action: z.literal("inspect"),
    value: z.string().trim().min(1).max(2048),
  }),
  z.object({
    ...scope,
    action: z.literal("add"),
    requestId: z.string().uuid(),
    value: z.string().trim().min(1).max(2048),
    quantity: z.number().int().min(1).max(99),
    unitPrice: money,
  }),
  z.object({
    ...scope,
    action: z.literal("checkout"),
    requestId: z.string().uuid(),
    orderIds: z
      .array(z.string().uuid())
      .min(1)
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length),
    amount: money,
    method: z.enum(["cash", "transfer", "card", "other"]),
  }),
  z.object({
    ...scope,
    action: z.literal("cancel"),
    orderId: z.string().uuid(),
  }),
  z.object({
    ...scope,
    action: z.literal("refund"),
    requestId: z.string().uuid(),
    orderId: z.string().uuid(),
    amount: money,
    method: z.enum(["cash", "transfer", "card", "other"]),
  }),
]);
export type PackingAddonRequest = z.infer<typeof packingAddonRequestSchema>;
export async function managePackingAddons<T = PackingAddonData>(
  input: PackingAddonRequest,
): Promise<T> {
  return readApiResponse<T>(
    await fetch("/api/packing/addons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  );
}
export const packingAddonTotal = (addons: PackingAddon[]) =>
  Math.round(
    addons
      .filter((a) => a.state === "pending")
      .reduce((sum, a) => sum + Math.round(a.amount * 100), 0),
  ) / 100;
