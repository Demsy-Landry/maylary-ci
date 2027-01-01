/**
 * Transition à chaque changement de page.
 *
 * CE QUI A CHANGÉ
 *
 * La page suivante remplaçait l'ancienne d'un coup, puis s'animait : l'œil
 * voyait un écran disparaître et un autre apparaître. On confie maintenant le
 * passage au navigateur (View Transitions). Il photographie l'ancien écran,
 * laisse React poser le nouveau, et fond l'un dans l'autre. Ce qui porte le
 * même nom des deux côtés — la photo d'un article, l'en-tête, la barre du bas —
 * ne clignote pas : il se déplace. C'est ce qui fait voyager la photo de la
 * carte jusqu'à la fiche, sans une ligne de bibliothèque d'animation.
 *
 * COMMENT
 *
 * Le navigateur a besoin de voir l'ancien écran AVANT que React ne le retire.
 * On garde donc l'adresse affichée un instant de plus que l'adresse réelle, et
 * on ne la change qu'à l'intérieur de la transition.
 *
 * SANS SUPPORT, OU SI LE VISITEUR DEMANDE MOINS DE MOUVEMENT
 *
 * On change d'écran tout de suite, avec l'entrée courte d'avant. Rien ne dépend
 * de l'effet pour s'afficher.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, type Location } from 'react-router-dom';

const sansMouvement = () =>
  typeof document.startViewTransition !== 'function' ||
  document.visibilityState === 'hidden' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Laisser à un écran différé le temps d'arriver avant de dévoiler la page.
 *
 * Borné à 350 ms : au-delà, mieux vaut montrer l'attente que de figer l'écran
 * et laisser croire que le clic n'a rien fait.
 */
async function attendreEcran() {
  const limite = performance.now() + 350;
  while (document.querySelector('[data-attente-ecran]') && performance.now() < limite) {
    await new Promise((r) => setTimeout(r, 16));
  }
}

export default function TransitionDePage({
  children,
}: {
  children: (emplacement: Location) => ReactNode;
}) {
  const reelle = useLocation();
  const [affichee, setAffichee] = useState<Location>(reelle);

  useLayoutEffect(() => {
    if (reelle.pathname === affichee.pathname) return;

    const enHaut = () =>
      // 'instant' plutôt qu'un défilement animé : sur un changement de page,
      // faire remonter l'écran lentement donne une impression de latence.
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    if (sansMouvement()) {
      setAffichee(reelle);
      enHaut();
      return;
    }

    const passage = document.startViewTransition(async () => {
      flushSync(() => setAffichee(reelle));
      enHaut();
      await attendreEcran();
    });
    // Une navigation qui en interrompt une autre rejette ces promesses. L'écran
    // est bon quand même : ce n'est pas une erreur à remonter au journal.
    passage.ready.catch(() => {});
    passage.finished.catch(() => {});
    passage.updateCallbackDone.catch(() => {});
    // `affichee` est volontairement absente : elle change DANS l'effet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reelle]);

  // Un filtre ou une recherche ne change que la fin de l'adresse : la page en
  // place doit la recevoir tout de suite, sans transition.
  const courante = reelle.pathname === affichee.pathname ? reelle : affichee;

  return (
    <div key={courante.pathname} className="animate-page">
      {children(courante)}
    </div>
  );
}
