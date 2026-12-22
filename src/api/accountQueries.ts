import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { API_ROUTES } from "@/constants";
import type { AccountData } from "@/lib/types";

export const accountQueryKey = (authScope: string) =>
  ["account", authScope] as const;

export const useAccountQuery = (
  authScope: string,
  options: { enabled?: boolean; settings?: boolean } = {},
) => {
  const { enabled = true } = options;
  const section = options.settings ? "settings" : "basic";

  return useQuery<AccountData>({
    queryKey: [...accountQueryKey(authScope), section],
    queryFn: async () => {
      return apiClient<AccountData>(
        API_ROUTES.getAccount + "?section=" + section,
      );
    },
    enabled: Boolean(authScope) && enabled,
    staleTime: options.settings ? 0 : 1000 * 60 * 5,
  });
};

export function useAccountFinance(authScope: string, enabled: boolean) {
  return useQuery({
    queryKey: [...accountQueryKey(authScope), "finance"],
    queryFn: () =>
      apiClient<Pick<AccountData, "financeByOwner">>(
        API_ROUTES.getAccount + "?section=finance",
      ),
    enabled: Boolean(authScope) && enabled,
    staleTime: 0,
  });
}
