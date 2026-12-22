"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  accountQueryKey,
  useAccountQuery,
  useAccountFinance,
} from "@/api/accountQueries";

export function useAccountData(authScope: string, view: string) {
  const client = useQueryClient();
  const settings = view === "settings";
  const { data, error, isLoading, isFetching, refetch } = useAccountQuery(
    authScope,
    { settings },
  );

  const loadFinance = view === "dashboard" && data?.isAdmin === true;
  const finance = useAccountFinance(authScope, loadFinance);
  const { refetch: refreshFinance } = finance;
  const refresh = useCallback(async () => {
    const [result] = await Promise.all([
      refetch(),
      loadFinance ? refreshFinance() : undefined,
    ]);
    if (settings)
      await client.invalidateQueries({
        queryKey: [...accountQueryKey(authScope), "basic"],
      });
    return result.data ?? null;
  }, [refetch, loadFinance, refreshFinance, settings, client, authScope]);

  return {
    data: data ?? null,
    financeByOwner: loadFinance ? finance.data?.financeByOwner : undefined,
    financeLoading: loadFinance && finance.isLoading,
    financeError: loadFinance && finance.error ? finance.error.message : null,
    error: error ? (error as Error).message || "讀取帳號資料失敗" : null,
    loading: isLoading,
    refreshing: isFetching && !isLoading,
    refresh,
  };
}
