import Account from "../model/Account";

/**
 * Label for an account in pickers: "chase_brian (1234)".
 * Falls back to the bare accountNameOwner when there is no moniker.
 */
export function formatAccountLabel(
  account: Pick<Account, "accountNameOwner" | "moniker"> | null | undefined,
): string {
  const name = account?.accountNameOwner || "";
  const moniker = account?.moniker?.trim();
  return moniker ? `${name} (${moniker})` : name;
}
