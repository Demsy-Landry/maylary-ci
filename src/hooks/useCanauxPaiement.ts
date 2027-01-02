import { useEffect, useState } from 'react';
import { supabase, CANAUX_PAIEMENT_TABLE, type CanalPaiement } from '@/lib/supabase';

/**
 * Les moyens de paiement actifs. `null` tant qu'on ne sait pas.
 *
 * La base ne les donne qu'à un compte connecté : on attend donc de l'être,
 * sinon une liste vide passerait pour « aucun moyen de paiement ».
 */
export function useCanauxPaiement(actif: boolean): CanalPaiement[] | null {
  const [canaux, setCanaux] = useState<CanalPaiement[] | null>(null);
  useEffect(() => {
    if (!actif) return;
    let annule = false;
    void supabase
      .from(CANAUX_PAIEMENT_TABLE)
      .select('*')
      .eq('actif', true)
      .order('ordre')
      .order('created_at')
      .then(({ data }) => {
        if (!annule) setCanaux((data as CanalPaiement[]) ?? []);
      });
    return () => {
      annule = true;
    };
  }, [actif]);
  return canaux;
}
