'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import type { LucideIcon } from 'lucide-react';

export type DashboardPageHeaderConfig = {
  title?: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    icon?: LucideIcon;
    disabled?: boolean;
  };
};

type DashboardPageHeaderContextValue = {
  setHeader: (header: DashboardPageHeaderConfig | null) => void;
};

const DashboardPageHeaderContext = createContext<DashboardPageHeaderContextValue | null>(null);

export function DashboardPageHeaderProvider({
  setHeader,
  children,
}: DashboardPageHeaderContextValue & { children: ReactNode }) {
  const value = useMemo(() => ({ setHeader }), [setHeader]);

  return (
    <DashboardPageHeaderContext.Provider value={value}>
      {children}
    </DashboardPageHeaderContext.Provider>
  );
}

export function useDashboardPageHeader({ title, description, action }: DashboardPageHeaderConfig = {}) {
  const context = useContext(DashboardPageHeaderContext);
  const actionRef = useRef(action);
  actionRef.current = action;
  const label = action?.label;
  const icon = action?.icon;
  const disabled = action?.disabled;
  const handleAction = useCallback(() => actionRef.current?.onClick(), []);

  if (!context) {
    throw new Error('useDashboardPageHeader must be used within DashboardPageHeaderProvider');
  }

  useEffect(() => {
    context.setHeader({
      title,
      description,
      action: label ? { label, icon, disabled, onClick: handleAction } : undefined,
    });
    return () => context.setHeader(null);
  }, [context, description, disabled, handleAction, icon, label, title]);
}
