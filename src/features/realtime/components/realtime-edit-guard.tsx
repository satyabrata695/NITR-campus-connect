"use client";

import * as React from "react";

interface RealtimeEditGuardContextValue {
  hasUnsavedChanges: boolean;
  setFormDirty: (formKey: string, dirty: boolean) => void;
}

const RealtimeEditGuardContext =
  React.createContext<RealtimeEditGuardContextValue>({
    hasUnsavedChanges: false,
    setFormDirty: () => {},
  });

export function RealtimeEditGuardProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [dirtyKeys, setDirtyKeys] = React.useState<Set<string>>(
    () => new Set()
  );

  const setFormDirty = React.useCallback((formKey: string, dirty: boolean) => {
    setDirtyKeys((prev) => {
      const has = prev.has(formKey);
      if (dirty === has) return prev;
      const next = new Set(prev);
      if (dirty) next.add(formKey);
      else next.delete(formKey);
      return next;
    });
  }, []);

  const value = React.useMemo(
    () => ({
      hasUnsavedChanges: dirtyKeys.size > 0,
      setFormDirty,
    }),
    [dirtyKeys, setFormDirty]
  );

  return (
    <RealtimeEditGuardContext.Provider value={value}>
      {children}
    </RealtimeEditGuardContext.Provider>
  );
}

export function useRealtimeEditGuard(): RealtimeEditGuardContextValue {
  return React.useContext(RealtimeEditGuardContext);
}

/**
 * Registers a form's dirty state so Realtime background refreshes never
 * silently overwrite unsaved edits in shopkeeper or admin workspaces.
 */
export function useRegisterUnsavedForm(formKey: string, isDirty: boolean) {
  const { setFormDirty } = useRealtimeEditGuard();
  React.useEffect(() => {
    setFormDirty(formKey, isDirty);
    return () => setFormDirty(formKey, false);
  }, [formKey, isDirty, setFormDirty]);
}
