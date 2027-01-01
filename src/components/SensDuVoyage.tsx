/**
 * Importer, exporter : la même route, parcourue dans un sens ou dans l'autre.
 *
 * La page présentait deux ouvertures, deux « comment ça marche » et deux
 * « pourquoi nous », toutes sur le même moule : seize cartes identiques qu'il
 * fallait dérouler pour trouver la moitié qui nous concerne. Or un visiteur
 * sait dans quel sens va sa marchandise. On lui pose la question, et toute la
 * scène se retourne : la photographie, la promesse, les étapes, les raisons.
 *
 * Les deux versions restent dans la page (`hidden`) : un moteur de recherche
 * lit l'import ET l'export, même si l'écran n'en montre qu'un.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  ClipboardList,
  PackageSearch,
  Send,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export type Sens = 'import' | 'export';

interface Voyage {
  onglet: string;
  depart: string;
  arrivee: string;
  titre: string;
  texte: string;
  action: string;
  lien: string;
  etapes: { icone: LucideIcon; titre: string; texte: string }[];
  raisons: { titre: string; texte: string }[];
}

const VOYAGES: Record<Sens, Voyage> = {
  import: {
    onglet: 'J’importe',
    depart: 'Le monde',
    arrivee: 'Abidjan',
    titre: 'Achetez n’importe où. On s’occupe de tout, jusqu’à votre porte.',
    texte:
      'Recherche du fournisseur, achat, transport international, douane et livraison : une seule demande, un devis clair, pour les particuliers comme pour les entreprises.',
    action: 'Faire une demande d’import',
    lien: '/import/nouvelle-demande',
    etapes: [
      {
        icone: PackageSearch,
        titre: 'Vous décrivez',
        texte: 'Un produit, un lien, une photo — chez n’importe quel fournisseur, dans n’importe quel pays.',
      },
      {
        icone: Calculator,
        titre: 'Nous chiffrons',
        texte: 'Marchandise, transport international, assurance, douane et transit local, en un seul devis.',
      },
      {
        icone: CheckCircle2,
        titre: 'Vous validez',
        texte: 'Devis accepté, nous lançons l’achat et toute la logistique.',
      },
      {
        icone: Truck,
        titre: 'Nous livrons',
        texte: 'Vous suivez chaque étape jusqu’à vos locaux, partout en Côte d’Ivoire.',
      },
    ],
    raisons: [
      {
        titre: 'La douane est notre métier',
        texte:
          'Nous préparons le dossier de bout en bout ; la déclaration est déposée par un commissionnaire agréé partenaire.',
      },
      {
        titre: 'Tous les transports, tous les incoterms',
        texte: 'Aérien, maritime ou routier ; EXW, FOB, CIF, DDP… selon votre besoin.',
      },
      {
        titre: 'Vos documents au même endroit',
        texte: 'Factures, connaissements, déclarations : centralisés et accessibles depuis votre compte.',
      },
      {
        titre: 'Particuliers et entreprises',
        texte: 'La même demande, que vous achetiez pour vous ou pour approvisionner votre société.',
      },
    ],
  },
  export: {
    onglet: 'J’exporte',
    depart: 'Abidjan',
    arrivee: 'Le monde',
    titre: 'Vous produisez en Côte d’Ivoire ? Vendez au monde entier.',
    texte:
      'Collecte, dédouanement à l’export, transport international, certificats et livraison à votre acheteur : un seul devis, un seul interlocuteur.',
    action: 'Faire une demande d’export',
    lien: '/export/nouvelle-demande',
    etapes: [
      {
        icone: ClipboardList,
        titre: 'Vous décrivez',
        texte: 'Produit, quantité, pays de destination, et votre acheteur si vous en avez déjà un.',
      },
      {
        icone: Calculator,
        titre: 'Nous chiffrons',
        texte: 'Transport local, douane export, transport international, assurance et certifications.',
      },
      {
        icone: CheckCircle2,
        titre: 'Vous validez',
        texte: 'Devis accepté, nous lançons la collecte de votre marchandise.',
      },
      {
        icone: Send,
        titre: 'Nous acheminons',
        texte: 'Vous suivez l’envoi jusqu’à la livraison, où que soit votre acheteur.',
      },
    ],
    raisons: [
      {
        titre: 'Pas besoin d’un réseau à l’étranger',
        texte: 'Nous tenons la logistique jusqu’à l’acheteur.',
      },
      {
        titre: 'Les certificats, pris en charge',
        texte: 'Certificat d’origine, certificat phytosanitaire, déclaration d’exportation.',
      },
      {
        titre: 'Le transport qui convient au produit',
        texte: 'Aérien, maritime ou routier, selon la nature et la destination de la marchandise.',
      },
      {
        titre: 'Les mêmes équipes qu’à l’import',
        texte: 'Un seul partenaire pour tout votre commerce international.',
      },
    ],
  },
};

const SENS: Sens[] = ['import', 'export'];

export default function SensDuVoyage({ images }: { images: Record<Sens, string> }) {
  const [sens, setSens] = useState<Sens>('import');

  return (
    <>
      <section className="relative overflow-hidden bg-foreground text-white">
        {/* Les deux photographies sont superposées ; celle de l'export coulisse
            par-dessus l'autre, et se retire de la même façon. */}
        <img src={images.import} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <img
          src={images.export}
          alt=""
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-[clip-path] duration-[850ms] ease-[cubic-bezier(0.7,0,0.15,1)]"
          style={{ clipPath: sens === 'export' ? 'inset(0)' : 'inset(0 0 0 100%)' }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[oklch(0.15_0.02_250/0.94)] via-[oklch(0.15_0.02_250/0.66)] to-[oklch(0.15_0.02_250/0.2)]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[oklch(0.15_0.02_250)] to-transparent" />

        <div className="relative mx-auto max-w-screen-xl px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-14">
          <div
            role="tablist"
            aria-label="Sens du voyage"
            className="relative inline-grid grid-cols-2 rounded-full bg-black/45 p-1 backdrop-blur"
          >
            <span
              aria-hidden
              className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-primary transition-transform duration-500 ease-[cubic-bezier(0.3,0,0.1,1)]"
              style={{ transform: sens === 'export' ? 'translateX(100%)' : 'none' }}
            />
            {SENS.map((s) => (
              <button
                key={s}
                id={`onglet-${s}`}
                role="tab"
                type="button"
                aria-selected={sens === s}
                aria-controls={`voyage-${s}`}
                tabIndex={sens === s ? 0 : -1}
                onClick={() => setSens(s)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  const autre = s === 'import' ? 'export' : 'import';
                  setSens(autre);
                  document.getElementById(`onglet-${autre}`)?.focus();
                }}
                className={`relative rounded-full px-5 py-2.5 font-display text-base font-bold transition-colors duration-300 sm:px-7 ${
                  sens === s ? 'text-primary-foreground' : 'text-white/85 hover:text-white'
                }`}
              >
                {VOYAGES[s].onglet}
              </button>
            ))}
          </div>

          {SENS.map((s) => {
            const v = VOYAGES[s];
            const Titre = s === 'import' ? 'h1' : 'h2';
            return (
              <div key={s} id={`voyage-${s}`} role="tabpanel" aria-labelledby={`onglet-${s}`} hidden={sens !== s}>
                <div className="texte-arrive min-h-[19rem] max-w-3xl pt-8 sm:min-h-[20rem] sm:pt-12">
                  <Titre className="font-display text-[2.3rem] font-extrabold leading-[1.02] tracking-tight text-balance sm:text-6xl">
                    {v.titre}
                  </Titre>
                  <p className="mt-5 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">{v.texte}</p>
                  <Button asChild size="lg" className="mt-7 h-12 text-base">
                    <Link to={v.lien}>
                      {v.action}
                      <ArrowRight className="ml-1 h-4 w-4" />
                    </Link>
                  </Button>
                </div>

                <div className="mt-10 sm:mt-14">
                  <div className="flex items-center gap-4 font-display text-lg font-bold text-primary sm:text-2xl">
                    {v.depart}
                    <span aria-hidden className="route-active h-[3px] flex-1" />
                    {v.arrivee}
                  </div>
                  <ol className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
                    {v.etapes.map((e) => {
                      const Icone = e.icone;
                      return (
                        <li key={e.titre} className="flex gap-3.5 lg:block">
                          <Icone className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden />
                          <div>
                            <h3 className="font-display text-lg font-bold leading-tight lg:mt-3">{e.titre}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-white/80">{e.texte}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-screen-xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
          <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
            {sens === 'import' ? 'Pourquoi nous confier vos achats' : 'Pourquoi nous confier vos ventes'}
          </h2>
          {SENS.map((s) => (
            <dl key={s} hidden={sens !== s} className="divide-y border-y">
              {VOYAGES[s].raisons.map((r) => (
                <div key={r.titre} className="grid gap-1 py-5 sm:grid-cols-[1fr_1.35fr] sm:gap-6">
                  <dt className="font-display text-lg font-bold leading-snug text-foreground">{r.titre}</dt>
                  <dd className="leading-relaxed text-muted-foreground">{r.texte}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
      </section>
    </>
  );
}
