"use client";

import React, { useState, useCallback } from "react";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/DeleteRounded";
import ErrorIcon from "@mui/icons-material/Error";
import WarningIcon from "@mui/icons-material/Warning";

import { AccountType } from "../model/AccountType";
import { ReoccurringType } from "../model/ReoccurringType";
import Transaction from "../model/Transaction";
import TransactionCategoryMetadata from "../model/TransactionCategoryMetadata";
import { TransactionState } from "../model/TransactionState";
import { TransactionType } from "../model/TransactionType";
import {
  getCategoryWithAI,
  createManualMetadata,
} from "../utils/ai/categorization";
import { inferTransactionType } from "../utils/inferTransactionType";
import { parseTransactionPaste } from "../utils/parseTransactionPaste";
import {
  DuplicateMatch,
  describeDuplicate,
  duplicateSearchRange,
  findPasteDuplicates,
} from "../utils/findPasteDuplicates";
import { fetchTransactionsByAccountPaged } from "../hooks/useTransactionByAccountFetchPaged";
import useTransactionInsert from "../hooks/useTransactionInsert";
import { normalizeTransactionDate, formatDateForInput } from "./Common";

type DialogStep = "paste" | "categorizing" | "review" | "inserting" | "done";

/** Server-side limits (raspi-finance-endpoint Transaction.kt); longer values are rejected with HTTP 400. */
export const DESCRIPTION_MAX_LENGTH = 75;
export const NOTES_MAX_LENGTH = 100;

/** Message for a field over its length limit, or undefined when it fits. */
function lengthError(value: string, max: number): string | undefined {
  return value.length > max
    ? `${value.length}/${max} characters — shorten to ${max} or fewer`
    : undefined;
}

interface EditableRow {
  id: string;
  /** 'YYYY-MM-DD' string for <input type="date"> */
  date: string;
  description: string;
  notes: string;
  /** Kept as string during editing to allow partial input like "-" or "." */
  amount: string;
  category: string;
  categoryMetadata?: TransactionCategoryMetadata;
  transactionType: TransactionType;
  /** Parse warnings — row should be reviewed but can still be inserted if fields are valid. */
  parseErrors: string[];
  removed: boolean;
  selected: boolean;
  insertError?: string;
  /** Existing transaction this row appears to duplicate; such rows start unticked. */
  duplicateOf?: DuplicateMatch;
}

/** Most existing transactions fetched for the duplicate check. */
const DUPLICATE_FETCH_LIMIT = 500;

export interface PasteTransactionsDialogProps {
  open: boolean;
  onClose: () => void;
  accountNameOwner: string;
  accountType: AccountType;
  /** Available category names for the autocomplete. */
  categories: string[];
  /** Called after at least one transaction is successfully inserted. */
  onComplete: () => void;
}

