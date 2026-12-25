/**
 * Les textes du Système Harmonisé qu'un classement a le droit d'invoquer.
 *
 * Un modèle récite volontiers des positions et des notes de mémoire, avec des
 * versions mêlées. Ici on lui met sous les yeux celles de NOTRE base : les
 * lignes du TEC, les notes légales, et — pour les sections IX à XXI, seules
 * publiées en PDF — le texte même des positions.
 */

const SECTIONS: [string, number, number][] = [
  ['I', 1, 5], ['II', 6, 14], ['III', 15, 15], ['IV', 16, 24], ['V', 25, 27], ['VI', 28, 38],
  ['VII', 39, 40], ['VIII', 41, 43], ['IX', 44, 46], ['X', 47, 49], ['XI', 50, 63], ['XII', 64, 67],
  ['XIII', 68, 70], ['XIV', 71, 71], ['XV', 72, 83], ['XVI', 84, 85], ['XVII', 86, 89],
  ['XVIII', 90, 92], ['XIX', 93, 93], ['XX', 94, 96], ['XXI', 97, 97],
];

export function sectionDuChapitre(chapitre: number): string | null {
  return SECTIONS.find(([, de, a]) => chapitre >= de && chapitre <= a)?.[0] ?? null;
}

/** Le passage du tarif qui commence à une position et s'arrête à la suivante. */
export function extraitPosition(texte: string, position: string): string | null {
  const point = `${position.slice(0, 2)}\\.${position.slice(2, 4)}`;
  // « 84.21 1 /24 2 » est un en-tête de page : une vraie position est suivie
  // d'une lettre.
  const m = new RegExp(
    `(?:^|\\n)${point} (?=\\p{L})([\\s\\S]*?)(?=\\n\\d{2}\\.\\d{2} \\p{L}|\\nChapitre \\d+ :|$)`,
    'u',
  ).exec(texte);
  return m ? m[1].trim().slice(0, 8000) : null;
}

/** Le libellé de la position seul, tel que publié, ou rien. */
export function libellePosition(extrait: string | null): string | null {
  if (!extrait) return null;
  const avantCodes = extrait.split(/\n\d{4}\.\d{2}\.\d{2}\.\d{2}/)[0];
  const m = /^([\s\S]*?\.)(?:\n|$)/.exec(avantCodes);
  return m ? m[1].replace(/\s*\n\s*/g, ' ') : null;
}

export interface LigneTec {
  code_hs: string;
  designation: string;
}

export interface Corpus {
  lignes: LigneTec[];
  extraits: Map<string, string>;
  notes: { intitule: string; texte: string }[];
}

// Les textes de section pèsent jusqu'à 145 000 caractères et ne changent pas :
// on ne les relit pas pour chacune des lignes d'un même dossier.
const sectionsLues = new Map<string, string>();

// deno-lint-ignore no-explicit-any
export async function lireCorpus(supabase: any, positions: string[]): Promise<Corpus> {
  const chapitres = [...new Set(positions.map((p) => Number(p.slice(0, 2))))];
  const sections = [...new Set(chapitres.map(sectionDuChapitre).filter((s): s is string => !!s))];
  const manquantes = sections.filter((s) => !sectionsLues.has(s));

  const [tec, notes, textes] = await Promise.all([
    supabase
      .from('app_e08c374bc4_tec_dd_reference')
      .select('code_hs, designation')
      .or(positions.map((p) => `code_hs.like.${p}.%`).join(','))
      .order('code_hs')
      .limit(600),
    supabase
      .from('app_e08c374bc4_sh_notes_legales')
      .select('intitule, texte')
      .or(`chapitre.in.(${chapitres.join(',')}),section.in.(${sections.join(',')})`),
    manquantes.length
      ? supabase.from('app_e08c374bc4_sh_pdf_texte').select('section, texte').in('section', manquantes)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const erreur = tec.error ?? notes.error ?? textes.error;
  if (erreur) throw new Error(`corpus ${erreur.code}`);

  for (const t of textes.data) sectionsLues.set(t.section, t.texte);

  const extraits = new Map<string, string>();
  for (const p of positions) {
    const texte = sectionsLues.get(sectionDuChapitre(Number(p.slice(0, 2))) ?? '');
    const extrait = texte ? extraitPosition(texte, p) : null;
    if (extrait) extraits.set(p, extrait);
  }
  return { lignes: tec.data, extraits, notes: notes.data };
}
