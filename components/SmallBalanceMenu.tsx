"use client";

import React, { useMemo, useState } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";

import Payment from "../model/Payment";
import Transaction from "../model/Transaction";
import { AccountType } from "../model/AccountType";
import { ReoccurringType } from "../model/ReoccurringType";
import { TransactionState } from "../model/TransactionState";
import { TransactionType } from "../model/TransactionType";
import useTransactionInsert from "../hooks/useTransactionInsert";
import usePaymentInsert from "../hooks/usePaymentInsert";
import {
  useSmallBalanceFetch,
  useSmallBalanceSave,
} from "../hooks/useSmallBalance";
import {
  SMALL_BALANCE_CREDIT_CATEGORY,
  SMALL_BALANCE_CREDIT_DESCRIPTION,
  dateForDayOfMonth,
  parseDayOfMonth,
  parsePositiveAmount,
  payDownAmount,
} from "../utils/smallBalance";
import { normalizeTransactionDate } from "./Common";

type Action = "credit" | "paydown" | "charge" | "settings";

export interface SmallBalanceMenuProps {
  accountNameOwner: string;
  accountId: number;
  accountType: AccountType;
  /** Current cleared and outstanding totals for this card. */
  cleared: number;
  outstanding: number;
  /** Category names for the charge-category pickers. */
  categories: string[];
  /** Accounts a pay-down payment can come from. */
  paymentSourceAccounts: string[];
  /** Default source account (the payment_account parameter). */
  defaultPaymentSource: string;
  /** Called after something was inserted, so the page can refetch. */
  onInserted: (message: string) => void;
  onError: (message: string) => void;
}

const money = (n: number) => `$${n.toFixed(2)}`;

