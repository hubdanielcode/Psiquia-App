"use client";

import * as React from "react";

interface AssistantDrawerContextValue {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  toggleOpen: () => void;
  pendingCount: number;
  setPendingCount: (count: number) => void;
  isDashboardActive: boolean;
  setIsDashboardActive: (active: boolean) => void;
}

const AssistantDrawerContext =
  React.createContext<AssistantDrawerContextValue | null>(null);

export function AssistantDrawerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [pendingCount, setPendingCount] = React.useState(0);
  const [isDashboardActive, setIsDashboardActive] = React.useState(false);

  const toggleOpen = React.useCallback(() => {
    setIsOpen((prev) => !prev);
  }, []);

  const value = React.useMemo(
    () => ({
      isOpen,
      setIsOpen,
      toggleOpen,
      pendingCount,
      setPendingCount,
      isDashboardActive,
      setIsDashboardActive,
    }),
    [isOpen, toggleOpen, pendingCount, isDashboardActive]
  );

  return (
    <AssistantDrawerContext.Provider value={value}>
      {children}
    </AssistantDrawerContext.Provider>
  );
}

/**
 * Reads the Virtual Assistant drawer state and toggle actions from {@link AssistantDrawerProvider}.
 *
 * @returns Drawer open state and controls (`open`, `setOpen`, `openDrawer`, `closeDrawer`, `toggleDrawer`).
 * @throws {Error} When called outside of `AssistantDrawerProvider`.
 */
export function useAssistantDrawer() {
  const ctx = React.useContext(AssistantDrawerContext);
  if (!ctx) {
    throw new Error(
      "useAssistantDrawer must be used inside AssistantDrawerProvider"
    );
  }
  return ctx;
}
