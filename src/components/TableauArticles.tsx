/**
 * Le tableau à volets : ce que la boutique vend, affiché comme des arrivées.
 *
 * Il ne montre QUE du vrai : des articles lus en base, avec leur prix du
 * moment. Pas de vols inventés, pas de colis fictifs — un tableau d'aéroport
 * décoratif raconterait un trafic que la maison n'a pas à prétendre.
 *
 * POURQUOI LE DOM ET NON L'ÉTAT DE REACT
 *
 * Un volet change de lettre quatre à huit fois avant de se poser, et il y en a
 * plus de deux cents à l'écran. Passer chaque lettre par l'état ferait redessiner
 * toute la page soixante fois par seconde. Ici React pose les cases, une seule
 * boucle écrit dedans, et elle s'arrête dès que tout est posé.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play } from 'lucide-react';
import { useMedia } from '@/hooks/useMedia';

const LETTRES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const auHasard = () => LETTRES[Math.floor(Math.random() * LETTRES.length)];

/** Coupe au dernier mot entier : un nom tranché au milieu se lit mal. */
function ajuster(texte: string, longueur: number): string {
  const propre = texte.trim().toLocaleUpperCase('fr-FR');
  if (propre.length <= longueur) return propre;
  const coupe = propre.slice(0, longueur + 1);
  const espace = coupe.lastIndexOf(' ');
  // Un mot de liaison laissé au bout (« BOÎTE À ») n'apprend rien non plus.
  return (espace > longueur * 0.4 ? coupe.slice(0, espace) : propre.slice(0, longueur)).replace(
    /\s(?:À|DE|DU|DES|ET|EN|LE|LA|LES|POUR|AVEC|SANS|&)$/u,
    '',
  );
}

const Volets = memo(function Volets({
  texte,
  longueur,
  aDroite = false,
  or = false,
  retard = 0,
}: {
  texte: string;
  longueur: number;
  aDroite?: boolean;
  or?: boolean;
  retard?: number;
}) {
  const boite = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const cases = [...(boite.current?.children ?? [])] as HTMLElement[];
    const court = ajuster(texte, longueur);
    const cible = aDroite ? court.padStart(longueur) : court.padEnd(longueur);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cases.forEach((c, i) => (c.textContent = cible[i]));
      return;
    }

    const plan = cases
      .map((c, i) => ({
        c,
        lettre: cible[i],
        debut: retard + i * 24,
        fin: retard + i * 24 + 190 + Math.random() * 260,
        prochain: 0,
      }))
      .filter((p) => (p.c.textContent || ' ') !== p.lettre);

    const depart = performance.now();
    let image = 0;
    const tourner = (t: number) => {
      const ecoule = t - depart;
      let reste = false;
      for (const p of plan) {
        if (!p.c || p.prochain === Infinity) continue;
        if (ecoule >= p.fin) {
          p.c.textContent = p.lettre;
          delete p.c.dataset.tourne;
          p.prochain = Infinity;
          continue;
        }
        reste = true;
        if (ecoule >= p.debut && ecoule >= p.prochain) {
          p.c.dataset.tourne = '';
          p.c.textContent = auHasard();
          p.prochain = ecoule + 62;
        }
      }
      if (reste) image = requestAnimationFrame(tourner);
    };
    image = requestAnimationFrame(tourner);
    return () => {
      cancelAnimationFrame(image);
      // Interrompu en plein mouvement : on pose la bonne lettre, jamais un reste.
      plan.forEach((p) => {
        p.c.textContent = p.lettre;
        delete p.c.dataset.tourne;
      });
    };
  }, [texte, longueur, aDroite, retard]);

  return (
    <span ref={boite} aria-hidden className={`volets ${or ? 'volets-or' : ''}`}>
      {Array.from({ length: longueur }, (_, i) => (
        <span key={i} className="volet" />
      ))}
    </span>
  );
});

export interface ArticleAffiche {
  id: string;
  nom: string;
  prix: number;
  rayon: string;
}

