import { useEffect, useState } from 'react';

/** Runs `load` whenever it changes and returns its result, ignoring runs that were replaced. */
export function useAsyncValue<T>(load: (() => Promise<T>) | null, errorMessage: string): T | null {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    if (!load) return;
    let cancelled = false;
    load().then(
      (result) => {
        if (!cancelled) setValue(() => result);
      },
      (error: unknown) => console.error(errorMessage, error)
    );
    return () => {
      cancelled = true;
    };
  }, [errorMessage, load]);

  return load ? value : null;
}
