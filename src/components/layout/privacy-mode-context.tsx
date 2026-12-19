"use client";

import * as React from "react";

const STORAGE_KEY = "psiquia_discreet_mode_v1";

interface PrivacyModeContextValue {
  isDiscreet: boolean;
  toggleDiscreet: () => void;
  setDiscreet: (next: boolean) => void;
}

const PrivacyModeContext = React.createContext<PrivacyModeContextValue>({
  isDiscreet: false,
  toggleDiscreet: () => {},
  setDiscreet: () => {},
});

export function PrivacyModeProvider({ children }: { children: React.ReactNode }) {
  const [isDiscreet, setIsDiscreetState] = React.useState(false);

  const applyDiscreet = React.useCallback((next: boolean) => {
    setIsDiscreetState(next);
    if (typeof document !== "undefined") {
      if (next) {
        document.documentElement.setAttribute("data-discreet", "true");
      } else {
        document.documentElement.removeAttribute("data-discreet");
      }
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore private browsing storage restrictions
      }
    }
  }, []);

  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1") {
        applyDiscreet(true);
      }
    } catch {
      // Ignore
    }
  }, [applyDiscreet]);

  // Keyboard shortcut: Alt+D toggles Modo Discreto quickly when sharing screen
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === "d") {
        event.preventDefault();
        applyDiscreet(!isDiscreet);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDiscreet, applyDiscreet]);

  const toggleDiscreet = React.useCallback(() => {
    applyDiscreet(!isDiscreet);
  }, [isDiscreet, applyDiscreet]);

  const value = React.useMemo(() => ({ isDiscreet, toggleDiscreet, setDiscreet: applyDiscreet }), [isDiscreet, toggleDiscreet, applyDiscreet]);

  return <PrivacyModeContext.Provider value={value}>{children}</PrivacyModeContext.Provider>;
}

/**
 * Reads the clinic privacy mode (*Modo Discreto*) state and toggle helpers from {@link PrivacyModeProvider}.
 *
 * @returns Current discreet mode flag (`isDiscreet`) and update callbacks (`toggleDiscreet`, `setDiscreet`).
 */
export function usePrivacyMode() {
  return React.useContext(PrivacyModeContext);
}
