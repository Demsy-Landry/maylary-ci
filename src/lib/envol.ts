/**
 * La photo d'un article qui se déplace : vers sa fiche, ou vers le panier.
 *
 * Deux gestes, une même idée : l'objet qu'on touche ne disparaît pas, il va
 * quelque part. Le client sait où est parti ce qu'il vient d'ajouter.
 */

const ATTRIBUT = 'data-photo-article';

/** Le nom partagé par la photo de la carte et celle de la fiche. */
export const NOM_PHOTO_ARTICLE = 'photo-article';

/** L'aperçu que la fiche affiche avant même d'avoir lu la base. */
let apercu: { id: string; url: string } | null = null;

export const apercuDe = (id: string | undefined) => (apercu && apercu.id === id ? apercu.url : null);

/**
 * À appeler au clic sur une carte, avant que la navigation ne parte.
 *
 * Le nom ne doit être porté que par UNE image à l'écran : en double, le
 * navigateur annule toute la transition. On le retire donc partout ailleurs.
 */
export function preparerEnvol(carte: HTMLElement, id: string) {
  const image = carte.querySelector('img');
  if (!image?.complete || image.naturalWidth === 0) {
    apercu = null;
    return;
  }
  document
    .querySelectorAll<HTMLElement>(`[${ATTRIBUT}]`)
    .forEach((e) => (e.style.viewTransitionName = 'none'));
  image.setAttribute(ATTRIBUT, '');
  image.style.viewTransitionName = NOM_PHOTO_ARTICLE;
  apercu = { id, url: image.currentSrc || image.src };
}

/**
 * La photo s'envole jusqu'au panier visible — celui de l'en-tête sur
 * ordinateur, celui de la barre du bas sur téléphone.
 *
 * Aucun effet sur l'ajout lui-même : il est déjà fait quand ceci est appelé.
 */
export function envolerVersPanier(image: HTMLImageElement | null | undefined) {
  if (!image || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const cible = [...document.querySelectorAll<HTMLElement>('[data-cible-panier]')].find(
    (e) => e.getClientRects().length > 0,
  );
  if (!cible) return;

  const de = image.getBoundingClientRect();
  const a = cible.getBoundingClientRect();
  if (de.width === 0) return;

  const cote = Math.min(de.width, de.height, 180);
  const copie = document.createElement('img');
  copie.src = image.currentSrc || image.src;
  copie.alt = '';
  copie.setAttribute('aria-hidden', 'true');
  Object.assign(copie.style, {
    position: 'fixed',
    left: `${de.left + (de.width - cote) / 2}px`,
    top: `${de.top + (de.height - cote) / 2}px`,
    width: `${cote}px`,
    height: `${cote}px`,
    objectFit: 'contain',
    background: 'white',
    borderRadius: '12px',
    boxShadow: '0 18px 40px -14px rgb(10 18 30 / 0.45)',
    pointerEvents: 'none',
    zIndex: '60',
  });
  document.body.append(copie);

  const dx = a.left + a.width / 2 - (de.left + de.width / 2);
  const dy = a.top + a.height / 2 - (de.top + de.height / 2);

  const vol = copie.animate(
    [
      { transform: 'none', opacity: 1 },
      // Il se soulève d'abord, puis plonge : une grue, pas une glissade.
      {
        transform: `translate(${dx * 0.25}px, ${Math.min(dy * 0.25, 0) - 46}px) scale(0.72)`,
        opacity: 1,
        offset: 0.38,
      },
      { transform: `translate(${dx}px, ${dy}px) scale(0.1)`, opacity: 0.35 },
    ],
    { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.3, 1)' },
  );
  const fin = () => copie.remove();
  vol.finished.then(() => {
    fin();
    cible.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, fin);
}
