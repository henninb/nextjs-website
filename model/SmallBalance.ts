/** Per-card small-balance settings (backend table t_small_balance). */
export interface SmallBalance {
  smallBalanceId: number;
  accountId: number;
  /** Leftover the issuer writes off each cycle, e.g. 1.00. Always positive. */
  amount: number;
  /** Usual day of the month (1–31) the credit/charge happens, or null. */
  dayOfMonth: number | null;
  /** Default merchant for the small keep-active charge, e.g. "city of ramsey". */
  chargeDescription: string | null;
  /** Default category for that charge, e.g. "utilities". */
  chargeCategory: string | null;
  activeStatus: boolean;
}

/** Body for creating or updating a row; the backend fills in owner and dates. */
export type SmallBalanceSaveRequest = Omit<SmallBalance, "smallBalanceId"> & {
  smallBalanceId?: number;
};
