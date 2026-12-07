"use client";
import { getErrorMessage } from "../../types";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { GridColDef } from "@mui/x-data-grid";
import {
  Box,
  Button,
  IconButton,
  Link,
  TextField,
  Typography,
  Autocomplete,
  Tooltip,
  Fade,
  Grow,
  FormControlLabel,
  Checkbox,
} from "@mui/material";
import NextLink from "next/link";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import BlockIcon from "@mui/icons-material/Block";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import AccessTimeIcon from "@mui/icons-material/AccessTime";
import EventNoteIcon from "@mui/icons-material/EventNote";
import Spinner from "../../components/Spinner";
import SnackbarBaseline from "../../components/SnackbarBaseline";
import ErrorDisplay from "../../components/ErrorDisplay";
import EmptyState from "../../components/EmptyState";
import LoadingState from "../../components/LoadingState";
import useAccountFetch from "../../hooks/useAccountFetch";
import useAccountInsert from "../../hooks/useAccountInsert";
import useAccountDelete from "../../hooks/useAccountDelete";
import useAccountDeactivate from "../../hooks/useAccountDeactivate";
import useTotalsFetch from "../../hooks/useTotalsFetch";
import { useSmallBalanceFetch } from "../../hooks/useSmallBalance";
import { isAtOrBelowSmallBalance } from "../../utils/smallBalance";
import Account, { TaxBucket } from "../../model/Account";
import { AccountType } from "../../model/AccountType";
import {
  ALL_ACCOUNT_TYPES,
  isAssetAccount,
  isLiabilityAccount,
  isCreditCardAccount,
  isInvestmentAccount,
  supportsCreditLimit,
  formatAccountTypeLabel,
} from "../../model/AccountTypeUtils";
import useAccountUpdate from "../../hooks/useAccountUpdate";
import useValidationAmountInsert from "../../hooks/useValidationAmountInsert";
import ValidationAmount from "../../model/ValidationAmount";
import {
  currencyFormat,
  noNaN,
  formatDateTimeForDisplay,
} from "../../components/Common";
import FinanceLayout from "../../layouts/FinanceLayout";
import ConfirmDialog from "../../components/ConfirmDialog";
import FormDialog from "../../components/FormDialog";
import TotalsBreakdownModal, {
  BreakdownRow,
} from "../../components/TotalsBreakdownModal";
import PageHeader from "../../components/PageHeader";
import ActionBar from "../../components/ActionBar";
import DataGridBase from "../../components/DataGridBase";
import SummaryBar from "../../components/SummaryBar";
import StatCard from "../../components/StatCard";
import SearchFilterBar from "../../components/SearchFilterBar";
import ViewToggle from "../../components/ViewToggle";
import AccountCard from "../../components/AccountCard";
import StatCardSkeleton from "../../components/StatCardSkeleton";
import AccountCardSkeleton from "../../components/AccountCardSkeleton";
import { useAuth } from "../../components/AuthProvider";
import { modalTitles, modalBodies } from "../../utils/modalMessages";
import { z } from "zod";
import { nthBusinessDayOfMonth } from "../../utils/billingDates";

function computeCurrentDueDate(account: Account): Date | null {
  if (!isCreditCardAccount(account.accountType)) return null;

  const {
    billingStatementCloseDay,
    billingStatementCloseBusinessDay,
    billingDueDaySameMonth,
    billingDueDayNextMonth,
    billingGracePeriodDays,
    billingCycleWeekendShift,
  } = account;

  if (!billingStatementCloseDay && !billingStatementCloseBusinessDay)
    return null;
  if (
    !billingDueDaySameMonth &&
    !billingDueDayNextMonth &&
    !billingGracePeriodDays
  )
    return null;

  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();

  let closeYear = year;
  let closeMonth = month;
  const thisMonthCloseDay = billingStatementCloseBusinessDay
    ? nthBusinessDayOfMonth(
        year,
        month,
        billingStatementCloseBusinessDay,
      ).getDate()
    : billingStatementCloseDay!;
  if (day < thisMonthCloseDay) {
    closeMonth = month - 1;
    if (closeMonth < 0) {
      closeMonth = 11;
      closeYear = year - 1;
    }
  }

  function applyWeekendShift(d: Date): Date {
    if (!billingCycleWeekendShift) return d;
    const shift = billingCycleWeekendShift.toLowerCase();
    const dow = d.getDay();
    if (dow === 6) {
      if (shift === "back" || shift === "back_sat_only")
        d.setDate(d.getDate() - 1);
      else if (shift === "forward" || shift === "forward_sat_only")
        d.setDate(d.getDate() + 2);
    } else if (dow === 0) {
      if (shift === "back" || shift === "back_sun_only")
        d.setDate(d.getDate() - 2);
      else if (shift === "forward" || shift === "forward_sun_only")
        d.setDate(d.getDate() + 1);
    }
    return d;
  }

  function buildDueDate(cYear: number, cMonth: number): Date {
    if (billingGracePeriodDays) {
      const closeDate = billingStatementCloseBusinessDay
        ? nthBusinessDayOfMonth(cYear, cMonth, billingStatementCloseBusinessDay)
        : applyWeekendShift(new Date(cYear, cMonth, billingStatementCloseDay!));
      closeDate.setDate(closeDate.getDate() + billingGracePeriodDays);
      return closeDate;
    } else if (billingDueDaySameMonth) {
      return new Date(cYear, cMonth, billingDueDaySameMonth);
    } else {
      let dMonth = cMonth + 1;
      let dYear = cYear;
      if (dMonth > 11) {
        dMonth = 0;
        dYear = cYear + 1;
      }
      return new Date(dYear, dMonth, billingDueDayNextMonth!);
    }
  }

  let dueDate = buildDueDate(closeYear, closeMonth);
  if (dueDate < today) {
    let nextCloseMonth = closeMonth + 1;
    let nextCloseYear = closeYear;
    if (nextCloseMonth > 11) {
      nextCloseMonth = 0;
      nextCloseYear = closeYear + 1;
    }
    dueDate = buildDueDate(nextCloseYear, nextCloseMonth);
  }

  return dueDate;
}

