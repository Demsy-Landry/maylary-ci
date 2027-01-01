/**
 * De l'usine à votre porte, au rythme du défilement.
 *
 * Quatre cartes côte à côte disaient la même chose sans rien faire ressentir :
 * le métier de la maison est un TRAJET, et un trajet se parcourt. L'écran se
 * fige, et c'est le doigt qui fait avancer la marchandise — chaque photographie
 * vient recouvrir la précédente, la route se remplit, l'étape change.
 *
 * LE COÛT
 *
 * Un seul écouteur, actif uniquement quand la scène est à l'écran, et qui
 * n'écrit qu'une variable CSS. Les quatre photos pèsent 190 Ko ensemble — la
 * moitié de ce que pesait auparavant la seule photo maritime.
 *
 * SANS MOUVEMENT
 *
 * Qui a demandé moins d'animation reçoit les quatre étapes l'une sous l'autre,
 * sans écran figé : même contenu, même ordre.
 */
import { useEffect, useRef, useState } from 'react';
import { FileCheck2, House, PackageSearch, Plane, type LucideIcon } from 'lucide-react';
import { useMedia } from '@/hooks/useMedia';

interface Etape {
  image: string;
  /** Où regarder dans la photo quand l'écran est étroit. */
  cadrage?: string;
  icone: LucideIcon;
  arret: string;
  titre: string;
  texte: string;
}

const ETAPES: Etape[] = [
  {
    image: '/visuels/sourcing-selection.webp',
    icone: PackageSearch,
    arret: 'Fournisseur',
    titre: 'On trouve la marchandise',
    texte:
      'Chine, Turquie, Europe, Maghreb. On compare les fournisseurs, on vérifie l’origine, et on choisit celle qui coûte le moins cher droits compris.',
  },
  {
    image: '/visuels/trajet-mode-aerien.webp',
    icone: Plane,
    arret: 'Transport',
    titre: 'On groupe et on expédie',
    texte:
      'Aérien, express, groupage maritime. Votre colis voyage avec d’autres : vous ne payez que la place qu’il occupe.',
  },
  {
    image: '/visuels/trajet-service-importer.webp',
    icone: FileCheck2,
    arret: 'Douane',
    titre: 'On dédouane',
    texte:
      'Position tarifaire, valeur en douane, droits et taxes. La déclaration est signée par notre commissionnaire agréé partenaire.',
  },
  {
    image: '/visuels/trajet-livraison.webp',
    cadrage: '78% center',
    icone: House,
    arret: 'Chez vous',
    titre: 'On livre à votre porte',
    texte:
      'Transit local jusqu’à votre adresse. Vous confirmez la réception, et c’est seulement là que le vendeur est réglé.',
  },
];
const DERNIERE = ETAPES.length - 1;