/** Quick actions for cards whose issuer writes off a small leftover balance. */
export default function SmallBalanceMenu({
  accountNameOwner,
  accountId,
  accountType,
  cleared,
  outstanding,
  categories,
  paymentSourceAccounts,
  defaultPaymentSource,
  onInserted,
  onError,
}: SmallBalanceMenuProps): React.ReactElement {
  const { data: rows } = useSmallBalanceFetch();
  const { mutateAsync: saveSmallBalance } = useSmallBalanceSave();
  const { mutateAsync: insertTransaction } = useTransactionInsert();
  const { mutateAsync: insertPayment } = usePaymentInsert();

  const config = useMemo(
    () => rows?.find((r) => r.accountId === accountId) ?? null,
    [rows, accountId],
  );
  const active = !!config?.activeStatus;
  const smallAmount = config?.amount ?? 1;
  const payDown = payDownAmount(cleared, outstanding, smallAmount);

  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Shared form fields; each action uses the ones it needs.
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [transactionType, setTransactionType] =
    useState<TransactionType>("expense");
  const [transactionState, setTransactionState] =
    useState<TransactionState>("cleared");
  const [notes, setNotes] = useState("");
  const [source, setSource] = useState("");
  const [settingsActive, setSettingsActive] = useState(true);
  const [dayOfMonth, setDayOfMonth] = useState("");

  const open = (next: Action) => {
    setAnchor(null);
    // The credit and the small charge default to the card's usual day this
    // month; a pay-down defaults to today.
    setDate(
      next === "credit" || next === "charge"
        ? dateForDayOfMonth(config?.dayOfMonth)
        : dateForDayOfMonth(null),
    );
    setNotes("");
    if (next === "credit") {
      setAmount(smallAmount.toFixed(2));
      setDescription(SMALL_BALANCE_CREDIT_DESCRIPTION);
      setCategory(SMALL_BALANCE_CREDIT_CATEGORY);
      setTransactionType("transfer");
      setTransactionState("cleared");
    } else if (next === "paydown") {
      setAmount(payDown.toFixed(2));
      setSource(defaultPaymentSource);
    } else if (next === "charge") {
      setAmount(smallAmount.toFixed(2));
      setDescription(config?.chargeDescription ?? "");
      setCategory(config?.chargeCategory ?? "");
      setTransactionType("expense");
      setTransactionState("outstanding");
    } else {
      setAmount(smallAmount.toFixed(2));
      setDescription(config?.chargeDescription ?? "");
      setCategory(config?.chargeCategory ?? "");
      setSettingsActive(config ? config.activeStatus : true);
      setDayOfMonth(config?.dayOfMonth ? String(config.dayOfMonth) : "");
    }
    setAction(next);
  };

  const close = () => {
    if (!submitting) setAction(null);
  };

  const amountValue = parsePositiveAmount(amount);
  const dayValue = parseDayOfMonth(dayOfMonth);
  const needsDescription = action === "credit" || action === "charge";
  const canSubmit =
    !submitting &&
    amountValue !== null &&
    (action === "settings" ? dayValue !== undefined : !!date) &&
    (!needsDescription || (!!description.trim() && !!category.trim())) &&
    (action !== "paydown" || (!!source && source !== accountNameOwner));

  const insertRow = async (signedAmount: number) => {
    const row: Transaction = {
      guid: crypto.randomUUID(),
      accountNameOwner,
      accountType,
      transactionDate: normalizeTransactionDate(date),
      description: description.trim(),
      category: category.trim().toLowerCase(),
      amount: signedAmount,
      transactionState,
      transactionType,
      reoccurringType: "onetime" as ReoccurringType,
      activeStatus: true,
      notes: notes.trim(),
    };
    await insertTransaction({
      accountNameOwner,
      newRow: row,
      isFutureTransaction: false,
      isImportTransaction: false,
    });
  };

  const submit = async () => {
    if (!canSubmit || amountValue === null) return;
    setSubmitting(true);
    try {
      if (action === "credit") {
        // The issuer's write-off reduces what is owed: a negative row on the card.
        await insertRow(-amountValue);
        onInserted(`Small balance credit of ${money(amountValue)} added.`);
      } else if (action === "charge") {
        await insertRow(amountValue);
        onInserted(
          `${money(amountValue)} charge to ${description.trim()} added.`,
        );
      } else if (action === "paydown") {
        const payment = {
          paymentId: 0,
          sourceAccount: source,
          destinationAccount: accountNameOwner,
          transactionDate: normalizeTransactionDate(date),
          amount: amountValue,
          activeStatus: true,
        } as Payment;
        await insertPayment({ payload: payment });
        onInserted(
          `Payment of ${money(amountValue)} from ${source} added, leaving ${money(smallAmount)}.`,
        );
      } else if (action === "settings") {
        await saveSmallBalance({
          payload: {
            smallBalanceId: config?.smallBalanceId,
            accountId,
            amount: amountValue,
            dayOfMonth: dayValue ?? null,
            chargeDescription: description.trim() || null,
            chargeCategory: category.trim().toLowerCase() || null,
            activeStatus: settingsActive,
          },
        });
        onInserted("Small balance settings saved.");
      }
      setAction(null);
    } catch (error) {
      onError(
        `Small balance ${action} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const titles: Record<Action, string> = {
    credit: "Small balance credit",
    paydown: `Pay down to ${money(smallAmount)}`,
    charge: `Small charge (${money(smallAmount)})`,
    settings: config ? "Small balance settings" : "Set up small balance",
  };

  const balance = cleared + outstanding;
  const leavesAfter = amountValue !== null ? balance - amountValue : null;

  return (
    <>
      <Button
        variant="contained"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ backgroundColor: "primary.main" }}
        aria-haspopup="menu"
      >
        Small Balance
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {active && (
          <MenuItem onClick={() => open("credit")}>
            Issuer credit (−{money(smallAmount)})
          </MenuItem>
        )}
        {active && (
          <MenuItem onClick={() => open("paydown")} disabled={payDown <= 0}>
            {payDown > 0
              ? `Pay down to ${money(smallAmount)} (pay ${money(payDown)})`
              : `Pay down — balance already ${money(smallAmount)} or less`}
          </MenuItem>
        )}
        {active && (
          <MenuItem onClick={() => open("charge")}>
            {config?.chargeDescription
              ? `${money(smallAmount)} charge: ${config.chargeDescription}`
              : `${money(smallAmount)} charge…`}
          </MenuItem>
        )}
        <MenuItem onClick={() => open("settings")}>
          {config
            ? active
              ? "Settings…"
              : "Settings… (turned off for this card)"
            : "Set up small balance…"}
        </MenuItem>
      </Menu>

      <Dialog open={!!action} onClose={close} fullWidth maxWidth="xs">
        <DialogTitle>{action ? titles[action] : ""}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {action === "paydown" && (
              <Alert severity="info">
                Balance {money(balance)} (cleared + outstanding)
                {leavesAfter !== null && ` → leaves ${money(leavesAfter)}`}
              </Alert>
            )}
            {action === "settings" && (
              <Typography variant="body2" color="text.secondary">
                The amount the issuer writes off each cycle, and an optional
                default merchant for a small charge on this card.
              </Typography>
            )}

            {action !== "settings" && (
              <TextField
                label="Date"
                type="date"
                size="small"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            )}

            <TextField
              label={
                action === "settings"
                  ? "Small balance amount"
                  : action === "paydown"
                    ? "Payment amount"
                    : "Amount"
              }
              size="small"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              error={amount !== "" && amountValue === null}
              helperText={
                action === "credit"
                  ? "Recorded as a credit (negative) on the card"
                  : amount !== "" && amountValue === null
                    ? "Enter a positive amount, e.g. 1.00"
                    : undefined
              }
              slotProps={{ htmlInput: { inputMode: "decimal" } }}
            />

            {action === "settings" && (
              <TextField
                label="Usual day of month (optional)"
                size="small"
                value={dayOfMonth}
                onChange={(e) => setDayOfMonth(e.target.value)}
                error={dayValue === undefined}
                helperText={
                  dayValue === undefined
                    ? "Enter a day from 1 to 31, or leave blank"
                    : "The credit and small charge default to this day of the current month"
                }
                slotProps={{ htmlInput: { inputMode: "numeric" } }}
              />
            )}

            {action === "paydown" && (
              <TextField
                select
                label="Pay from"
                size="small"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {paymentSourceAccounts.map((name) => (
                  <MenuItem key={name} value={name}>
                    {name}
                  </MenuItem>
                ))}
              </TextField>
            )}

            {(action === "credit" ||
              action === "charge" ||
              action === "settings") && (
              <TextField
                label={
                  action === "settings"
                    ? "Default charge merchant (optional)"
                    : "Description"
                }
                size="small"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            )}

            {(action === "credit" ||
              action === "charge" ||
              action === "settings") && (
              <Autocomplete
                freeSolo
                options={categories}
                value={category}
                onInputChange={(_, v) => setCategory(v)}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={
                      action === "settings"
                        ? "Default charge category (optional)"
                        : "Category"
                    }
                    size="small"
                  />
                )}
              />
            )}

            {(action === "credit" || action === "charge") && (
              <Stack direction="row" spacing={2}>
                <TextField
                  select
                  label="Type"
                  size="small"
                  fullWidth
                  value={transactionType}
                  onChange={(e) =>
                    setTransactionType(e.target.value as TransactionType)
                  }
                >
                  <MenuItem value="expense">expense</MenuItem>
                  <MenuItem value="income">income</MenuItem>
                  <MenuItem value="transfer">transfer</MenuItem>
                </TextField>
                <TextField
                  select
                  label="State"
                  size="small"
                  fullWidth
                  value={transactionState}
                  onChange={(e) =>
                    setTransactionState(e.target.value as TransactionState)
                  }
                >
                  <MenuItem value="cleared">cleared</MenuItem>
                  <MenuItem value="outstanding">outstanding</MenuItem>
                  <MenuItem value="future">future</MenuItem>
                </TextField>
              </Stack>
            )}

            {(action === "credit" || action === "charge") && (
              <TextField
                label="Notes"
                size="small"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}

            {action === "settings" && (
              <FormControlLabel
                control={
                  <Switch
                    checked={settingsActive}
                    onChange={(e) => setSettingsActive(e.target.checked)}
                  />
                }
                label="Quick actions on for this card"
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={submit} disabled={!canSubmit}>
            {submitting ? "Saving…" : action === "settings" ? "Save" : "Add"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