/** Multi-step dialog: paste raw bank text → AI categorize → review/edit → bulk insert. */
export default function PasteTransactionsDialog({
  open,
  onClose,
  accountNameOwner,
  accountType,
  categories,
  onComplete,
}: PasteTransactionsDialogProps): React.ReactElement {
  const [step, setStep] = useState<DialogStep>("paste");
  const [rawText, setRawText] = useState("");
  const [cardholderName, setCardholderName] = useState("");
  const cardholderNameRef = React.useRef("");
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [categorizingProgress, setCategorizingProgress] = useState(0);
  const [insertProgress, setInsertProgress] = useState(0);
  const [insertedCount, setInsertedCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [parseErrorMessage, setParseErrorMessage] = useState("");
  /** Shown in review when the duplicate check could not run fully. */
  const [duplicateNotice, setDuplicateNotice] = useState("");

  // Keep ref in sync on every render so handleParse always reads the latest value
  cardholderNameRef.current = cardholderName;

  const { mutateAsync: insertTransaction } = useTransactionInsert();

  const resetState = useCallback(() => {
    setStep("paste");
    setRawText("");
    setCardholderName("");
    setRows([]);
    setCategorizingProgress(0);
    setInsertProgress(0);
    setInsertedCount(0);
    setFailedCount(0);
    setParseErrorMessage("");
    setDuplicateNotice("");
  }, []);

  const handleClose = useCallback(() => {
    resetState();
    onClose();
  }, [resetState, onClose]);

  const handleParse = useCallback(async () => {
    setParseErrorMessage("");
    const parsed = parseTransactionPaste(rawText, accountType);

    if (parsed.length === 0) {
      setParseErrorMessage(
        "No transactions found. Make sure the text matches the expected format.",
      );
      return;
    }

    // Use ref for fresh value (avoids stale-closure issues with useCallback)
    const manualCardholder = cardholderNameRef.current.trim();
    let editable: EditableRow[] = parsed.map((p) => ({
      id: p.id,
      date: p.date ? formatDateForInput(p.date) : "",
      description: p.description,
      notes: (() => {
        const who = manualCardholder || p.cardholder;
        if (!who) return p.notes;
        return p.notes ? `${who} - ${p.notes}` : who;
      })(),
      amount: p.amount !== null ? String(p.amount) : "",
      category: "",
      transactionType:
        p.typeHint ??
        inferTransactionType(p.description, p.amount, accountType),
      parseErrors: p.parseErrors,
      removed: false,
      selected: true,
    }));

    // Duplicate check: untick rows that match an existing transaction in this
    // account (same amount, date within a few days). A failed lookup never
    // blocks the paste — it only shows a notice in review.
    setDuplicateNotice("");
    const range = duplicateSearchRange(editable.map((r) => r.date));
    if (range && accountNameOwner) {
      try {
        const page = await fetchTransactionsByAccountPaged(
          accountNameOwner,
          0,
          DUPLICATE_FETCH_LIMIT,
          range,
        );
        const existing = page?.content ?? [];
        const dupes = findPasteDuplicates(
          editable.map((r) => ({
            id: r.id,
            date: r.date,
            amount: r.amount === "" ? null : parseFloat(r.amount),
            description: r.description,
          })),
          existing,
        );
        editable = editable.map((r) => {
          const match = dupes.get(r.id);
          return match ? { ...r, duplicateOf: match, selected: false } : r;
        });
        if (page && page.totalElements > existing.length) {
          setDuplicateNotice(
            `Only the first ${existing.length} of ${page.totalElements} existing transactions in this date range were checked for duplicates.`,
          );
        }
      } catch {
        setDuplicateNotice(
          "Couldn't check for duplicates — review rows against existing transactions before inserting.",
        );
      }
    }

    setRows(editable);
    setStep("categorizing");
    setCategorizingProgress(0);

    // Description-based category overrides — applied after AI so they always win
    const CATEGORY_OVERRIDES: Array<{ pattern: RegExp; category: string }> = [
      { pattern: /^NAVAN,?\s*INC\b/i, category: "banking" },
      { pattern: /^Foreign Currency Purchase\b/i, category: "banking" },
      {
        pattern: /^(?:OUTBACK|TEXAS ROADHOUSE|BABA SAJ|201\s*TAVERN)\b/i,
        category: "restaurant",
      },
    ];

    // Parser-supplied categories (e.g. ACH payroll → "paycheck") come from text
    // stripped out of the description, so they skip AI and win outright.
    const categoryHints = new Map(
      parsed.filter((p) => p.categoryHint).map((p) => [p.id, p.categoryHint!]),
    );

    // AI categorize sequentially to stay well under the 50 RPM limit
    const categorized = [...editable];
    for (let idx = 0; idx < categorized.length; idx++) {
      const row = categorized[idx];
      const hintedCategory = categoryHints.get(row.id);
      if (hintedCategory) {
        categorized[idx] = {
          ...categorized[idx],
          category: hintedCategory,
          categoryMetadata: createManualMetadata(),
        };
      } else if (row.description) {
        try {
          const result = await getCategoryWithAI(
            row.description,
            parseFloat(row.amount) || 0,
            categories,
            accountNameOwner,
          );
          categorized[idx] = {
            ...categorized[idx],
            category: result.category,
            categoryMetadata: result.metadata,
          };
        } catch {
          // Leave category blank; user can fill it in during review
        }
        const override = CATEGORY_OVERRIDES.find((o) =>
          o.pattern.test(row.description),
        );
        if (override) {
          categorized[idx] = {
            ...categorized[idx],
            category: override.category,
            categoryMetadata: createManualMetadata(),
          };
        }
      }
      setCategorizingProgress(idx + 1);
    }

    setRows(categorized);
    setStep("review");
  }, [rawText, categories, accountNameOwner]);

  const handleRowChange = useCallback(
    (id: string, field: keyof EditableRow, value: unknown) => {
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)),
      );
    },
    [],
  );

  const handleRemoveRow = useCallback((id: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, removed: true } : r)),
    );
  }, []);

  const handleInsert = async (): Promise<void> => {
    const toInsert = rows.filter((r) => !r.removed && r.selected);

    // Clear any insert errors from a previous attempt
    setRows((prev) => prev.map((r) => ({ ...r, insertError: undefined })));

    setStep("inserting");
    setInsertProgress(0);
    setInsertedCount(0);
    setFailedCount(0);

    let inserted = 0;
    let failed = 0;
    const succeededIds = new Set<string>();

    for (let idx = 0; idx < toInsert.length; idx++) {
      const row = toInsert[idx];
      try {
        const transaction: Transaction = {
          // crypto.randomUUID() satisfies the UUID format check in validateInsert;
          // setupNewTransaction will replace it with a server-generated secure UUID.
          guid: crypto.randomUUID(),
          accountNameOwner,
          accountType,
          transactionDate: normalizeTransactionDate(row.date),
          description: row.description.trim(),
          category: row.category,
          categoryMetadata: row.categoryMetadata,
          amount: parseFloat(row.amount),
          transactionState: "outstanding" as TransactionState,
          transactionType: row.transactionType,
          reoccurringType: "onetime" as ReoccurringType,
          activeStatus: true,
          notes: row.notes,
        };

        await insertTransaction({
          accountNameOwner,
          newRow: transaction,
          isFutureTransaction: false,
          isImportTransaction: true,
        });
        inserted++;
        succeededIds.add(row.id);
      } catch (error) {
        failed++;
        const msg = error instanceof Error ? error.message : String(error);
        setRows((prev) =>
          prev.map((r) => (r.id === row.id ? { ...r, insertError: msg } : r)),
        );
      }

      setInsertProgress(idx + 1);
      setInsertedCount(inserted);
      setFailedCount(failed);

      // Pause between inserts to avoid back-end rate limiting
      if (idx < toInsert.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    if (failed > 0) {
      // Remove successfully inserted rows so the review table shows only failures
      if (succeededIds.size > 0) {
        setRows((prev) =>
          prev.map((r) =>
            succeededIds.has(r.id) ? { ...r, removed: true } : r,
          ),
        );
      }
      // Go back to review so the user can patch and retry
      setStep("review");
      if (inserted > 0) onComplete();
    } else {
      setStep("done");
      onComplete();
    }
  };

  // Derived state for review step
  const activeRows = rows.filter((r) => !r.removed);
  const selectedRows = activeRows.filter((r) => r.selected);
  // Select-all only covers rows that are not possible duplicates; those have
  // to be ticked one by one so a bulk tick can't re-insert them by accident.
  const bulkSelectableRows = activeRows.filter((r) => !r.duplicateOf);
  const allSelected =
    bulkSelectableRows.length > 0 &&
    bulkSelectableRows.every((r) => r.selected);
  const someSelected = selectedRows.length > 0 && !allSelected;
  const duplicateCount = activeRows.filter((r) => r.duplicateOf).length;
  const ambiguousCount = selectedRows.filter(
    (r) => r.parseErrors.length > 0,
  ).length;
  const invalidRows = selectedRows.filter(
    (r) =>
      !r.date ||
      !r.description.trim() ||
      isNaN(parseFloat(r.amount)) ||
      r.description.length > DESCRIPTION_MAX_LENGTH ||
      r.notes.length > NOTES_MAX_LENGTH,
  );
  const tooLongCount = invalidRows.filter(
    (r) =>
      r.description.length > DESCRIPTION_MAX_LENGTH ||
      r.notes.length > NOTES_MAX_LENGTH,
  ).length;
  const canInsert = invalidRows.length === 0 && selectedRows.length > 0;

  /** Ticking selects every row except possible duplicates; unticking clears every row. */
  const handleSelectAll = useCallback((checked: boolean) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.removed) return r;
        if (checked && r.duplicateOf) return r;
        return { ...r, selected: checked };
      }),
    );
  }, []);

  const handleToggleSelect = useCallback((id: string, checked: boolean) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, selected: checked } : r)),
    );
  }, []);

  const dialogTitle: Record<DialogStep, string> = {
    paste: "Paste Transactions",
    categorizing: "Categorizing with AI…",
    review: `Review ${activeRows.length} Transaction${activeRows.length !== 1 ? "s" : ""}`,
    inserting: "Inserting…",
    done: "Done",
  };

  return (
    <Dialog
      open={open}
      onClose={
        step === "paste" || step === "review" || step === "done"
          ? handleClose
          : undefined
      }
      maxWidth="md"
      fullWidth
    >
      <DialogTitle>{dialogTitle[step]}</DialogTitle>

      <DialogContent>
        {/* ── Step: paste ─────────────────────────────────────────────── */}
        {step === "paste" && (
          <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Copy transaction text from your bank statement and paste below.
              Each transaction block should include a header line with the date
              and merchant, a card suffix line, and an amount line.
            </Typography>
            {parseErrorMessage && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {parseErrorMessage}
              </Alert>
            )}
            <TextField
              label="Cardholder Name (optional)"
              placeholder="e.g. Margaret or Brian"
              size="small"
              fullWidth
              value={cardholderName}
              onChange={(e) => setCardholderName(e.target.value)}
              sx={{ mb: 2 }}
            />
            <TextField
              multiline
              minRows={8}
              maxRows={20}
              fullWidth
              placeholder={
                "Transaction Details for Row 1    04/16/26    ALDI 00000\n#...4567\n$60.21\nTransaction Details for Row 2    04/16/26    SAVERS - 0000\n#...4567\n$60.47\n\n— or Discover Card format —\nTue\nMay 19\nInvalid Date May 19\nSTONE ARCH SAINT PAUL MN\n$66.08\nRestaurants\n$204.82"
              }
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              autoFocus
              sx={{
                "& textarea": { fontFamily: "monospace", fontSize: "0.82rem" },
              }}
            />
          </Box>
        )}

        {/* ── Step: categorizing ──────────────────────────────────────── */}
        {step === "categorizing" && (
          <Box
            sx={{
              py: 5,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
            }}
          >
            <CircularProgress />
            <Typography>
              {categorizingProgress} / {rows.length} categorized
            </Typography>
            <LinearProgress
              variant="determinate"
              value={
                rows.length > 0 ? (categorizingProgress / rows.length) * 100 : 0
              }
              sx={{ width: "100%" }}
            />
          </Box>
        )}

        {/* ── Step: review ────────────────────────────────────────────── */}
        {step === "review" && (
          <Box>
            {failedCount > 0 && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {failedCount} transaction{failedCount !== 1 ? "s" : ""} failed
                to insert — fix the highlighted rows below and try again.
                {insertedCount > 0 &&
                  ` (${insertedCount} inserted successfully and removed from this list.)`}
              </Alert>
            )}
            {duplicateCount > 0 && (
              <Alert severity="info" sx={{ mb: 2 }}>
                Possible duplicates: {duplicateCount} (same amount as an
                existing transaction in this account, dated within 3 days).
                These start unticked — hover the copy icon to see the match, or
                tick a row to insert it anyway.
              </Alert>
            )}
            {duplicateNotice && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {duplicateNotice}
              </Alert>
            )}
            {ambiguousCount > 0 && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                {ambiguousCount} row{ambiguousCount !== 1 ? "s" : ""} could not
                be fully parsed — review the highlighted fields before
                inserting.
              </Alert>
            )}
            {invalidRows.length > 0 && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {invalidRows.length} row{invalidRows.length !== 1 ? "s" : ""}{" "}
                still have invalid fields. Fix or remove them before inserting.
                {tooLongCount > 0 &&
                  ` ${tooLongCount} of them ${tooLongCount !== 1 ? "have" : "has"} a description over ${DESCRIPTION_MAX_LENGTH} or notes over ${NOTES_MAX_LENGTH} characters.`}
              </Alert>
            )}

            <Box sx={{ overflowX: "auto" }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={allSelected}
                        indeterminate={someSelected}
                        disabled={
                          bulkSelectableRows.length === 0 &&
                          selectedRows.length === 0
                        }
                        onChange={(e) => handleSelectAll(e.target.checked)}
                        slotProps={{
                          input: { "aria-label": "Select all rows" },
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ width: 32 }} />
                    <TableCell>Date</TableCell>
                    <TableCell>Description</TableCell>
                    <TableCell>Notes</TableCell>
                    <TableCell>Category</TableCell>
                    <TableCell align="right">Amount</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell sx={{ width: 40 }} />
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows
                    .filter((r) => !r.removed)
                    .map((row) => {
                      const amountNum = parseFloat(row.amount);
                      const isAmountInvalid =
                        row.amount !== "" && isNaN(amountNum);
                      const isDateInvalid = !row.date;
                      const descLengthError = lengthError(
                        row.description,
                        DESCRIPTION_MAX_LENGTH,
                      );
                      const notesLengthError = lengthError(
                        row.notes,
                        NOTES_MAX_LENGTH,
                      );
                      const isDescInvalid =
                        !row.description.trim() || !!descLengthError;
                      const hasFieldError =
                        isAmountInvalid ||
                        isDateInvalid ||
                        isDescInvalid ||
                        !!notesLengthError;
                      const hasParseWarning = row.parseErrors.length > 0;
                      const hasInsertError = !!row.insertError;

                      return (
                        <TableRow
                          key={row.id}
                          sx={{
                            backgroundColor: hasFieldError
                              ? "error.main"
                              : hasParseWarning
                                ? "warning.main"
                                : "inherit",
                            backgroundBlendMode: "overlay",
                            opacity:
                              hasFieldError || hasParseWarning
                                ? undefined
                                : undefined,
                            "& td": {
                              backgroundColor:
                                hasInsertError || hasFieldError
                                  ? "rgba(211,47,47,0.08)"
                                  : hasParseWarning
                                    ? "rgba(237,108,2,0.08)"
                                    : "inherit",
                            },
                          }}
                        >
                          {/* Select */}
                          <TableCell padding="checkbox">
                            <Checkbox
                              checked={row.selected}
                              onChange={(e) =>
                                handleToggleSelect(row.id, e.target.checked)
                              }
                              slotProps={{
                                input: {
                                  "aria-label": `Select ${row.description || "row"}`,
                                },
                              }}
                            />
                          </TableCell>

                          {/* Status icon */}
                          <TableCell>
                            {hasInsertError ? (
                              <Tooltip
                                title={`Insert failed: ${row.insertError}`}
                              >
                                <ErrorIcon fontSize="small" color="error" />
                              </Tooltip>
                            ) : hasFieldError ? (
                              <Tooltip
                                title={
                                  [
                                    descLengthError &&
                                      `Description ${descLengthError}`,
                                    notesLengthError &&
                                      `Notes ${notesLengthError}`,
                                  ]
                                    .filter(Boolean)
                                    .join("; ") ||
                                  "Row has invalid fields — fix before inserting"
                                }
                              >
                                <ErrorIcon fontSize="small" color="error" />
                              </Tooltip>
                            ) : row.duplicateOf ? (
                              <Tooltip
                                title={`Possible duplicate of ${describeDuplicate(row.duplicateOf)}`}
                              >
                                <ContentCopyIcon
                                  fontSize="small"
                                  color="info"
                                />
                              </Tooltip>
                            ) : hasParseWarning ? (
                              <Tooltip
                                title={`Parse issues: ${row.parseErrors.join("; ")}`}
                              >
                                <WarningIcon fontSize="small" color="warning" />
                              </Tooltip>
                            ) : (
                              <CheckCircleIcon
                                fontSize="small"
                                color="success"
                              />
                            )}
                          </TableCell>

                          {/* Date */}
                          <TableCell>
                            <TextField
                              type="date"
                              size="small"
                              value={row.date}
                              onChange={(e) =>
                                handleRowChange(row.id, "date", e.target.value)
                              }
                              error={isDateInvalid}
                              slotProps={{ inputLabel: { shrink: true } }}
                              sx={{ minWidth: 150 }}
                            />
                          </TableCell>

                          {/* Description */}
                          <TableCell>
                            <TextField
                              size="small"
                              value={row.description}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  "description",
                                  e.target.value,
                                )
                              }
                              error={isDescInvalid}
                              helperText={
                                descLengthError ??
                                (row.duplicateOf
                                  ? `Possible duplicate of ${describeDuplicate(row.duplicateOf)}`
                                  : undefined)
                              }
                              sx={{ minWidth: 180 }}
                            />
                          </TableCell>

                          {/* Notes */}
                          <TableCell>
                            <TextField
                              size="small"
                              value={row.notes}
                              onChange={(e) =>
                                handleRowChange(row.id, "notes", e.target.value)
                              }
                              error={!!notesLengthError}
                              helperText={notesLengthError}
                              sx={{ minWidth: 140 }}
                            />
                          </TableCell>

                          {/* Category */}
                          <TableCell>
                            <Autocomplete
                              freeSolo
                              options={categories}
                              value={row.category}
                              onChange={(_, newValue) => {
                                handleRowChange(
                                  row.id,
                                  "category",
                                  newValue ?? "",
                                );
                                handleRowChange(
                                  row.id,
                                  "categoryMetadata",
                                  createManualMetadata(),
                                );
                              }}
                              renderInput={(params) => (
                                <TextField
                                  {...params}
                                  size="small"
                                  sx={{ minWidth: 160 }}
                                  onChange={(e) =>
                                    handleRowChange(
                                      row.id,
                                      "category",
                                      e.target.value,
                                    )
                                  }
                                />
                              )}
                            />
                          </TableCell>

                          {/* Amount */}
                          <TableCell align="right">
                            <TextField
                              size="small"
                              value={row.amount}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  "amount",
                                  e.target.value,
                                )
                              }
                              error={isAmountInvalid}
                              slotProps={{
                                input: {
                                  startAdornment: (
                                    <InputAdornment position="start">
                                      $
                                    </InputAdornment>
                                  ),
                                },
                              }}
                              sx={{ width: 110 }}
                            />
                          </TableCell>

                          {/* Type */}
                          <TableCell>
                            <Select
                              size="small"
                              value={row.transactionType}
                              onChange={(e) =>
                                handleRowChange(
                                  row.id,
                                  "transactionType",
                                  e.target.value as TransactionType,
                                )
                              }
                              sx={{ minWidth: 100 }}
                            >
                              <MenuItem value="expense">Expense</MenuItem>
                              <MenuItem value="income">Income</MenuItem>
                              <MenuItem value="transfer">Transfer</MenuItem>
                            </Select>
                          </TableCell>

                          {/* Remove */}
                          <TableCell>
                            <Tooltip title="Remove this row">
                              <IconButton
                                size="small"
                                onClick={() => handleRemoveRow(row.id)}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </Box>
          </Box>
        )}

        {/* ── Step: inserting ─────────────────────────────────────────── */}
        {step === "inserting" && (
          <Box
            sx={{
              py: 5,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 2,
            }}
          >
            <CircularProgress />
            <Typography>
              {insertProgress} / {selectedRows.length} inserted
            </Typography>
            <LinearProgress
              variant="determinate"
              value={
                selectedRows.length > 0
                  ? (insertProgress / selectedRows.length) * 100
                  : 0
              }
              sx={{ width: "100%" }}
            />
          </Box>
        )}

        {/* ── Step: done ──────────────────────────────────────────────── */}
        {step === "done" && (
          <Box sx={{ py: 2 }}>
            <Alert
              severity={failedCount === 0 ? "success" : "warning"}
              sx={{ mb: 2 }}
            >
              {insertedCount} transaction{insertedCount !== 1 ? "s" : ""}{" "}
              inserted successfully.
              {failedCount > 0 && ` ${failedCount} failed — see below.`}
            </Alert>

            {failedCount > 0 && (
              <Box sx={{ overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Description</TableCell>
                      <TableCell>Error</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows
                      .filter((r) => r.insertError)
                      .map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{r.description}</TableCell>
                          <TableCell sx={{ color: "error.main" }}>
                            {r.insertError}
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </Box>
            )}
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        {step === "paste" && (
          <>
            <Button onClick={handleClose}>Cancel</Button>
            <Button
              variant="contained"
              onClick={handleParse}
              disabled={!rawText.trim()}
            >
              Parse &amp; Categorize
            </Button>
          </>
        )}

        {step === "review" && (
          <>
            <Button onClick={handleClose}>Cancel</Button>
            <Button onClick={() => setStep("paste")}>Back</Button>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ flex: 1, px: 1 }}
            >
              {selectedRows.length} of {activeRows.length} selected
              {ambiguousCount > 0 && ` · ${ambiguousCount} need review`}
            </Typography>
            <Button
              variant="contained"
              onClick={handleInsert}
              disabled={!canInsert}
            >
              Insert {selectedRows.length} Transaction
              {selectedRows.length !== 1 ? "s" : ""}
            </Button>
          </>
        )}

        {(step === "categorizing" || step === "inserting") && (
          <Button disabled>Please wait…</Button>
        )}

        {step === "done" && (
          <Button variant="contained" onClick={handleClose}>
            Close
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
