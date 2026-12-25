import React from "react";
import { Box, Chip, Link, Tooltip } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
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
 * Stale dates get an amber age chip to their right, and overdue or never
 * validated ones a red chip; recent dates get no chip.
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
    : (info.label ?? (onClick ? "Validate" : null));

  const palette =
    info.status === "stale" ? theme.palette.warning : theme.palette.error;
  const isDark = theme.palette.mode === "dark";

  return (
    <Tooltip title={tooltip} describeChild>
      <Box
        component="span"
        sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}
      >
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
          text && <span>{text}</span>
        )}
        {info.status !== "current" && !isValidating && (
          <Chip
            component="span"
            size="small"
            label={info.daysAgo === null ? "Never" : `${info.daysAgo}d`}
            sx={{
              height: 20,
              fontWeight: 600,
              fontSize: "0.7rem",
              color: isDark ? palette.light : palette.dark,
              backgroundColor: alpha(palette.main, isDark ? 0.18 : 0.12),
              border: `1px solid ${alpha(palette.main, isDark ? 0.45 : 0.35)}`,
              "& .MuiChip-label": { px: 0.75 },
            }}
          />
        )}
      </Box>
    </Tooltip>
  );
}