const AccountCacheSchema = z.object({
  accountNameOwner: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  accountType: z.enum([
    "debit",
    "credit",
    "checking",
    "savings",
    "credit_card",
    "certificate",
    "money_market",
    "brokerage",
    "retirement_401k",
    "retirement_ira",
    "retirement_roth",
    "pension",
    "hsa",
    "fsa",
    "medical_savings",
    "mortgage",
    "auto_loan",
    "student_loan",
    "personal_loan",
    "line_of_credit",
    "utility",
    "prepaid",
    "gift_card",
    "business_checking",
    "business_savings",
    "business_credit",
    "cash",
    "escrow",
    "trust",
  ] as const),
  moniker: z.string().regex(/^[a-zA-Z0-9]+$/),
  taxBucket: z.enum(["pretax", "taxable", "roth"]).optional(),
  creditLimit: z.number().min(0).optional(),
});

const ACCOUNTS_CACHE_ENABLED_KEY = "finance_cache_enabled_accounts";
const ACCOUNTS_CACHE_DATA_KEY = "finance_cached_data_accounts";

export default function Accounts() {
  const [message, setMessage] = useState("");
  const [showSnackbar, setShowSnackbar] = useState(false);
  const [showSpinner, setShowSpinner] = useState(true);
  const [showModelAdd, setShowModelAdd] = useState(false);
  const [cacheEnabled, setCacheEnabled] = useState<boolean>(false);
  const [showModelDelete, setShowModelDelete] = useState(false);
  const [showModelDeactivate, setShowModelDeactivate] = useState(false);
  const [accountData, setAccountData] = useState<Account | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [validatingAccountId, setValidatingAccountId] = useState<number | null>(
    null,
  );
  const [formErrors, setFormErrors] = useState<{
    accountNameOwner?: string;
    accountType?: string;
    moniker?: string;
  }>({});
  const [paginationModel, setPaginationModel] = useState({
    pageSize: 50,
    page: 0,
  });
  const [smallBalancePaginationModel, setSmallBalancePaginationModel] =
    useState({
      pageSize: 25,
      page: 0,
    });

  // Search and filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [activeFilters, setActiveFilters] = useState<{
    accountType: "all" | "asset" | "liability";
    activeStatus: "all" | "active" | "inactive";
    balanceStatus:
      | "all"
      | "hasActivity"
      | "hasOutstanding"
      | "hasFuture"
      | "hasCleared"
      | "zeroBalance";
    accountNamePattern: "all" | "checking" | "banking" | "investments";
  }>({
    accountType: "all",
    activeStatus: "all",
    balanceStatus: "all",
    accountNamePattern: "all",
  });
  const [viewMode, setViewMode] = useState<"grid" | "table">("table");
  const [breakdownField, setBreakdownField] = useState<
    "totals" | "cleared" | "outstanding" | "future" | null
  >(null);

  const {
    data: fetchedAccounts,
    isSuccess: isSuccessAccounts,
    isFetching: isFetchingAccounts,
    error: errorAccounts,
    refetch: refetchAccounts,
  } = useAccountFetch();
  const {
    data: fetchedTotals,
    isSuccess: isSuccessTotals,
    isFetching: isFetchingTotals,
    error: errorTotals,
    refetch: refetchTotals,
  } = useTotalsFetch();
  const { mutateAsync: insertValidationAmount } = useValidationAmountInsert();

  const breakdownRows: BreakdownRow[] = useMemo(() => {
    if (!fetchedAccounts || !breakdownField) return [];
    return fetchedAccounts
      .map((account) => ({
        accountNameOwner: account.accountNameOwner,
        amount:
          breakdownField === "totals"
            ? noNaN(account.cleared) +
              noNaN(account.outstanding) +
              noNaN(account.future)
            : noNaN(account[breakdownField]),
      }))
      .filter((row) => row.amount !== 0)
      .sort((a, b) => b.amount - a.amount);
  }, [fetchedAccounts, breakdownField]);

  const breakdownConfig: Record<
    "totals" | "cleared" | "outstanding" | "future",
    { title: string; total: number }
  > = {
    totals: {
      title: "Total Breakdown",
      total: noNaN(fetchedTotals?.totals ?? 0),
    },
    cleared: {
      title: "Cleared Breakdown",
      total: noNaN(fetchedTotals?.totalsCleared ?? 0),
    },
    outstanding: {
      title: "Outstanding Breakdown",
      total: noNaN(fetchedTotals?.totalsOutstanding ?? 0),
    },
    future: {
      title: "Future Breakdown",
      total: noNaN(fetchedTotals?.totalsFuture ?? 0),
    },
  };

  const { mutateAsync: insertAccount } = useAccountInsert();
  const { mutateAsync: updateAccount } = useAccountUpdate();
  const { mutateAsync: deleteAccount } = useAccountDelete();
  const { mutateAsync: deactivateAccount } = useAccountDeactivate();

  const accountTypeOptions = ALL_ACCOUNT_TYPES;
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [loading, isAuthenticated, router]);

  useEffect(() => {
    if (
      isFetchingAccounts ||
      isFetchingTotals ||
      loading ||
      (!loading && !isAuthenticated)
    ) {
      setShowSpinner(true);
      return;
    }
    if (isSuccessAccounts && isSuccessTotals) {
      setShowSpinner(false);
    }
  }, [
    isSuccessAccounts,
    isSuccessTotals,
    isFetchingAccounts,
    isFetchingTotals,
    loading,
    isAuthenticated,
  ]);

  useEffect(() => {
    setCacheEnabled(
      localStorage.getItem(ACCOUNTS_CACHE_ENABLED_KEY) === "true",
    );
  }, []);

  // Load view preference from localStorage
  useEffect(() => {
    const savedView = localStorage.getItem("finance-accounts-view");
    if (savedView === "grid" || savedView === "table") {
      setViewMode(savedView);
    }
  }, []);

  // Save view preference to localStorage
  useEffect(() => {
    localStorage.setItem("finance-accounts-view", viewMode);
  }, [viewMode]);

  // The "Payment Required" quick filter (see SearchFilterBar's quickFilters)
  // always sets this exact combination. Utility accounts (e.g. electric, gas,
  // water) never carry a "liability" accountType, but bills for them still
  // require payment, so they must always show up under this preset
  // regardless of any other criteria.
  const isPaymentRequiredPreset =
    activeFilters.accountType === "liability" &&
    activeFilters.activeStatus === "active" &&
    activeFilters.balanceStatus === "hasActivity" &&
    activeFilters.accountNamePattern === "all";

  // Filter accounts based on search and filters
  const filteredAccounts = useMemo(() => {
    if (!fetchedAccounts) return [];

    return fetchedAccounts.filter((account) => {
      if (isPaymentRequiredPreset && account.accountType === "utility") {
        return true;
      }

      // Search filter
      const matchesSearch =
        searchTerm === "" ||
        account.accountNameOwner
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        account.moniker?.toLowerCase().includes(searchTerm.toLowerCase());

      // Account type filter
      const matchesType =
        activeFilters.accountType === "all" ||
        (activeFilters.accountType === "asset" &&
          isAssetAccount(account.accountType)) ||
        (activeFilters.accountType === "liability" &&
          isLiabilityAccount(account.accountType));

      // Active status filter
      const matchesStatus =
        activeFilters.activeStatus === "all" ||
        (activeFilters.activeStatus === "active"
          ? account.activeStatus
          : !account.activeStatus);

      // Balance status filter
      const matchesBalance =
        activeFilters.balanceStatus === "all" ||
        (activeFilters.balanceStatus === "hasActivity" &&
          (account.outstanding > 0 ||
            account.future > 0 ||
            account.cleared > 0)) ||
        (activeFilters.balanceStatus === "hasOutstanding" &&
          account.outstanding > 0) ||
        (activeFilters.balanceStatus === "hasFuture" && account.future > 0) ||
        (activeFilters.balanceStatus === "hasCleared" && account.cleared > 0) ||
        (activeFilters.balanceStatus === "zeroBalance" &&
          account.outstanding === 0 &&
          account.future === 0 &&
          account.cleared === 0);

      // Account name pattern filter
      const matchesAccountNamePattern =
        activeFilters.accountNamePattern === "all" ||
        (activeFilters.accountNamePattern === "checking" &&
          account.accountNameOwner.toLowerCase().includes("checking")) ||
        (activeFilters.accountNamePattern === "banking" &&
          (account.accountNameOwner.toLowerCase().includes("checking") ||
            account.accountNameOwner.toLowerCase().includes("savings") ||
            account.accountNameOwner.toLowerCase().includes("mmarket"))) ||
        (activeFilters.accountNamePattern === "investments" &&
          (isInvestmentAccount(account.accountType) ||
            account.accountNameOwner.toLowerCase().includes("hsa") ||
            account.accountNameOwner.toLowerCase().includes("brokerage") ||
            account.accountNameOwner.toLowerCase().includes("pension") ||
            account.accountNameOwner.toLowerCase().includes("401k") ||
            account.accountNameOwner.toLowerCase().includes("ira") ||
            account.accountNameOwner.toLowerCase().includes("roth") ||
            account.accountNameOwner.toLowerCase().includes("alight") ||
            account.accountNameOwner.toLowerCase().includes("mercer") ||
            account.accountNameOwner.toLowerCase().includes("wex")));

      return (
        matchesSearch &&
        matchesType &&
        matchesStatus &&
        matchesBalance &&
        matchesAccountNamePattern
      );
    });
  }, [fetchedAccounts, searchTerm, activeFilters]);

  const { data: smallBalances } = useSmallBalanceFetch();

  // Under the Payment Required preset, accounts whose balance (cleared +
  // outstanding) is at or below their active t_small_balance amount move to a
  // separate "At Small Balance" section; everything else stays in the main one.
  const { paymentRequiredAccounts, smallBalanceAccounts } = useMemo(() => {
    const visible = filteredAccounts.filter((row) => row != null);
    if (!isPaymentRequiredPreset || !smallBalances?.length) {
      return { paymentRequiredAccounts: visible, smallBalanceAccounts: [] };
    }
    const amountByAccountId = new Map<number, number>();
    for (const row of smallBalances) {
      if (row.activeStatus) amountByAccountId.set(row.accountId, row.amount);
    }
    const main: Account[] = [];
    const small: Account[] = [];
    for (const account of visible) {
      const amount =
        account.accountId != null
          ? amountByAccountId.get(account.accountId)
          : undefined;
      if (
        amount != null &&
        isAtOrBelowSmallBalance(
          account.cleared ?? 0,
          account.outstanding ?? 0,
          amount,
        )
      ) {
        small.push(account);
      } else {
        main.push(account);
      }
    }
    return { paymentRequiredAccounts: main, smallBalanceAccounts: small };
  }, [filteredAccounts, isPaymentRequiredPreset, smallBalances]);

  const handleClearFilters = () => {
    setSearchTerm("");
    setActiveFilters({
      accountType: "all",
      activeStatus: "all",
      balanceStatus: "all",
      accountNamePattern: "all",
    });
  };

  const handleDeleteRow = async () => {
    if (selectedAccount) {
      try {
        await deleteAccount({ oldRow: selectedAccount });
        setMessage("Account deleted successfully.");
        setShowSnackbar(true);
      } catch (error) {
        handleError(
          error,
          `Delete Account error: ${getErrorMessage(error)}`,
          false,
        );
      } finally {
        setShowModelDelete(false);
        setSelectedAccount(null);
      }
    }
  };

  const handleDeactivateRow = async () => {
    if (selectedAccount) {
      try {
        await deactivateAccount({ oldRow: selectedAccount });
        setMessage(
          "Account and all associated transactions deactivated successfully.",
        );
        setShowSnackbar(true);
      } catch (error) {
        handleError(
          error,
          `Deactivate Account error: ${getErrorMessage(error)}`,
          false,
        );
      } finally {
        setShowModelDeactivate(false);
        setSelectedAccount(null);
      }
    }
  };

  const handleValidateAccount = async (account: Account) => {
    if (!account?.accountId) {
      handleError(
        new Error("Account id missing"),
        `Validate ${account?.accountNameOwner ?? "account"}`,
        false,
      );
      return;
    }
    if (validatingAccountId !== null) return;

    const roundedAmount = Math.round(noNaN(account.cleared) * 100) / 100;
    const payload: ValidationAmount = {
      validationId: 0,
      accountId: account.accountId,
      activeStatus: true,
      amount: roundedAmount,
      transactionState: "cleared",
      validationDate: new Date(),
    };

    setValidatingAccountId(account.accountId);
    try {
      await insertValidationAmount({
        accountNameOwner: account.accountNameOwner,
        payload,
      });
      await refetchAccounts();
      setMessage(
        `Validated ${account.accountNameOwner} at ${currencyFormat(roundedAmount)}`,
      );
      setShowSnackbar(true);
    } catch (error) {
      handleError(
        error,
        `Insert ValidationAmount failure for ${account.accountNameOwner}`,
        false,
      );
    } finally {
      setValidatingAccountId(null);
    }
  };

  const handleSnackbarClose = () => {
    setShowSnackbar(false);
  };

  const handleError = (
    error: unknown,
    moduleName: string,
    throwIt: boolean,
  ) => {
    const errorMessage = `${moduleName}: ${getErrorMessage(error)}`;

    setMessage(errorMessage);
    setShowSnackbar(true);

    console.error(errorMessage);

    if (throwIt) throw error;
  };

  const handleAddRow = async (newData: Account) => {
    // Basic required field validation
    const errs: {
      accountNameOwner?: string;
      accountType?: string;
      moniker?: string;
    } = {};
    if (!newData?.accountNameOwner || newData.accountNameOwner.trim() === "") {
      errs.accountNameOwner = "Account name is required";
    } else if (!/^[a-zA-Z0-9_-]+$/.test(newData.accountNameOwner)) {
      errs.accountNameOwner =
        "Account name can only contain letters, numbers, underscores, or hyphens";
    }
    if (!newData?.accountType || String(newData.accountType).trim() === "") {
      errs.accountType = "Account type is required";
    } else {
      const typeNorm = String(newData.accountType).toLowerCase();
      if (!accountTypeOptions.includes(typeNorm as AccountType)) {
        errs.accountType = "Invalid account type";
      }
    }

    // Moniker: required and alphanumeric only
    const moniker = newData?.moniker || "";
    if (!moniker || moniker.trim() === "") {
      errs.moniker = "Moniker is required";
    } else if (!/^[a-zA-Z0-9]+$/.test(moniker)) {
      errs.moniker = "Moniker can only contain letters and numbers";
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    try {
      await insertAccount({ payload: newData });
      if (cacheEnabled && typeof window !== "undefined") {
        localStorage.setItem(ACCOUNTS_CACHE_DATA_KEY, JSON.stringify(newData));
      }
      setShowModelAdd(false);
      setMessage("Account inserted successfully.");
      setShowSnackbar(true);
    } catch (error) {
      handleError(error, `Add Account ${getErrorMessage(error)}`, false);
      if (
        !navigator.onLine ||
        (getErrorMessage(error) &&
          getErrorMessage(error).includes("Failed to fetch"))
      ) {
      }
    }
  };

  const handleOpenAddModal = () => {
    if (cacheEnabled && typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(ACCOUNTS_CACHE_DATA_KEY);
        if (stored) {
          const parsed = AccountCacheSchema.safeParse(JSON.parse(stored));
          setAccountData(parsed.success ? (parsed.data as Account) : null);
        } else {
          setAccountData(null);
        }
      } catch {
        setAccountData(null);
      }
    } else {
      setAccountData(null);
    }
    setFormErrors({});
    setShowModelAdd(true);
  };

  const columns: GridColDef[] = [
    {
      field: "accountNameOwner",
      headerName: "Account",
      width: 250,
      editable: true,
      renderCell: (params) => {
        return (
          <Link
            component={NextLink}
            href={`/finance/transactions/${params.row.accountNameOwner}`}
          >
            {params.value}
          </Link>
        );
      },
    },
    {
      field: "accountType",
      headerName: "Type",
      width: 150,
      editable: true,
      type: "singleSelect",
      valueOptions: ALL_ACCOUNT_TYPES.map((type) => ({
        value: type,
        label: formatAccountTypeLabel(type),
      })),
      renderCell: (params) => formatAccountTypeLabel(params.value as string),
    },
    { field: "moniker", headerName: "Moniker", width: 150, editable: true },
    {
      field: "future",
      headerName: "Future",
      width: 150,
      headerAlign: "right",
      align: "right",
      renderCell: (params) =>
        params.value?.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        }),
    },
    {
      field: "outstanding",
      headerName: "Outstanding",
      width: 150,
      headerAlign: "right",
      align: "right",
      renderCell: (params) =>
        params.value?.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        }),
    },
    {
      field: "cleared",
      headerName: "Cleared",
      width: 150,
      headerAlign: "right",
      align: "right",
      renderCell: (params) =>
        params.value?.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        }),
    },
    {
      field: "activeStatus",
      headerName: "Active",
      width: 75,
      editable: true,
    },
    {
      field: "validationDate",
      headerName: "Validation Date",
      width: 150,
      headerAlign: "left",
      align: "left",
      renderCell: (params) => {
        const val = params.row.validationDate;
        const ms =
          val && typeof val === "number" && val < 1e10 ? val * 1000 : val;
        // validationDate is an instant; show it in the viewer's local timezone
        const label = val
          ? new Date(ms).toLocaleDateString("en-US")
          : "Validate";
        const isValidating = validatingAccountId === params.row.accountId;
        return (
          <Tooltip
            title={`Validate cleared amount ${currencyFormat(noNaN(params.row.cleared))}`}
          >
            <Link
              component="button"
              type="button"
              aria-label={`Validate ${params.row.accountNameOwner}`}
              disabled={validatingAccountId !== null}
              onClick={(e) => {
                e.stopPropagation();
                handleValidateAccount(params.row as Account);
              }}
              sx={{ verticalAlign: "baseline" }}
            >
              {isValidating ? "Validating..." : label}
            </Link>
          </Tooltip>
        );
      },
    },
    {
      field: "currentDueDate",
      headerName: "Due Date",
      width: 150,
      sortable: false,
      headerAlign: "left",
      align: "left",
      renderCell: (params) => {
        const dueDate = computeCurrentDueDate(params.row as Account);
        return dueDate ? dueDate.toLocaleDateString("en-US") : "";
      },
    },
    {
      field: "taxBucket",
      headerName: "Tax Bucket",
      width: 120,
      editable: true,
      type: "singleSelect",
      valueOptions: [
        { value: "pretax", label: "Pre-tax" },
        { value: "taxable", label: "Taxable" },
        { value: "roth", label: "Roth" },
      ],
      valueGetter: (value: string | null | undefined) => value ?? "",
      renderCell: (params) => {
        switch (params.value) {
          case "pretax":
            return "Pre-tax";
          case "roth":
            return "Roth";
          case "taxable":
            return "Taxable";
          default:
            return "";
        }
      },
    },
    {
      field: "creditLimit",
      headerName: "Limit",
      width: 110,
      type: "number",
      editable: true,
      headerAlign: "right",
      align: "right",
      renderCell: (params) =>
        supportsCreditLimit(params.row.accountType) && params.value != null
          ? Number(params.value).toLocaleString("en-US", {
              style: "currency",
              currency: "USD",
            })
          : "",
    },
    {
      field: "",
      headerName: "Actions",
      width: 150,
      renderCell: (params) => (
        <Box>
          <Tooltip
            title={
              params.row.activeStatus
                ? "Deactivate this account"
                : "Account is already inactive"
            }
          >
            <span>
              <IconButton
                aria-label="Deactivate this account"
                onClick={() => {
                  setSelectedAccount(params.row);
                  setShowModelDeactivate(true);
                }}
                disabled={!params.row.activeStatus}
              >
                <BlockIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Delete this row">
            <IconButton
              aria-label="Delete this row"
              onClick={() => {
                setSelectedAccount(params.row);
                setShowModelDelete(true);
              }}
              sx={{ ml: 0.5 }}
            >
              <DeleteIcon />
            </IconButton>
          </Tooltip>
        </Box>
      ),
    },
  ];

  // Handle error states first
  const renderAccountSection = (
    rows: Account[],
    pagination: { pageSize: number; page: number },
    onPaginationChange: (model: { pageSize: number; page: number }) => void,
  ) =>
    viewMode === "table" ? (
      <DataGridBase
        rows={rows}
        columns={columns}
        getRowId={(row: Account) => row.accountId ?? row.accountNameOwner}
        paginationModel={pagination}
        onPaginationModelChange={onPaginationChange}
        pageSizeOptions={[25, 50, 100]}
        checkboxSelection={false}
        rowSelection={false}
        isCellEditable={(params) =>
          params.field !== "creditLimit" ||
          supportsCreditLimit(params.row.accountType)
        }
        processRowUpdate={async (
          newRow: Account,
          oldRow: Account,
        ): Promise<Account> => {
          if (JSON.stringify(newRow) === JSON.stringify(oldRow)) {
            return oldRow;
          }
          try {
            await updateAccount({
              newRow: newRow,
              oldRow: oldRow,
            });
            setMessage("Account updated successfully.");
            setShowSnackbar(true);
            return { ...newRow };
          } catch (error: unknown) {
            handleError(error, "Update Account", false);
            return oldRow;
          }
        }}
      />
    ) : (
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, 1fr)",
            md: "repeat(3, 1fr)",
          },
          gap: 3,
          width: "100%",
          maxWidth: "1400px",
        }}
      >
        {rows.map((account, index) => (
          <Grow
            key={account.accountId ?? account.accountNameOwner}
            in={true}
            timeout={600 + index * 100}
            style={{ transformOrigin: "0 0 0" }}
          >
            <Box>
              <AccountCard
                account={account}
                onEdit={(account) => {
                  setAccountData(account);
                  setShowModelAdd(true);
                }}
                onDelete={(account) => {
                  setSelectedAccount(account);
                  setShowModelDelete(true);
                }}
              />
            </Box>
          </Grow>
        ))}
      </Box>
    );

  if (errorAccounts || errorTotals) {
    return (
      <>
        <PageHeader
          title="Account Overview"
          subtitle="View all accounts with current balances and financial status at a glance"
        />
        <ErrorDisplay
          error={errorAccounts || errorTotals}
          variant="card"
          showRetry={true}
          onRetry={() => {
            if (errorAccounts) refetchAccounts();
            if (errorTotals) refetchTotals();
          }}
        />
      </>
    );
  }

  return (
    <div>
      <>
        <PageHeader
          title="Account Overview"
          subtitle="View all accounts with current balances and financial status at a glance"
          actions={
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => handleOpenAddModal()}
              sx={{ backgroundColor: "primary.main" }}
            >
              Add Account
            </Button>
          }
        />
        {showSpinner ? (
          <div>
            {/* Loading Skeletons */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  md: "repeat(4, 1fr)",
                },
                gap: 2,
                mb: 3,
              }}
            >
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </Box>

            {/* Loading skeleton for accounts grid */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  md: "repeat(3, 1fr)",
                },
                gap: 3,
                maxWidth: "1400px",
                mx: "auto",
              }}
            >
              <AccountCardSkeleton />
              <AccountCardSkeleton />
              <AccountCardSkeleton />
              <AccountCardSkeleton />
              <AccountCardSkeleton />
              <AccountCardSkeleton />
            </Box>
          </div>
        ) : (
          <div>
            {/* Search and Filter Bar - Now includes Quick Filters */}
            <Fade in={true} timeout={500}>
              <Box>
                <SearchFilterBar
                  searchTerm={searchTerm}
                  onSearchChange={setSearchTerm}
                  activeFilters={activeFilters}
                  onFilterChange={setActiveFilters}
                  onClearFilters={handleClearFilters}
                  resultCount={filteredAccounts.length}
                  totalCount={fetchedAccounts?.length || 0}
                />
              </Box>
            </Fade>

            {/* View Toggle and Result Count */}
            <Fade in={true} timeout={600}>
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  mb: 3,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  {/* Placeholder for additional info */}
                </Typography>
                <ViewToggle view={viewMode} onChange={setViewMode} />
              </Box>
            </Fade>

            {/* Summary Stats Cards with stagger animation */}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  md: "repeat(4, 1fr)",
                },
                gap: 2,
                mb: 3,
              }}
            >
              <Grow
                in={true}
                timeout={700}
                style={{ transformOrigin: "0 0 0" }}
              >
                <Box>
                  <StatCard
                    icon={<AccountBalanceIcon />}
                    label="Total"
                    value={currencyFormat(noNaN(fetchedTotals?.totals ?? 0))}
                    color="primary"
                    onClick={() => setBreakdownField("totals")}
                  />
                </Box>
              </Grow>
              <Grow
                in={true}
                timeout={800}
                style={{ transformOrigin: "0 0 0" }}
              >
                <Box>
                  <StatCard
                    icon={<CheckCircleIcon />}
                    label="Cleared"
                    value={currencyFormat(
                      noNaN(fetchedTotals?.totalsCleared ?? 0),
                    )}
                    color="success"
                    highlighted={
                      activeFilters.balanceStatus === "hasCleared" ||
                      activeFilters.balanceStatus === "hasActivity"
                    }
                    onClick={() => setBreakdownField("cleared")}
                  />
                </Box>
              </Grow>
              <Grow
                in={true}
                timeout={900}
                style={{ transformOrigin: "0 0 0" }}
              >
                <Box>
                  <StatCard
                    icon={<AccessTimeIcon />}
                    label="Outstanding"
                    value={currencyFormat(
                      noNaN(fetchedTotals?.totalsOutstanding ?? 0),
                    )}
                    color="warning"
                    highlighted={
                      activeFilters.balanceStatus === "hasOutstanding" ||
                      activeFilters.balanceStatus === "hasActivity"
                    }
                    onClick={() => setBreakdownField("outstanding")}
                  />
                </Box>
              </Grow>
              <Grow
                in={true}
                timeout={1000}
                style={{ transformOrigin: "0 0 0" }}
              >
                <Box>
                  <StatCard
                    icon={<EventNoteIcon />}
                    label="Future"
                    value={currencyFormat(
                      noNaN(fetchedTotals?.totalsFuture ?? 0),
                    )}
                    color="info"
                    highlighted={
                      activeFilters.balanceStatus === "hasFuture" ||
                      activeFilters.balanceStatus === "hasActivity"
                    }
                    onClick={() => setBreakdownField("future")}
                  />
                </Box>
              </Grow>
            </Box>

            {/* Data Grid / Grid View */}
            <Box sx={{ display: "flex", justifyContent: "center" }}>
              <Box
                sx={{
                  width: viewMode === "grid" ? "100%" : "fit-content",
                  // Keep a wide grid inside the viewport so it scrolls instead of
                  // overflowing past the left edge of the centered container.
                  maxWidth: "100%",
                  minWidth: 0,
                }}
              >
                {filteredAccounts && filteredAccounts.length > 0 ? (
                  <>
                    {smallBalanceAccounts.length > 0 && (
                      <Typography
                        variant="h6"
                        sx={{ mb: 1, fontWeight: 600 }}
                        data-testid="payment-required-section-title"
                      >
                        Payment Required ({paymentRequiredAccounts.length})
                      </Typography>
                    )}
                    {paymentRequiredAccounts.length > 0 ? (
                      renderAccountSection(
                        paymentRequiredAccounts,
                        paginationModel,
                        setPaginationModel,
                      )
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        No accounts above their small balance.
                      </Typography>
                    )}
                    {smallBalanceAccounts.length > 0 && (
                      <Box sx={{ mt: 4 }} data-testid="small-balance-section">
                        <Typography
                          variant="h6"
                          sx={{ mb: 1, fontWeight: 600 }}
                        >
                          At Small Balance ({smallBalanceAccounts.length})
                        </Typography>
                        {renderAccountSection(
                          smallBalanceAccounts,
                          smallBalancePaginationModel,
                          setSmallBalancePaginationModel,
                        )}
                      </Box>
                    )}
                  </>
                ) : (
                  <EmptyState
                    title={
                      searchTerm ||
                      activeFilters.accountType !== "all" ||
                      activeFilters.activeStatus !== "all" ||
                      activeFilters.balanceStatus !== "all" ||
                      activeFilters.accountNamePattern !== "all"
                        ? "No Matching Accounts"
                        : "No Accounts Found"
                    }
                    message={
                      searchTerm ||
                      activeFilters.accountType !== "all" ||
                      activeFilters.activeStatus !== "all" ||
                      activeFilters.balanceStatus !== "all" ||
                      activeFilters.accountNamePattern !== "all"
                        ? "No accounts match your current filters. Try adjusting your search or filters."
                        : "You haven't created any accounts yet. Get started by adding your first account."
                    }
                    dataType="accounts"
                    variant="create"
                    actionLabel={
                      searchTerm ||
                      activeFilters.accountType !== "all" ||
                      activeFilters.activeStatus !== "all" ||
                      activeFilters.balanceStatus !== "all" ||
                      activeFilters.accountNamePattern !== "all"
                        ? "Clear Filters"
                        : "Add Account"
                    }
                    onAction={() => {
                      if (
                        searchTerm ||
                        activeFilters.accountType !== "all" ||
                        activeFilters.activeStatus !== "all" ||
                        activeFilters.balanceStatus !== "all" ||
                        activeFilters.accountNamePattern !== "all"
                      ) {
                        handleClearFilters();
                      } else {
                        setShowModelAdd(true);
                      }
                    }}
                    onRefresh={() => {
                      refetchAccounts();
                      refetchTotals();
                    }}
                  />
                )}
              </Box>
            </Box>
            <div>
              <SnackbarBaseline
                message={message}
                state={showSnackbar}
                handleSnackbarClose={handleSnackbarClose}
              />
            </div>
          </div>
        )}
        <ConfirmDialog
          open={showModelDelete}
          onClose={() => setShowModelDelete(false)}
          onConfirm={handleDeleteRow}
          title={modalTitles.confirmDeletion}
          message={modalBodies.confirmDeletion(
            "account",
            selectedAccount?.accountNameOwner ?? "",
          )}
          confirmText="Delete"
          cancelText="Cancel"
        />

        <ConfirmDialog
          open={showModelDeactivate}
          onClose={() => setShowModelDeactivate(false)}
          onConfirm={handleDeactivateRow}
          title="Confirm Deactivation"
          message={`Are you sure you want to deactivate "${selectedAccount?.accountNameOwner ?? ""}"? This will mark it as inactive.`}
          confirmText="Deactivate"
          cancelText="Cancel"
        />

        <FormDialog
          open={showModelAdd}
          onClose={() => setShowModelAdd(false)}
          onSubmit={() =>
            handleAddRow({
              ...(accountData as Account),
              accountNameOwner: accountData?.accountNameOwner || "",
              accountType: (accountData?.accountType as any) || "",
              validationDate: new Date(0),
            } as Account)
          }
          title={modalTitles.addNew("account")}
          submitText="Add"
        >
          <TextField
            label="Account"
            fullWidth
            margin="normal"
            value={accountData?.accountNameOwner || ""}
            error={!!formErrors.accountNameOwner}
            helperText={formErrors.accountNameOwner}
            onChange={(e) =>
              setAccountData((prev) =>
                prev
                  ? {
                      ...prev,
                      accountNameOwner: e.target.value,
                    }
                  : null,
              )
            }
          />
          <Autocomplete
            options={accountTypeOptions}
            groupBy={(option) =>
              isAssetAccount(option)
                ? "Asset"
                : isLiabilityAccount(option)
                  ? "Liability"
                  : "Other"
            }
            getOptionLabel={(option) => formatAccountTypeLabel(option)}
            value={accountData?.accountType || null}
            onChange={(event, newValue) =>
              setAccountData((prev: Account) => ({
                ...prev,
                accountType: (newValue || "") as AccountType,
                creditLimit: supportsCreditLimit(newValue || "")
                  ? prev?.creditLimit
                  : undefined,
              }))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label="Account Type"
                fullWidth
                margin="normal"
                error={!!formErrors.accountType}
                helperText={formErrors.accountType}
              />
            )}
          />
          <Autocomplete
            options={["pretax", "taxable", "roth"]}
            value={accountData?.taxBucket || null}
            onChange={(event, newValue) =>
              setAccountData((prev: Account) => ({
                ...prev,
                taxBucket: (newValue || undefined) as TaxBucket | undefined,
              }))
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label="Tax Bucket"
                fullWidth
                margin="normal"
              />
            )}
          />
          <TextField
            label="Moniker"
            fullWidth
            margin="normal"
            value={accountData?.moniker || ""}
            error={!!formErrors.moniker}
            helperText={formErrors.moniker}
            onChange={(e) =>
              setAccountData((prev: Account) => ({
                ...prev,
                moniker: e.target.value,
              }))
            }
          />
          {accountData?.accountType &&
            supportsCreditLimit(accountData.accountType) && (
              <TextField
                label="Credit Limit"
                type="number"
                fullWidth
                margin="normal"
                slotProps={{ htmlInput: { min: 0, step: "0.01" } }}
                value={accountData?.creditLimit ?? ""}
                onChange={(e) =>
                  setAccountData((prev: Account) => ({
                    ...prev,
                    creditLimit:
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                  }))
                }
              />
            )}
          <Box sx={{ mt: 2 }}>
            <FormControlLabel
              control={
                <Checkbox
                  checked={cacheEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCacheEnabled(checked);
                    if (typeof window !== "undefined") {
                      localStorage.setItem(
                        ACCOUNTS_CACHE_ENABLED_KEY,
                        String(checked),
                      );
                      if (!checked) {
                        localStorage.removeItem(ACCOUNTS_CACHE_DATA_KEY);
                      }
                    }
                  }}
                  size="small"
                />
              }
              label="Remember field data"
            />
          </Box>
        </FormDialog>

        <TotalsBreakdownModal
          open={breakdownField !== null}
          onClose={() => setBreakdownField(null)}
          title={breakdownField ? breakdownConfig[breakdownField].title : ""}
          rows={breakdownRows}
          total={breakdownField ? breakdownConfig[breakdownField].total : 0}
        />
      </>
    </div>
  );
}
