import React from "react";
import { Chip, Link, Tooltip, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import ScheduleIcon from "@mui/icons-material/Schedule";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import {
  describeValidationAge,
  getValidationInfo,
} from "../utils/validationStatus";

type ValidationDateBadgeProps = {
  validationDate: unknown;
  /** When set, the badge is a button that starts validation. */
  onClick?: (e: React.MouseEvent) => void;
  disabled?: boolean;
  isValidating?: boolean;
  ariaLabel?: string;
  /** Extra tooltip text, appended after the age description. */
  actionHint?: string;
};

/**
 * Shows an account's validation date. Today's date renders as plain text (or a
 * link when clickable); stale dates become an amber chip and overdue or never
 * validated ones a red chip, so they stand out when scanning the list.
 */
export default function ValidationDateBadge({
  validationDate,
  onClick,
  disabled = false,
  isValidating = false,
  ariaLabel,
  actionHint,
}: ValidationDateBadgeProps) {
  const theme = useTheme();
  const info = getValidationInfo(validationDate);
  const age = describeValidationAge(info);
  const tooltip = actionHint ? `${age} — ${actionHint}` : age;
  const text = isValidating
    ? "Validating..."
    : (info.label ?? (onClick ? "Validate" : "Never"));

  if (info.status === "current") {
    return (
      <Tooltip title={tooltip}>
        {onClick ? (
          <Link
            component="button"
            type="button"
            aria-label={ariaLabel}
            disabled={disabled}
            onClick={onClick}
            sx={{ verticalAlign: "baseline" }}
          >
            {text}
          </Link>
        ) : (
          <Typography component="span" variant="inherit">
            {text}
          </Typography>
        )}
      </Tooltip>
    );
  }

  const palette =
    info.status === "stale" ? theme.palette.warning : theme.palette.error;
  const isDark = theme.palette.mode === "dark";
  const fg = isDark ? palette.light : palette.dark;
  const Icon = info.status === "stale" ? ScheduleIcon : ErrorOutlineIcon;

  return (
    <Tooltip title={tooltip}>
      <Chip
        size="small"
        icon={<Icon />}
        label={text}
        aria-label={ariaLabel ? `${ariaLabel} (${age})` : age}
        onClick={onClick}
        disabled={disabled}
        sx={{
          height: 24,
          fontWeight: 600,
          fontSize: "0.75rem",
          color: fg,
          backgroundColor: alpha(palette.main, isDark ? 0.18 : 0.12),
          border: `1px solid ${alpha(palette.main, isDark ? 0.45 : 0.35)}`,
          "& .MuiChip-icon": { color: fg, fontSize: 16, ml: 0.75 },
          ...(onClick && {
            "&:hover, &:focus-visible": {
              backgroundColor: alpha(palette.main, isDark ? 0.28 : 0.2),
            },
          }),
        }}
      />
    </Tooltip>
  );
}
