import React, { useState } from "react";
import {
  Card,
  CardContent,
  Box,
  Typography,
  Chip,
  IconButton,
  Menu,
  MenuItem,
  useTheme,
} from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import CreditCardIcon from "@mui/icons-material/CreditCard";
import HomeIcon from "@mui/icons-material/Home";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import { useRouter } from "next/navigation";
import Account from "../model/Account";
import { isAssetAccount } from "../model/AccountTypeUtils";
import BillingAlertIcons from "./BillingAlertIcons";
import ValidationDateBadge from "./ValidationDateBadge";

type AccountCardProps = {
  account: Account;
  onEdit?: (account: Account) => void;
  onDelete?: (account: Account) => void;
};

export default function AccountCard({
  account,
  onEdit,
  onDelete,
}: AccountCardProps) {
  const theme = useTheme();
  const router = useRouter();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const menuOpen = Boolean(anchorEl);

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = (event?: React.MouseEvent) => {
    event?.stopPropagation();
    setAnchorEl(null);
  };

  const handleEdit = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleMenuClose();
    onEdit?.(account);
  };

  const handleDelete = (event: React.MouseEvent) => {
    event.stopPropagation();
    handleMenuClose();
    onDelete?.(account);
  };

  const handleCardClick = () => {
    router.push(`/finance/transactions/${account.accountNameOwner}`);
  };

  const isAsset = isAssetAccount(account.accountType);
  const isActive = account.activeStatus;

  const getAccountIcon = () => {
    const type = account.accountType;
    if (
      [
        "brokerage",
        "retirement_401k",
        "retirement_ira",
        "retirement_roth",
        "pension",
      ].includes(type)
    )
      return <TrendingUpIcon fontSize="small" />;
    if (["mortgage", "auto_loan", "student_loan"].includes(type))
      return <HomeIcon fontSize="small" />;
    if (["savings", "checking", "money_market", "certificate"].includes(type))
      return <AccountBalanceIcon fontSize="small" />;
    return isAsset ? (
      <AccountBalanceWalletIcon fontSize="small" />
    ) : (
      <CreditCardIcon fontSize="small" />
    );
  };

  const formatCurrency = (value: number) =>
    value?.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
    }) || "$0.00";

  return (
    <Card
      sx={{
        height: "100%",
        transition: "all 0.3s ease-in-out",
        cursor: "pointer",
        position: "relative",
        "&:hover": {
          transform: "translateY(-4px)",
          boxShadow:
            "0 12px 24px -4px rgba(0, 0, 0, 0.4), 0 8px 16px -4px rgba(0, 0, 0, 0.3)",
        },
        border: `1px solid ${theme.palette.divider}`,
      }}
      onClick={handleCardClick}
    >
      <CardContent
        sx={{ p: 3, height: "100%", display: "flex", flexDirection: "column" }}
      >
        {/* Header: Type Icon + Actions Menu */}
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            mb: 2,
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: "10px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: isAsset
                  ? `${theme.palette.primary.main}20`
                  : `${theme.palette.secondary.main}20`,
                color: isAsset
                  ? theme.palette.primary.main
                  : theme.palette.secondary.main,
              }}
            >
              {getAccountIcon()}
            </Box>
            <Chip
              label={account.accountType}
              size="small"
              sx={{
                textTransform: "capitalize",
                fontWeight: 600,
                backgroundColor: isAsset
                  ? `${theme.palette.primary.main}20`
                  : `${theme.palette.secondary.main}20`,
                color: isAsset
                  ? theme.palette.primary.main
                  : theme.palette.secondary.main,
              }}
            />
          </Box>

          <IconButton
            size="small"
            onClick={handleMenuOpen}
            sx={{
              "&:hover": {
                backgroundColor: `${theme.palette.primary.main}20`,
              },
            }}
          >
            <MoreVertIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Account Name + billing alerts */}
        <Box sx={{ display: "flex", alignItems: "center", mb: 1, minWidth: 0 }}>
          <Typography
            variant="h6"
            sx={{
              fontWeight: 600,
              color: theme.palette.text.primary,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {account.accountNameOwner}
          </Typography>
          <BillingAlertIcons account={account} />
        </Box>

        {/* Moniker + Status */}
        <Box sx={{ display: "flex", gap: 1, mb: 3, alignItems: "center" }}>
          {account.moniker && (
            <Chip
              label={account.moniker}
              size="small"
              variant="outlined"
              sx={{
                borderRadius: "6px",
                fontWeight: 500,
                fontSize: "0.75rem",
              }}
            />
          )}
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            {isActive ? (
              <>
                <CheckCircleIcon
                  sx={{ fontSize: 16, color: theme.palette.success.main }}
                />
                <Typography
                  variant="caption"
                  sx={{ color: theme.palette.success.main, fontWeight: 600 }}
                >
                  Active
                </Typography>
              </>
            ) : (
              <>
                <CancelIcon
                  sx={{ fontSize: 16, color: theme.palette.error.main }}
                />
                <Typography
                  variant="caption"
                  sx={{ color: theme.palette.error.main, fontWeight: 600 }}
                >
                  Inactive
                </Typography>
              </>
            )}
          </Box>
        </Box>

        {/* Financial Metrics */}
        <Box sx={{ flex: 1, mb: 2 }}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 2,
            }}
          >
            <Box>
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.text.secondary,
                  textTransform: "uppercase",
                  fontSize: "0.65rem",
                  fontWeight: 600,
                  letterSpacing: "0.05em",
                }}
              >
                Cleared
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  color: theme.palette.success.main,
                  fontSize: "0.875rem",
                }}
              >
                {formatCurrency(account.cleared || 0)}
              </Typography>
            </Box>
            <Box>
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.text.secondary,
                  textTransform: "uppercase",
                  fontSize: "0.65rem",
                  fontWeight: 600,
                  letterSpacing: "0.05em",
                }}
              >
                Outstanding
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  color: theme.palette.warning.main,
                  fontSize: "0.875rem",
                }}
              >
                {formatCurrency(account.outstanding || 0)}
              </Typography>
            </Box>
            <Box>
              <Typography
                variant="caption"
                sx={{
                  color: theme.palette.text.secondary,
                  textTransform: "uppercase",
                  fontSize: "0.65rem",
                  fontWeight: 600,
                  letterSpacing: "0.05em",
                }}
              >
                Future
              </Typography>
              <Typography
                variant="body2"
                sx={{
                  fontWeight: 600,
                  color: theme.palette.info?.main || theme.palette.primary.main,
                  fontSize: "0.875rem",
                }}
              >
                {formatCurrency(account.future || 0)}
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* Footer: Validation Date */}
        <Box
          sx={{
            pt: 2,
            borderTop: `1px solid ${theme.palette.divider}`,
            display: "flex",
            alignItems: "center",
            gap: 1,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              color: theme.palette.text.secondary,
              fontSize: "0.7rem",
            }}
          >
            Last validated:
          </Typography>
          <Typography
            component="div"
            variant="caption"
            sx={{ color: theme.palette.text.secondary, fontSize: "0.7rem" }}
          >
            <ValidationDateBadge validationDate={account.validationDate} />
          </Typography>
        </Box>
      </CardContent>

      {/* Actions Menu */}
      <Menu
        anchorEl={anchorEl}
        open={menuOpen}
        onClose={() => handleMenuClose()}
        onClick={(e) => e.stopPropagation()}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              minWidth: 150,
            },
          },
        }}
      >
        <MenuItem onClick={handleEdit}>Edit Account</MenuItem>
        <MenuItem
          onClick={handleDelete}
          sx={{ color: theme.palette.error.main }}
        >
          Delete Account
        </MenuItem>
      </Menu>
    </Card>
  );
}
