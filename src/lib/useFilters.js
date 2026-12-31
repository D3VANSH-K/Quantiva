import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

/** Filters live in the address, so the back button and shared links keep them. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = useCallback(
    (changes) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          for (const [name, value] of Object.entries(changes)) {
            if (value) next.set(name, value);
            else next.delete(name);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return [params, set];
}
