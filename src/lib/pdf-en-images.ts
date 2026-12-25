/**
 * Un PDF devient une suite d'images, une par page.
 *
 * La version « legacy » du lecteur : la version courante exige un navigateur de
 * l'année, et une partie des téléphones de nos déclarants ne l'ont pas.
 */
import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import urlTravailleur from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = urlTravailleur;

export const PAGES_MAX = 15;
/** Au-delà de 2 000 pixels de côté, l'envoi groupé de pages est refusé. */
const COTE_MAX = 1900;

async function enJpeg(toile: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((r) => toile.toBlob(r, 'image/jpeg', 0.85));
  // Libère tout de suite la mémoire : quinze pages suffisent à fermer l'onglet
  // d'un petit téléphone.
  toile.width = toile.height = 0;
  if (!blob) throw new Error('Cette page n’a pas pu être convertie en image.');
  return blob;
}

function toileBlanche(largeur: number, hauteur: number) {
  const toile = document.createElement('canvas');
  toile.width = Math.round(largeur);
  toile.height = Math.round(hauteur);
  const crayon = toile.getContext('2d');
  if (!crayon) throw new Error('Ce navigateur ne sait pas préparer les images.');
  crayon.fillStyle = '#fff';
  crayon.fillRect(0, 0, toile.width, toile.height);
  return { toile, crayon };
}

async function pagesDuPdf(fichier: File): Promise<Blob[]> {
  const chargement = getDocument({
    data: await fichier.arrayBuffer(),
    useWasm: false,
    wasmUrl: '/pdfjs/wasm/',
    cMapUrl: '/pdfjs/cmaps/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });
  try {
    const pdf = await chargement.promise;
    if (pdf.numPages > PAGES_MAX) {
      throw new Error(`« ${fichier.name} » compte ${pdf.numPages} pages ; ${PAGES_MAX} au plus par fichier.`);
    }
    const images: Blob[] = [];
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const nature = page.getViewport({ scale: 1 });
      const vue = page.getViewport({ scale: COTE_MAX / Math.max(nature.width, nature.height) });
      const { toile } = toileBlanche(vue.width, vue.height);
      await page.render({ canvas: toile, viewport: vue }).promise;
      images.push(await enJpeg(toile));
    }
    return images;
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new Error(`« ${fichier.name} » est protégé par un mot de passe.`);
    if ((e as Error)?.name === 'InvalidPDFException') throw new Error(`« ${fichier.name} » n’est pas un PDF lisible.`);
    throw e;
  } finally {
    await chargement.destroy();
  }
}

/** Une photo de téléphone est ramenée à la taille utile, dans le bon sens. */
async function imageReduite(fichier: File): Promise<Blob> {
  const image = await createImageBitmap(fichier, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error(`« ${fichier.name} » n’est pas une image lisible.`);
  });
  const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
  const { toile, crayon } = toileBlanche(image.width * echelle, image.height * echelle);
  crayon.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return enJpeg(toile);
}

export function enImages(fichier: File): Promise<Blob[]> {
  return fichier.type === 'application/pdf' ? pagesDuPdf(fichier) : imageReduite(fichier).then((b) => [b]);
}
