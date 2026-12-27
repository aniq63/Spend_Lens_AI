import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import type { ReceiptDraft } from '@/types/receipt';

interface ReceiptDraftContextValue {
  draft: ReceiptDraft | null;
  setDraft: (draft: ReceiptDraft | null) => void;
  clearDraft: () => void;
}

const ReceiptDraftContext = createContext<ReceiptDraftContextValue | undefined>(
  undefined
);

export function ReceiptDraftProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraftState] = useState<ReceiptDraft | null>(null);

  const setDraft = useCallback((next: ReceiptDraft | null) => {
    setDraftState(next);
  }, []);

  const clearDraft = useCallback(() => {
    setDraftState(null);
  }, []);

  const value = useMemo<ReceiptDraftContextValue>(
    () => ({ draft, setDraft, clearDraft }),
    [draft, setDraft, clearDraft]
  );

  return (
    <ReceiptDraftContext.Provider value={value}>
      {children}
    </ReceiptDraftContext.Provider>
  );
}

export function useReceiptDraft(): ReceiptDraftContextValue {
  const context = useContext(ReceiptDraftContext);

  if (!context) {
    throw new Error('useReceiptDraft must be used inside a ReceiptDraftProvider.');
  }

  return context;
}
