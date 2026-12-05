import { useQueryClient } from "@tanstack/react-query";
import { SmallBalance, SmallBalanceSaveRequest } from "../model/SmallBalance";
import {
  useAuthenticatedQuery,
  useStandardMutation,
} from "../utils/queryConfig";
import { fetchWithErrorHandling, parseResponse } from "../utils/fetchUtils";
import { QueryKeys } from "../utils/cacheUtils";
import { createHookLogger } from "../utils/logger";

const log = createHookLogger("useSmallBalance");

/** All small-balance rows (disabled ones included, so they can be re-enabled). */
export const fetchSmallBalances = async (): Promise<SmallBalance[]> => {
  const response = await fetch("/api/small-balance/all", {
    method: "GET",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });

  if (response.status === 404) return [];
  if (!response.ok) {
    log.error("Fetch failed", { status: response.status });
    throw new Error(
      `Failed to fetch small-balance settings: ${response.status}`,
    );
  }
  if (response.status === 204) return [];
  const data = await response.json();
  // NUMERIC arrives as a number or string depending on serializer settings.
  return (data as SmallBalance[]).map((row) => ({
    ...row,
    amount: Number(row.amount),
  }));
};

/** Create a row, or update it when smallBalanceId is set. */
export const saveSmallBalance = async (
  payload: SmallBalanceSaveRequest,
): Promise<SmallBalance> => {
  const isUpdate = !!payload.smallBalanceId;
  const endpoint = isUpdate
    ? `/api/small-balance/${payload.smallBalanceId}`
    : "/api/small-balance";
  const response = await fetchWithErrorHandling(endpoint, {
    method: isUpdate ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
  return parseResponse<SmallBalance>(response) as Promise<SmallBalance>;
};

export function useSmallBalanceFetch() {
  return useAuthenticatedQuery(QueryKeys.smallBalance(), fetchSmallBalances, {
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

export function useSmallBalanceSave() {
  const queryClient = useQueryClient();
  return useStandardMutation(
    (variables: { payload: SmallBalanceSaveRequest }) =>
      saveSmallBalance(variables.payload),
    {
      mutationKey: ["saveSmallBalance"],
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: QueryKeys.smallBalance() });
      },
      onError: (error) => {
        log.error("Save failed", error);
      },
    },
  );
}
