import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

/**
 * Remet le panier aux prix du jour, une fois, à l'ouverture de l'écran.
 *
 * Et le DIT : un prix qui change sans un mot ferait douter de tous les autres.
 */
export function useActualiserPanier(
  actualiser: () => Promise<{ modifies: string[]; retires: string[] }>,
) {
  const fait = useRef(false);
  useEffect(() => {
    if (fait.current) return;
    fait.current = true;
    void actualiser().then(({ modifies, retires }) => {
      if (retires.length > 0) {
        toast.warning(`Plus en vente, retiré du panier : ${retires.join(', ')}.`);
      }
      if (modifies.length > 0) {
        toast.info(`Prix ou quantité minimum mis à jour : ${modifies.join(', ')}.`);
      }
    });
  }, [actualiser]);
}
