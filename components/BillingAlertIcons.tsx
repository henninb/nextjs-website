import React from "react";
import { Box, Tooltip } from "@mui/material";
import AlarmIcon from "@mui/icons-material/Alarm";
import EventIcon from "@mui/icons-material/Event";
import Account from "../model/Account";
import { BillingAlert, getBillingAlerts } from "../utils/billingAlerts";

const describe = (label: string, alert: BillingAlert) => {
  const date = alert.date.toLocaleDateString("en-US");
  const when =
    alert.daysAway === 0
      ? "today"
      : alert.daysAway === 1
        ? "tomorrow"
        : `in ${alert.daysAway} days`;
  return `${label} ${date} (${when})`;
};

type BillingAlertIconsProps = {
  account: Account;
};

/** "Payment due soon" and "statement closing soon" icons for a credit card. */
export default function BillingAlertIcons({ account }: BillingAlertIconsProps) {
  const { dueSoon, closingSoon } = getBillingAlerts(account);
  if (!dueSoon && !closingSoon) return null;

  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        ml: 1,
        verticalAlign: "middle",
      }}
    >
      {dueSoon && (
        <Tooltip title={describe("Payment due", dueSoon)}>
          <AlarmIcon
            fontSize="small"
            color={dueSoon.daysAway <= 2 ? "error" : "warning"}
            aria-label={describe("Payment due", dueSoon)}
            data-testid="billing-alert-due-soon"
          />
        </Tooltip>
      )}
      {closingSoon && (
        <Tooltip title={describe("Statement closes", closingSoon)}>
          <EventIcon
            fontSize="small"
            color="info"
            aria-label={describe("Statement closes", closingSoon)}
            data-testid="billing-alert-closing-soon"
          />
        </Tooltip>
      )}
    </Box>
  );
}
