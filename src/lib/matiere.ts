/**
 * La matière, en français, ou rien.
 *
 * Le fournisseur la déclare en anglais, et range le reste sous « Others ».
 * Afficher « Matière : Others » n'apprend rien et fait douter de la fiche : on
 * traduit ce qui dit quelque chose, on tait ce qui ne dit rien.
 */
const FRANCAIS: Record<string, string> = {
  cloth: 'Tissu',
  glass: 'Verre',
  leather: 'Cuir',
  metal: 'Métal',
  plastic: 'Plastique',
  stone: 'Pierre',
  wood: 'Bois',
};

export function matiereLisible(brute: string | null | undefined): string | null {
  const m = brute?.trim();
  if (!m || /^(others?|autres?)$/i.test(m)) return null;
  return FRANCAIS[m.toLowerCase()] ?? m.charAt(0).toUpperCase() + m.slice(1);
}
