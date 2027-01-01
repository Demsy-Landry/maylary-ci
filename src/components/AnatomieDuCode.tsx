/**
 * Ce que raconte un code douanier, chiffre après chiffre.
 *
 * « Position tarifaire » ne dit rien à qui n'est pas du métier. Un code se lit
 * pourtant comme une adresse : le chapitre, la position, la sous-position. On
 * en déplie un vrai, sous les yeux du visiteur.
 *
 * D'OÙ VIENNENT LES MOTS
 *
 * Les libellés du chapitre 85 et de la position 85.09 sont ceux du Système
 * harmonisé. La désignation à dix chiffres et le taux sont LUS EN BASE, dans le
 * tarif chargé : si la lecture échoue, le taux ne s'affiche pas. Il n'est
 * jamais écrit en dur — un taux périmé sur la vitrine du service qui promet
 * l'exactitude serait le pire des défauts.
 */
import { useEffect, useState } from 'react';
import { supabase, TEC_TABLE } from '@/lib/supabase';

const CODE = '8509.40.00.00';

export default function AnatomieDuCode() {
  const [ligne, setLigne] = useState<{ designation: string; taux_dd: number } | null>(null);

  useEffect(() => {
    void supabase
      .from(TEC_TABLE)
      .select('designation, taux_dd')
      .eq('code_hs', CODE)
      .maybeSingle()
      .then(({ data }) => setLigne((data as typeof ligne) ?? null));
  }, []);

  const etages = [
    { chiffres: '85', nom: 'Chapitre', texte: 'Machines, appareils et matériels électriques' },
    { chiffres: '09', nom: 'Position', texte: 'Appareils électromécaniques à usage domestique' },
    {
      chiffres: '40',
      nom: 'Sous-position',
      texte: ligne
        ? ligne.designation.replace(/^[-\s]+/, '').replace(/- /g, '-')
        : 'Broyeurs et mélangeurs pour aliments ; presse-fruits et presse-légumes',
    },
  ];

  return (
    <figure className="rideau rounded-xl bg-[oklch(0.15_0.02_250/0.82)] p-5 text-white ring-1 ring-white/10 backdrop-blur-sm sm:p-7">
      <figcaption className="text-sm text-white/80">
        Un mixeur de cuisine, vu par la douane
      </figcaption>
      <p className="mt-3 flex items-baseline gap-1 font-display text-[2.6rem] font-extrabold leading-none tabular-nums sm:text-6xl">
        <span>85</span>
        <span className="text-primary">09</span>
        <span>.40</span>
        <span className="text-white/45">.00.00</span>
      </p>
      <ol className="mt-5 divide-y divide-white/15 border-t border-white/15">
        {etages.map((e) => (
          <li key={e.nom} className="grid grid-cols-[3rem_1fr] gap-3 py-3">
            <span className="font-display text-2xl font-bold leading-none tabular-nums text-primary">
              {e.chiffres}
            </span>
            <span>
              <span className="block text-xs text-white/70">{e.nom}</span>
              <span className="block text-sm leading-snug">{e.texte}</span>
            </span>
          </li>
        ))}
      </ol>
      {ligne && (
        <p className="mt-2 flex items-baseline justify-between gap-3 border-t border-white/15 pt-4 text-sm">
          Droit de douane inscrit au tarif
          <span className="font-display text-3xl font-extrabold tabular-nums text-primary">
            {Number(ligne.taux_dd).toLocaleString('fr-FR')} %
          </span>
        </p>
      )}
    </figure>
  );
}