export default function TableauArticles({ articles }: { articles: ArticleAffiche[] }) {
  const large = useMedia('(min-width: 1024px)');
  const moyen = useMedia('(min-width: 640px)');
  const calme = useMedia('(prefers-reduced-motion: reduce)');
  const lignes = large ? 4 : 3;
  const casesNom = large ? 25 : moyen ? 22 : 16;
  const casesPrix = large ? 9 : 7;

  const [visibles, setVisibles] = useState<number[]>([0, 1, 2, 3]);
  const [enPause, setEnPause] = useState(false);
  const cadre = useRef<HTMLDivElement>(null);
  const aLEcran = useRef(true);
  const survol = useRef(false);

  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => (aLEcran.current = e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // Une ligne change à la fois, toutes les deux secondes et demie. Rien ne
  // bouge hors de l'écran, sous la souris, ou si le visiteur a mis en pause.
  useEffect(() => {
    if (enPause || calme || articles.length <= lignes) return;
    let ligne = 0;
    const minuterie = setInterval(() => {
      if (!aLEcran.current || survol.current || document.hidden) return;
      setVisibles((v) => {
        const suivant = (Math.max(...v) + 1) % articles.length;
        // Au retour à zéro, on évite un article déjà affiché sur une autre ligne.
        let choix = suivant;
        while (v.includes(choix)) choix = (choix + 1) % articles.length;
        const n = [...v];
        n[ligne % lignes] = choix;
        return n;
      });
      ligne++;
    }, 2600);
    return () => clearInterval(minuterie);
  }, [articles.length, calme, enPause, lignes]);

  if (articles.length < 4) return null;

  return (
    <div
      ref={cadre}
      onPointerEnter={(e) => (survol.current = e.pointerType === 'mouse')}
      onPointerLeave={() => (survol.current = false)}
      onFocus={() => (survol.current = true)}
      onBlur={() => (survol.current = false)}
      className="overflow-hidden rounded-lg bg-[oklch(0.15_0.02_250/0.9)] p-3 shadow-2xl ring-1 ring-white/10 [--pas:calc((100vw-4.6rem)/25.6)] sm:p-4 sm:[--pas:1.05rem] lg:[--pas:1.28rem]"
    >
      <div className="flex items-center justify-between gap-3 pb-2.5 text-xs text-white/70">
        <p>
          <span className="font-semibold text-primary">En boutique</span> — touchez une ligne pour
          voir l’article
        </p>
        {!calme && (
          <button
            type="button"
            onClick={() => setEnPause((p) => !p)}
            aria-label={enPause ? 'Relancer le tableau' : 'Mettre le tableau en pause'}
            className="-my-1.5 rounded p-1.5 hover:bg-white/10 hover:text-white"
          >
            {enPause ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
      <ul className="space-y-1.5">
        {visibles.slice(0, lignes).map((n, i) => {
          const a = articles[n % articles.length];
          return (
            <li key={i}>
              <Link
                to={`/boutique/produit/${a.id}`}
                aria-label={`${a.nom}, ${a.prix.toLocaleString('fr-FR')} francs CFA`}
                className="flex items-center justify-between gap-3 rounded outline-offset-4 hover:brightness-125"
              >
                <Volets texte={a.nom.split(' — ')[0]} longueur={casesNom} retard={i * 130} />
                {large && <Volets texte={a.rayon.split(/ & |, /)[0]} longueur={17} retard={i * 130 + 120} />}
                <Volets
                  texte={`${a.prix.toLocaleString('fr-FR').replace(/\s/g, ' ')}${large ? ' F' : ''}`}
                  longueur={casesPrix}
                  aDroite
                  or
                  retard={i * 130 + 220}
                />
              </Link>
            </li>
          );
        })}
      </ul>
      {!large && <p className="pt-2 text-right text-[11px] text-white/60">Prix en FCFA</p>}
    </div>
  );
}
