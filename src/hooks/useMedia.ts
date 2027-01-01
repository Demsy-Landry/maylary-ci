import { useSyncExternalStore } from 'react';

/** Vrai tant que la requête média est satisfaite, et suit ses changements. */
export function useMedia(requete: string): boolean {
  return useSyncExternalStore(
    (prevenir) => {
      const m = window.matchMedia(requete);
      m.addEventListener('change', prevenir);
      return () => m.removeEventListener('change', prevenir);
    },
    () => window.matchMedia(requete).matches,
  );
}
