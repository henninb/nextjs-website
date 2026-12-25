import React from "react";
import { Box, Link, Tooltip } from "@mui/material";
import ScheduleIcon from "@mui/icons-material/Schedule";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import {
  describeValidationAge,
  getValidationInfo,
} from "../utils/validationStatus";

type ValidationDateBadgeProps = {
  validationDate: unknown;
  /** When set, the date is a button that starts validation. */
  onClick?: (e: React.MouseEvent) => void;
  disabled?: boolean;
  isValidating?: boolean;
  ariaLabel?: string;
  /** Extra tooltip text, appended after the age description. */
  actionHint?: string;
};

/**
 * Shows an account's validation date as plain text (or a link when clickable).
 * Stale dates get an amber icon to their right, and overdue or never validated
 * ones a red icon, styled like BillingAlertIcons; recent dates get no icon.
 */
export default function ValidationDateBadge({
  validationDate,
  onClick,
  disabled = false,
  isValidating = false,
  ariaLabel,
  actionHint,
}: ValidationDateBadgeProps) {
  const info = getValidationInfo(validationDate);
  const age = describeValidationAge(info);
  const tooltip = actionHint ? `${age} — ${actionHint}` : age;
  const text = isValidating
    ? "Validating..."
    : (info.label ?? (onClick ? "Validate" : "Never"));

  const Icon = info.status === "stale" ? ScheduleIcon : ErrorOutlineIcon;

  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center" }}>
      <Tooltip title={tooltip} describeChild>
        <span>
          {onClick ? (
            <Link
              component="button"
              type="button"
              aria-label={ariaLabel ? `${ariaLabel} (${age})` : undefined}
              disabled={disabled}
              onClick={onClick}
            >
              {text}
            </Link>
          ) : (
            text
          )}
        </span>
      </Tooltip>
      {info.status !== "current" && !isValidating && (
        <Tooltip title={age}>
          <Icon
            fontSize="small"
            color={info.status === "stale" ? "warning" : "error"}
            aria-label={age}
            data-testid={`validation-${info.status}`}
            sx={{ ml: 1 }}
          />
        </Tooltip>
      )}
    </Box>
  );
}
