import React from "react";

// Mock all MUI icons as simple div elements with data-testid
const createMockIcon = (name: string) => {
  return React.forwardRef<HTMLDivElement, any>((props, ref) =>
    React.createElement("div", {
      ...props,
      ref,
      "data-testid": name,
      role: "button",
    }),
  );
};

export const AddRoundedIcon = createMockIcon("AddRoundedIcon");
export const CheckCircleIcon = createMockIcon("CheckCircleIcon");
export const PendingIcon = createMockIcon("PendingIcon");
export const ScheduleIcon = createMockIcon("ScheduleIcon");
export const ContentCopyIcon = createMockIcon("ContentCopyIcon");
export const SwapVertIcon = createMockIcon("SwapVertIcon");
export const DeleteRoundedIcon = createMockIcon("DeleteRoundedIcon");
export const DeleteIcon = createMockIcon("DeleteIcon");
export const CheckIcon = createMockIcon("CheckIcon");
export const EditIcon = createMockIcon("EditIcon");
export const SaveIcon = createMockIcon("SaveIcon");
export const CancelIcon = createMockIcon("CancelIcon");
export const ErrorOutlined = createMockIcon("ErrorOutlined");
export const Refresh = createMockIcon("Refresh");

// USDAmountInput's sign toggle icons. No role here: they sit inside an
// IconButton, and a second "button" role would change button queries.
const createDecorativeIcon = (name: string) =>
  React.forwardRef<HTMLSpanElement, any>((props, ref) =>
    React.createElement("span", { ...props, ref, "data-testid": name }),
  );
export const AddCircle = createDecorativeIcon("AddCircleIcon");
export const RemoveCircle = createDecorativeIcon("RemoveCircleIcon");

// Default export for any icon not explicitly mocked
export default createMockIcon("DefaultIcon");
