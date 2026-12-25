/* Redimensionnement des photos produit à la volée.
 *
 * POURQUOI. Aucune photo du catalogue n'est hébergée chez nous : elles sont
 * toutes servies par le CDN du fournisseur. Mesurées sur un échantillon de
 * quatorze photos tirées au hasard, elles pèsent 701 Ko en moyenne, et
 * jusqu'à 2,8 Mo pour certaines. Une page de rayon affiche quarante-huit
 * cartes : c'est une trentaine de mégaoctets de photos pour un écran où
 * chaque image est dessinée dans un carré de trois cents pixels.
 *
 * COMMENT. Ce CDN est un stockage Alibaba OSS, qui sait redimensionner et
 * ré-encoder une image à la demande, par un paramètre dans l'adresse. Demandé
 * en 400 pixels de large, en WebP, la même photo tombe à 16 Ko — c'est 98 %
 * de moins. Vérifié sur les quatorze photos de l'échantillon, sur les deux
 * domaines et sur toutes les formes de chemin rencontrées : quatorze
 * réponses correctes sur quatorze, et l'image reçue est un WebP valide aux
 * bonnes proportions (900×1200 d'origine → 400×533 réduit).
 *
 * PRUDENCE. On ne touche QUE les domaines dont on a vérifié qu'ils savent le
 * faire. Toute autre adresse — une photo déposée à la main, un vendeur local,
 * notre propre stockage — ressort inchangée. Si ce service venait à
 * disparaître, c'est cette liste qu'il faut vider : la photo d'origine
 * redevient alors la seule servie, et rien ne casse.
 */

/* Domaines dont le redimensionnement a été vérifié par la mesure. */
const DOMAINES_REDIMENSIONNABLES = [
  'cf.cjdropshipping.com',
  'oss-cf.cjdropshipping.com',
  'cj-product-center.oss-accelerate.aliyuncs.com',
];

/* Largeurs demandées selon l'endroit où la photo est dessinée. Elles sont
 * volontairement plus généreuses que la taille d'affichage : un écran de
 * téléphone moderne dessine deux pixels physiques pour un pixel de mise en
 * page, et une image servie trop juste paraît floue. Même à 500 pixels, on
 * reste autour de vingt kilooctets. */
export const LARGEUR = {
  /** Vignette de galerie, pastille de rayon : dessinée vers 56 px. */
  vignette: 160,
  /** Carte produit d'un rayon, bloc de recommandations : dessinée vers 300 px. */
  carte: 500,
  /** Photo principale d'une fiche produit, bannière : plein cadre. */
  grande: 1000,
} as const;

/**
 * Renvoie l'adresse d'une photo redimensionnée à `largeur` pixels de large,
 * ré-encodée en WebP. Une adresse qui n'est pas servie par un domaine vérifié
 * est renvoyée telle quelle.
 */
export function photo(url: string | null | undefined, largeur: number): string | undefined {
  if (!url) return undefined;

  let adresse: URL;
  try {
    adresse = new URL(url);
  } catch {
    /* Adresse relative ou mal formée : on n'y touche pas. */
    return url;
  }

  if (!DOMAINES_REDIMENSIONNABLES.includes(adresse.hostname)) return url;

  /* `searchParams.set` gère seul le « ? » ou le « & », et remplace un
   * paramètre déjà présent au lieu de l'empiler. */
  adresse.searchParams.set(
    'x-oss-process',
    `image/resize,w_${largeur}/quality,q_80/format,webp`,
  );
  return adresse.toString();
}
