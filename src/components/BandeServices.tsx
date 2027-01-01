import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PackageSearch,
  Ship,
  ShoppingBag,
  Building2,
  Search,
  Store,
  type LucideIcon,
} from 'lucide-react';
import { STORAGE_PUBLIC_URL } from '@/lib/supabase';

const STORAGE_BASE = `${STORAGE_PUBLIC_URL}/app_e08c374bc4_produit_photos/accueil`;

interface Service {
  to: string;
  titre: string;
  phrase: string;
  icone: LucideIcon;
  image: string;
  /** Le nom court, pour une tuile étroite. */
  court: string;
  /** Une ligne d'explication, pour qui ne connaît pas le mot. */
  sous: string;
}

/**
 * Les six métiers de MayLary Group, dans l'ordre où ils comptent pour un visiteur qui
 * arrive : ce qu'il vient chercher d'abord, puis ce qu'il ne savait pas qu'on
 * faisait.
 */
const SERVICES: Service[] = [
  {
    to: '/import/nouvelle-demande',
    titre: 'Importer',
    court: 'Importer',
    sous: 'Faire venir une marchandise',
    phrase:
      "Achetez chez n'importe quel fournisseur dans le monde. Marchandise, fret, assurance, douane et livraison : un seul devis, un seul interlocuteur.",
    icone: PackageSearch,
    image: `${STORAGE_BASE}/service-importer.jpg`,
  },
  {
    to: '/export/nouvelle-demande',
    titre: 'Exporter',
    court: 'Exporter',
    sous: 'Expédier depuis la Côte d’Ivoire',
    phrase:
      "Vendez votre production ivoirienne à l'étranger. Nous montons le dossier, la logistique et les documents d'exportation.",
    icone: Ship,
    image: `${STORAGE_BASE}/service-exporter.jpg`,
  },
  {
    to: '/boutique',
    titre: 'Boutique',
    court: 'Boutique',
    sous: 'Acheter en ligne',
    phrase:
      "Un catalogue prêt à l'achat, au prix réel : le fret est affiché à part, jamais caché dans le prix de l'article.",
    icone: ShoppingBag,
    image: `${STORAGE_BASE}/service-boutique.jpg`,
  },
  {
    to: '/catalogue',
    titre: 'Espace Pro',
    court: 'Espace Pro',
    sous: 'Équiper votre entreprise',
    phrase:
      "Équipement professionnel par rayon — outillage, mobilier, électricité, informatique — chiffré pour votre entreprise.",
    icone: Building2,
    image: `${STORAGE_BASE}/service-espace-pro.jpg`,
  },
  {
    to: '/boutique/sourcing',
    titre: 'Sourcing sur demande',
    court: 'Sourcing',
    sous: 'Nous cherchons pour vous',
    phrase:
      "L'article que vous cherchez n'est pas au catalogue ? Décrivez-le : nous allons le chercher chez le fournisseur et nous vous chiffrons.",
    icone: Search,
    // Visuel fourni par le fondateur, servi par le site : le sourcing se
    // montre au moment du choix — des références posées côte à côte et
    // quelqu'un qui arbitre.
    image: '/visuels/sourcing-selection.jpg',
  },
  {
    to: '/vendre',
    titre: 'Vendre sur MayLary Group',
    court: 'Vendre',
    sous: 'Ouvrir votre boutique',
    phrase:
      "Entreprise ivoirienne ? Ouvrez votre boutique sans abonnement : vous êtes payé, nous prenons une commission sur la vente.",
    icone: Store,
    image: `${STORAGE_BASE}/service-vendre.jpg`,
  },
];

/**
 * Tous les métiers, d'un seul regard.
 *
 * Six cartes égales se lisaient comme une liste. Ici les six photographies
 * tiennent sur une ligne, et celle qu'on approche s'ouvre : on feuillette les
 * métiers sans quitter la page. Sur téléphone, où l'on ne survole rien, six
 * tuiles montrent toute l'offre sans dérouler.
 */
export default function BandeServices() {
  const [ouvert, setOuvert] = useState(0);

  return (
    <section className="bg-foreground text-white">
      <div className="mx-auto max-w-screen-xl px-4 py-14 sm:px-6 sm:py-20">
        <h2 className="max-w-2xl font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          Six métiers, un seul interlocuteur
        </h2>

        {/* ORDINATEUR : six panneaux côte à côte, celui qu'on survole s'ouvre.
            Le clavier fait pareil : chaque panneau s'ouvre en recevant le focus. */}
        <div className="panneaux mt-8 max-lg:!hidden">
          {SERVICES.map((s, i) => {
            const Icone = s.icone;
            return (
              <Link
                key={s.to}
                to={s.to}
                data-ouvert={ouvert === i ? '' : undefined}
                onPointerEnter={() => setOuvert(i)}
                onFocus={() => setOuvert(i)}
                className="panneau"
              >
                <img
                  src={s.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.15_0.02_250/0.95)] via-[oklch(0.15_0.02_250/0.35)] to-[oklch(0.15_0.02_250/0.1)]" />
                <span
                  aria-hidden
                  className="panneau-titre absolute inset-x-0 bottom-5 flex justify-center font-display text-xl font-bold [writing-mode:vertical-rl]"
                >
                  <span className="rotate-180">{s.court}</span>
                </span>
                <div className="panneau-texte absolute bottom-0 left-0 w-[31rem] p-7">
                  <p className="flex items-center gap-3 font-display text-3xl font-bold">
                    <Icone className="h-7 w-7 text-primary" aria-hidden />
                    {s.titre}
                  </p>
                  <p className="mt-2.5 leading-relaxed text-white/85">{s.phrase}</p>
                </div>
              </Link>
            );
          })}
        </div>

        {/* TÉLÉPHONE ET TABLETTE : six tuiles, toute l'offre en un écran. */}
        <div className="mt-7 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:hidden" data-revele-cascade>
          {SERVICES.map((s) => {
            const Icone = s.icone;
            return (
              <Link key={s.to} to={s.to} className="relative block h-52 overflow-hidden rounded-xl sm:h-60">
                <img
                  src={s.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.15_0.02_250/0.95)] via-[oklch(0.15_0.02_250/0.4)] to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-3.5">
                  <Icone className="h-5 w-5 text-primary" aria-hidden />
                  <p className="mt-1.5 font-display text-lg font-bold leading-tight">{s.court}</p>
                  <p className="mt-0.5 text-xs leading-snug text-white/85">{s.sous}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
