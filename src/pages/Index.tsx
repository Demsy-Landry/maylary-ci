import { useEffect, useState } from 'react';
import { Plane, Ship, Truck } from 'lucide-react';
import PublicHeaderImport from '@/components/PublicHeaderImport';
import EmplacementPublicitaire from '@/components/EmplacementPublicitaire';
import BandeServices from '@/components/BandeServices';
import SensDuVoyage from '@/components/SensDuVoyage';
import SiteFooter from '@/components/SiteFooter';
import { VISUELS_MARQUE_TABLE, supabase } from '@/lib/supabase';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';

/* Les mêmes photographies qu'avant, réencodées en WebP et servies par le site :
   les deux ouvertures passent de 465 à 87 Ko. */
const OUVERTURE_IMPORT = '/visuels/trajet-ouverture-import-maritime.webp';
const OUVERTURE_EXPORT = '/visuels/trajet-ouverture-export-aerien.webp';

/**
 * Le bandeau d'accueil peut être remplacé depuis la base, sans redéploiement.
 *
 * Les visuels de marque sont produits dans Canva et rapatriés dans le stockage.
 * Tant qu'un visuel n'a pas été activé par quelqu'un qui l'a regardé, l'écran
 * garde celui d'origine : une image jamais vue ne s'affiche pas d'elle-même.
 */
function useVisuelMarque(cle: string, defaut: string): string {
  const [url, setUrl] = useState(defaut);
  useEffect(() => {
    supabase
      .from(VISUELS_MARQUE_TABLE)
      .select('url')
      .eq('cle', cle)
      .eq('actif', true)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.url) setUrl(data.url as string);
      });
  }, [cle]);
  return url;
}

const MODES_TRANSPORT = [
  { cle: 'maritime', nom: 'Maritime', image: '/visuels/trajet-mode-maritime.webp', icone: Ship },
  { cle: 'aerien', nom: 'Aérien', image: '/visuels/trajet-mode-aerien.webp', icone: Plane },
  { cle: 'routier', nom: 'Routier', image: '/visuels/trajet-mode-routier.webp', icone: Truck },
];

export default function Index() {
  useReferencement(PAGES['/services']);
  const ouverture = useVisuelMarque('accueil_hero', OUVERTURE_IMPORT);

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderImport />
      <main className="entree-page">
        <SensDuVoyage images={{ import: ouverture, export: OUVERTURE_EXPORT }} />

        {/* Trois transports, et la mer deux fois plus large : c'est par elle que
            passe le groupage. */}
        <section className="mx-auto max-w-screen-xl px-4 pb-16 sm:px-6 sm:pb-24">
          <div className="grid gap-3 sm:grid-cols-4" data-revele-cascade>
            {MODES_TRANSPORT.map((m, i) => {
              const Icone = m.icone;
              return (
                <div
                  key={m.cle}
                  className={`cadre-zoom relative h-52 rounded-xl bg-foreground sm:h-80 ${i === 0 ? 'sm:col-span-2' : ''}`}
                >
                  <img
                    src={m.image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[oklch(0.15_0.02_250/0.8)] to-transparent to-60%" />
                  <p className="absolute bottom-4 left-5 flex items-center gap-2.5 font-display text-2xl font-bold text-white">
                    <Icone className="h-6 w-6 text-primary" aria-hidden />
                    {m.nom}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <BandeServices />
        <div className="mx-auto max-w-screen-xl px-4 sm:px-6">
          <EmplacementPublicitaire code="accueil_bas" />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