export default function TraverseeMarchandise() {
  const calme = useMedia('(prefers-reduced-motion: reduce)');
  const scene = useRef<HTMLElement>(null);
  const [etape, setEtape] = useState(0);

  useEffect(() => {
    const el = scene.current;
    if (!el || calme) return;
    let prevu = false;
    const mesurer = () => {
      prevu = false;
      const r = el.getBoundingClientRect();
      const course = r.height - window.innerHeight;
      const brut = Math.min(1, Math.max(0, -r.top / course)) * (ETAPES.length - 0.4) - 0.2;
      // Un palier autour de chaque étape : on lit sur une image posée, pas sur
      // une image à moitié recouverte.
      const entier = Math.floor(Math.max(0, brut));
      const reste = Math.max(0, brut) - entier;
      const passage = Math.min(1, Math.max(0, (reste - 0.45) / 0.55));
      const p = Math.min(DERNIERE, entier + passage * passage * (3 - 2 * passage));
      el.style.setProperty('--p', p.toFixed(4));
      setEtape(Math.round(p));
    };
    const auDefilement = () => {
      if (prevu) return;
      prevu = true;
      requestAnimationFrame(mesurer);
    };
    const o = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        window.addEventListener('scroll', auDefilement, { passive: true });
        mesurer();
      } else window.removeEventListener('scroll', auDefilement);
    });
    o.observe(el);
    return () => {
      o.disconnect();
      window.removeEventListener('scroll', auDefilement);
    };
  }, [calme]);

  const allerA = (i: number) => {
    const el = scene.current;
    if (!el) return;
    const course = el.offsetHeight - window.innerHeight;
    const haut = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({
      top: haut + (course * (i + 0.35)) / (ETAPES.length - 0.4),
      behavior: 'smooth',
    });
  };

  const titre = (
    <h2 className="font-display text-base font-semibold text-white/80 sm:text-lg">
      Entre l’usine et votre porte, ce que nous faisons
    </h2>
  );

  if (calme) {
    return (
      <section className="bg-foreground px-4 py-16 text-white sm:px-6">
        <div className="mx-auto max-w-screen-xl">
          {titre}
          <ol className="mt-8 grid gap-10 sm:grid-cols-2">
            {ETAPES.map((e) => (
              <li key={e.titre}>
                <img src={e.image} alt="" loading="lazy" className="aspect-[16/9] w-full rounded-lg object-cover" />
                <h3 className="mt-4 text-2xl font-bold">{e.titre}</h3>
                <p className="mt-2 text-white/80">{e.texte}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    );
  }

  const active = ETAPES[etape];

  return (
    <section ref={scene} className="relative h-[330svh] bg-foreground sm:h-[380svh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {ETAPES.map((e, i) => (
          <div
            key={e.image}
            aria-hidden
            className="absolute inset-0"
            style={
              i === 0
                ? undefined
                : {
                    clipPath: `inset(0 0 0 calc((1 - clamp(0, var(--p, 0) - ${i - 1}, 1)) * 100%))`,
                  }
            }
          >
            <img
              src={e.image}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
              style={{
                objectPosition: e.cadrage,
                transform: `scale(calc(1.14 - 0.05 * clamp(-1, var(--p, 0) - ${i}, 1)))`,
              }}
            />
          </div>
        ))}
        {/* L'arête de la photographie qui entre : un trait d'or, comme le bord
            d'une porte de conteneur qui coulisse. */}
        {ETAPES.slice(1).map((e, i) => (
          <span
            key={e.arret}
            aria-hidden
            className="absolute inset-y-0 w-[3px] bg-primary"
            style={{ left: `calc((1 - clamp(0, var(--p, 0) - ${i}, 1)) * (100% + 6px) - 5px)` }}
          />
        ))}
        <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.15_0.02_250)] via-[oklch(0.15_0.02_250/0.55)] via-45% to-[oklch(0.15_0.02_250/0.25)]" />

        <div className="relative mx-auto flex h-full max-w-screen-xl flex-col justify-between px-4 pb-[calc(1.75rem+var(--hauteur-barre,0px))] pt-16 sm:px-6 sm:pb-12">
          {titre}

          <div>
            <div key={etape} className="texte-arrive max-w-2xl" aria-live="polite">
              <h3 className="font-display text-[2.4rem] font-extrabold leading-[1.02] tracking-tight text-white sm:text-6xl">
                {active.titre}
              </h3>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
                {active.texte}
              </p>
            </div>

            {/* La route, et où l'on en est. Chaque arrêt est cliquable. */}
            <div className="relative mt-9 sm:mt-12">
              <div className="absolute inset-x-[12.5%] top-5 h-[3px] rounded-full bg-white/20" aria-hidden>
                <div
                  className="route-active h-full origin-left"
                  style={{ clipPath: `inset(0 calc((1 - var(--p, 0) / ${DERNIERE}) * 100%) 0 0)` }}
                />
              </div>
              <ol className="relative grid grid-cols-4">
                {ETAPES.map((e, i) => {
                  const Icone = e.icone;
                  const passee = i <= etape;
                  return (
                    <li key={e.arret} className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => allerA(i)}
                        aria-current={i === etape ? 'step' : undefined}
                        className="flex flex-col items-center gap-2 rounded-md text-xs font-medium text-white/85 sm:text-sm"
                      >
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-full transition-all duration-300 ${
                            passee
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-[oklch(0.3_0.02_250)] text-white/80'
                          } ${i === etape ? 'scale-125' : ''}`}
                        >
                          <Icone className="h-[1.15rem] w-[1.15rem]" aria-hidden />
                        </span>
                        {e.arret}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
