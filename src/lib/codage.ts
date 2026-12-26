/**
 * L'état de codage : ce que l'écran et la fiche imprimée ont en commun.
 *
 * Aucun calcul de droits ici, et aucun taux : ils viennent de la base
 * (`codage_liquider`), qui les tient du TEC. Source des règles :
 * docs/reference/BRIEF_ETAT_DE_CODAGE.md.
 */
import { supabase, type Liquidation } from '@/lib/supabase';

export const CODAGE_DOSSIERS = 'app_e08c374bc4_codage_dossiers';
export const CODAGE_LIGNES = 'app_e08c374bc4_codage_lignes';
export const CODAGE_DOCUMENTS = 'app_e08c374bc4_codage_documents';
export const CODAGE_BUCKET = 'app_e08c374bc4_codage_documents';

export const MENTION_CODAGE =
  "Proposition d'aide à la décision. Validation par le déclarant obligatoire avant toute saisie dans SYDAM.";

export type Confiance = 'haute' | 'moyenne' | 'basse';
export type TypeDocument = 'facture' | 'packing_list' | 'transport' | 'autre' | 'fiche';

/** Les cases du formulaire qui n'entrent dans aucun calcul, dans son ordre. */
export const RUBRIQUES_FORMULAIRE: { titre: string; cases: { cle: string; libelle: string }[] }[] = [
  {
    titre: 'Déclaration',
    cases: [
      { cle: 'rfcv', libelle: 'N° RFCV' },
      { cle: 'bureau', libelle: 'Bureau' },
      { cle: 'procedure', libelle: 'Procédure' },
      { cle: 'repertoire', libelle: 'Répertoire' },
      { cle: 'importateur_rc', libelle: 'N° RC importateur / exportateur réel' },
      { cle: 'importateur_adresse', libelle: "Adresse ou B.P. de l'importateur" },
    ],
  },
  {
    titre: "Fournisseur à l'étranger",
    cases: [
      { cle: 'fournisseur_tcr', libelle: 'N° agrément à la T.C.R.' },
      { cle: 'fournisseur_pays', libelle: 'Pays (DE, FR…)' },
      { cle: 'fournisseur_adresse', libelle: 'Adresse ou B.P. du fournisseur' },
    ],
  },
  {
    titre: 'D.S. précédente',
    cases: [
      { cle: 'ds_type', libelle: 'Type' },
      { cle: 'ds_numero', libelle: 'N° de déclaration' },
      { cle: 'ds_bureau', libelle: 'Bureau' },
      { cle: 'ds_date', libelle: 'Date (JJ/MM/AAAA)' },
    ],
  },
  {
    titre: 'Réf. CEAO précédente',
    cases: [
      { cle: 'ceao_type', libelle: 'Type' },
      { cle: 'ceao_numero', libelle: 'N° de déclaration' },
      { cle: 'ceao_bureau', libelle: 'Bureau' },
      { cle: 'ceao_date', libelle: 'Date (JJ/MM/AAAA)' },
    ],
  },
  {
    titre: 'Transport',
    cases: [
      { cle: 'transport_lieu', libelle: 'Lieu de chargement' },
      { cle: 'transport_titre', libelle: 'N° titre de transport' },
      { cle: 'transport_vol', libelle: 'N° escale / vol' },
      { cle: 'transport_date', libelle: 'Date (JJ/MM/AAAA)' },
      { cle: 'transport_mode', libelle: 'Mode' },
      { cle: 'transport_moyen', libelle: 'Identification du moyen de transport' },
      { cle: 'transport_nationalite', libelle: 'Nationalité' },
    ],
  },
  {
    titre: 'Bureaux et magasin',
    cases: [
      { cle: 'bureau_frontiere', libelle: 'Bureau frontière' },
      { cle: 'bureau_destination', libelle: 'Bureau de destination' },
      { cle: 'provenance', libelle: 'Provenance' },
      { cle: 'destination_finale', libelle: 'Destination finale' },
      { cle: 'magasin', libelle: 'N° de magasin' },
      { cle: 'entrepot', libelle: 'Entrepôt' },
      { cle: 'convention_at', libelle: "N° convention d'AT" },
      { cle: 'duree_regime', libelle: 'Durée du régime (mois)' },
      { cle: 'amortissement', libelle: 'Amortissement (années)' },
    ],
  },
  {
    titre: 'Règlement financier',
    cases: [
      { cle: 'nature_contrat', libelle: 'Nature du contrat (CFR, FOB…)' },
      { cle: 'relation_acheteur', libelle: 'Relation acheteur / vendeur' },
      { cle: 'banque', libelle: 'Banque domiciliataire' },
      { cle: 'domiciliation', libelle: 'N° du dossier de domiciliation' },
      { cle: 'mode_reglement', libelle: 'Mode de règlement' },
      { cle: 'montant_transfert', libelle: 'Montant du transfert' },
      { cle: 'pays_transfert', libelle: 'Pays de transfert' },
      { cle: 'titulaire_rc', libelle: 'Titulaire du dossier : N° RC' },
      { cle: 'titulaire_nom', libelle: 'Titulaire : raison sociale' },
      { cle: 'titulaire_adresse', libelle: 'Titulaire : adresse ou B.P.' },
    ],
  },
  {
    titre: 'Numéros',
    cases: [
      { cle: 'numero_travail', libelle: 'N° de travail' },
      { cle: 'numero_enregistrement', libelle: "N° d'enregistrement" },
      { cle: 'numero_dossier', libelle: 'N° dossier' },
      { cle: 'date_declaration', libelle: 'Date (JJ/MM/AAAA)' },
    ],
  },
];

/** « 25/12/2026 », « 25-12-26 » ou « 2026-12-25 » : 251226. */
export function dateSixChiffres(saisie: string): string {
  const iso = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(saisie);
  if (iso) return iso[3] + iso[2] + iso[1].slice(2);
  const parties = saisie.trim().split(/\D+/).filter(Boolean);
  const c = parties.length === 3 ? parties.map((p) => p.padStart(2, '0')).join('') : parties.join('');
  return c.length === 8 ? c.slice(0, 4) + c.slice(6) : c.slice(0, 6);
}

/**
 * Un total réparti au prorata, en montants ronds dont la somme est exacte.
 *
 * Arrondir chaque ligne séparément donne une colonne qui ne retombe pas sur
 * son total. Les unités perdues vont aux lignes qui en ont perdu le plus.
 * Pour l'affichage seulement : la liquidation garde les montants non arrondis.
 */
export function repartir(total: number, poids: number[]): number[] {
  const somme = poids.reduce((s, p) => s + p, 0);
  if (somme <= 0) return poids.map(() => 0);
  const pas = Number.isInteger(total) ? 1 : 100;
  const exactes = poids.map((p) => (total * pas * p) / somme);
  const parts = exactes.map(Math.floor);
  const reste = Math.round(total * pas) - parts.reduce((s, p) => s + p, 0);
  exactes
    .map((e, i) => ({ i, perdu: e - parts[i] }))
    .sort((a, b) => b.perdu - a.perdu || a.i - b.i)
    .slice(0, reste)
    .forEach(({ i }) => (parts[i] += 1));
  return parts.map((p) => p / pas);
}

export interface LiquidationCodage extends Liquidation {
  conversion: {
    devise: string;
    taux: number;
    fret_devise: number;
    fob_devise: number;
    poids_entete_kg: number | null;
    poids_lignes_kg: number;
  };
}

/** Une ligne telle que le RFCV l'écrit. */
export interface LigneRfcv {
  numero: number;
  hs_code: string | null;
  origine: string | null;
  valeur_fob: number | null;
  devise: string | null;
  poids_brut: number | null;
  poids_net: number | null;
}

export interface DossierCodage {
  id: string;
  reference: string | null;
  expediteur: string | null;
  destinataire: string | null;
  poids_brut_total: number | null;
  nombre_colis: number | null;
  devise: string;
  taux_change: number | null;
  fret_total: number | null;
  assurance_total: number | null;
  regime: string;
  entete: Record<string, string>;
  alertes: string[];
  rfcv_lignes: LigneRfcv[];
  poids_lignes: Record<string, { brut?: number | null; net?: number | null }>;
  statut: 'brouillon' | 'valide';
  liquidation: LiquidationCodage | null;
  caf_total: number | null;
  total_general: number | null;
  valide_le: string | null;
  created_at: string;
}

export interface LigneCodage {
  id: string;
  dossier_id: string;
  numero_ligne: number;
  designation: string;
  quantite: number | null;
  valeur_fob: number | null;
  poids_brut: number | null;
  poids_net: number | null;
  origine: string | null;
  /** La ligne du RFCV qui contient l'article. */
  ligne_rfcv: number | null;
  hs_code: string | null;
  libelle_sh: string | null;
  taux_dd: number | null;
  code_en_base: boolean;
  statut_tec: string | null;
  confiance: Confiance | null;
  justification: string | null;
  justification_detaillee: string | null;
  proposition_ia: { code_hs?: string } | null;
  hs_code_valide_par_humain: boolean;
}

export interface DocumentCodage {
  id: string;
  nom_fichier: string;
  storage_path: string;
  pages: string[];
  type_document: TypeDocument;
}

/** « 1 234,56 » comme « 1234.56 ». `undefined` : ce n'est pas un nombre. */
export function lireNombre(saisie: string): number | null | undefined {
  const s = saisie.replace(/\s/g, '');
  if (s === '') return null;
  // Point ET virgule : le dernier des deux est le séparateur décimal.
  const net =
    s.includes(',') && s.includes('.')
      ? s.lastIndexOf(',') > s.lastIndexOf('.')
        ? s.replace(/\./g, '').replace(',', '.')
        : s.replace(/,/g, '')
      : s.replace(',', '.');
  return /^\d+(\.\d+)?$/.test(net) ? Number(net) : undefined;
}

/** Ce que le déclarant peut imprimer, dans l'ordre d'impression. */
export const DOCUMENTS_IMPRIMABLES = [
  { code: 'etat', titre: 'État de codage', aide: 'Les feuilles à déposer pour la saisie au SYDAM.' },
  { code: 'declaration', titre: 'Déclaration en détail', aide: 'Tout ce qu’il y a à payer, ligne par ligne.' },
  { code: 'droits', titre: 'Droits et taxes', aide: 'Le calcul résumé dans un tableau.' },
  { code: 'justifications', titre: 'Justification des codes', aide: 'Pourquoi chaque code SH a été retenu.' },
] as const;
export type DocumentImprimable = (typeof DOCUMENTS_IMPRIMABLES)[number]['code'];

/** Une ligne de la déclaration : les articles qu'elle réunit, et leurs totaux. */
export interface GroupeCodage {
  /** « 3 », ou « 3.2 » quand la ligne 3 du RFCV est éclatée. */
  numero: string;
  /** La clé de `poids_lignes`, la même que celle de la base. */
  cle: string;
  ligne_rfcv: number | null;
  articles: LigneCodage[];
  hs_code: string | null;
  libelle_sh: string | null;
  taux_dd: number | null;
  code_en_base: boolean;
  origine: string | null;
  quantite: number | null;
  valeur_fob: number | null;
  poids_brut: number | null;
  poids_net: number | null;
  /** Le poids brut ne vient pas des articles : il se saisit pour la ligne. */
  poids_a_saisir: boolean;
}

const totalOuRien = (valeurs: (number | null)[]) =>
  valeurs.some((v) => v === null) ? null : Math.round(valeurs.reduce<number>((t, v) => t + (v ?? 0), 0) * 1e6) / 1e6;

/**
 * Les lignes de la déclaration.
 *
 * La ligne du RFCV commande : deux lignes du RFCV ne se réunissent jamais. À
 * l'intérieur d'une ligne, même code et même origine se regroupent ; sinon la
 * ligne s'éclate. C'est la règle de `codage_grouper` en base, qui fait foi pour
 * le calcul ; celle-ci sert à l'écran et aux impressions. À changer ensemble.
 */
export function grouper(d: Pick<DossierCodage, 'poids_lignes' | 'rfcv_lignes'>, lignes: LigneCodage[]): GroupeCodage[] {
  const parCle = new Map<string, { cle: string; articles: LigneCodage[] }>();
  for (const l of lignes) {
    const cle = [l.ligne_rfcv ?? '', l.hs_code ?? '', (l.origine ?? '').trim().toUpperCase()].join('|');
    // Un article sans code n'est encore le semblable de personne.
    const famille = l.hs_code ? cle : `${cle}|${l.id}`;
    const g = parCle.get(famille);
    if (g) g.articles.push(l);
    else parCle.set(famille, { cle, articles: [l] });
  }
  // Tri stable : à ligne égale, l'ordre du premier article.
  const groupes = [...parCle.values()].map((g) => ({
    ...g,
    // Un poids saisi vaut pour ces articles-là : qu'un seul change, il se redemande.
    cle: `${g.cle}|${g.articles.map((a) => a.numero_ligne).sort((a, b) => a - b).join(',')}`,
  })).sort(
    (a, b) => (a.articles[0].ligne_rfcv ?? Infinity) - (b.articles[0].ligne_rfcv ?? Infinity) || 0,
  );
  const compte = new Map<number, number>();
  return groupes.map(({ cle, articles }, i) => {
    const [premier] = articles;
    const n = premier.ligne_rfcv;
    const soeurs = groupes.filter((g) => g.articles[0].ligne_rfcv === n).length;
    if (n !== null) compte.set(n, (compte.get(n) ?? 0) + 1);
    const saisi = d.poids_lignes?.[cle];
    const rfcv = n !== null && soeurs === 1 ? d.rfcv_lignes?.find((r) => r.numero === n) : undefined;
    const brut = totalOuRien(articles.map((a) => a.poids_brut));
    return {
      numero: n === null ? String(i + 1) : soeurs === 1 ? String(n) : `${n}.${compte.get(n)}`,
      cle,
      ligne_rfcv: n,
      articles,
      hs_code: premier.hs_code,
      libelle_sh: premier.libelle_sh,
      taux_dd: premier.taux_dd,
      code_en_base: premier.code_en_base,
      origine: (premier.origine ?? '').trim().toUpperCase() || null,
      quantite: totalOuRien(articles.map((a) => a.quantite)),
      valeur_fob: totalOuRien(articles.map((a) => a.valeur_fob)),
      poids_brut: brut ?? saisi?.brut ?? rfcv?.poids_brut ?? null,
      poids_net: totalOuRien(articles.map((a) => a.poids_net)) ?? saisi?.net ?? rfcv?.poids_net ?? null,
      poids_a_saisir: brut === null,
    };
  });
}

/** « Phare avant (+ 12 articles) ». */
export const designationGroupe = (g: GroupeCodage) =>
  g.articles[0].designation + (g.articles.length > 1 ? ` (+ ${g.articles.length - 1} article${g.articles.length > 2 ? 's' : ''})` : '');

/** Ce que la facture et le RFCV ne disent pas pareil, ligne par ligne. */
export function ecartsRfcv(d: DossierCodage, groupes: GroupeCodage[]): string[] {
  if (!d.rfcv_lignes?.length) return [];
  const ecarts: string[] = [];
  for (const r of d.rfcv_lignes) {
    const miens = groupes.filter((g) => g.ligne_rfcv === r.numero);
    if (!miens.length) {
      ecarts.push(`Ligne ${r.numero} du RFCV : aucun article ne lui est rattaché.`);
      continue;
    }
    const compare = (quoi: string, unite: string, attendu: number | null, valeurs: (number | null)[], marge: number) => {
      const total = totalOuRien(valeurs);
      if (attendu !== null && total !== null && Math.abs(attendu - total) > marge)
        ecarts.push(`Ligne ${r.numero} : ${quoi} de ${String(attendu).replace('.', ',')} ${unite} au RFCV, ${String(total).replace('.', ',')} pour ses articles.`);
    };
    if (r.devise === d.devise) compare('valeur FOB', d.devise, r.valeur_fob, miens.map((g) => g.valeur_fob), 0.01 * miens.length);
    compare('poids brut', 'kg', r.poids_brut, miens.map((g) => g.poids_brut), 0.01);
    const chiffres = (r.hs_code ?? '').replace(/\D/g, '');
    if (chiffres.length >= 6 && miens.length === 1 && miens[0].hs_code && !miens[0].hs_code.replace(/\D/g, '').startsWith(chiffres.slice(0, 6)))
      ecarts.push(`Ligne ${r.numero} : le RFCV porte le code ${r.hs_code}, vous retenez ${miens[0].hs_code}.`);
  }
  return ecarts;
}

/** Ce qui empêche encore le calcul des droits : articles par numéro, lignes de même. */
export function manquesAuCalcul(d: DossierCodage, lignes: LigneCodage[]) {
  const articles = (f: (l: LigneCodage) => boolean) => lignes.flatMap((l, i) => (f(l) ? [String(i + 1)] : []));
  const avecRfcv = lignes.some((l) => l.ligne_rfcv !== null);
  return {
    champs: (['taux_change', 'fret_total', 'assurance_total'] as const).filter((c) => d[c] === null),
    codes: articles((l) => !l.code_en_base),
    valeurs: articles((l) => l.valeur_fob === null),
    rattachements: avecRfcv ? articles((l) => l.ligne_rfcv === null) : [],
    poids: grouper(d, lignes).filter((g) => !g.poids_brut).map((g) => g.numero),
  };
}

/** Ordre de la fiche — le même que celui de la liquidation en base. */
export const COLONNES_LIGNES =
  'id, dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, ligne_rfcv, hs_code, libelle_sh, taux_dd, code_en_base, statut_tec, confiance, justification, justification_detaillee, proposition_ia, hs_code_valide_par_humain';

/** Le code retenu n'est plus celui que le modèle avait justifié. */
export const codeCorrige = (l: LigneCodage) =>
  !!l.proposition_ia && (l.proposition_ia.code_hs || null) !== l.hs_code;

/** À relire d'abord : code en défaut, puis confiance basse, puis moyenne. */
export function urgence(l: LigneCodage): number {
  if (!l.code_en_base) return 0;
  if (l.hs_code_valide_par_humain) return 4;
  if (l.confiance === 'basse' || l.confiance === null || l.statut_tec !== 'actif') return 1;
  return l.confiance === 'moyenne' ? 2 : 3;
}

/**
 * Appelle la fonction serveur et rend une phrase lisible en cas d'échec.
 *
 * Le délai par défaut du client est d'une minute, trop court pour la lecture
 * d'un dossier : la plateforme, elle, coupe à 150 secondes.
 */
export async function appelerCodage<T = unknown>(
  corps:
    | { action: 'extraire'; dossier_id: string }
    | { action: 'reperer'; dossier_id: string; lignes: string[] }
    | { action: 'classer_lot'; dossier_id: string; lignes: Repere[] }
    | { action: 'classer'; ligne_id: string },
): Promise<T> {
  const { data, error } = await supabase.functions.invoke('app_e08c374bc4_etat_codage', {
    body: corps,
    signal: AbortSignal.timeout(155_000),
  });
  if (!error) return data as T;
  const reponse = (error as { context?: unknown }).context;
  const detail = reponse instanceof Response ? await reponse.json().catch(() => null) : null;
  throw new PanneCodage(detail?.erreur ?? 'Le service n’a pas répondu. Vérifiez votre connexion et réessayez.', !!detail?.arret, !!detail?.attendre);
}

/**
 * `arret` : inutile d'insister, tous les articles suivants échoueraient aussi.
 * `attendre` : saturation passagère, la même demande passera plus tard.
 */
export class PanneCodage extends Error {
  arret: boolean;
  attendre: boolean;
  constructor(message: string, arret: boolean, attendre: boolean) {
    super(message);
    this.arret = arret;
    this.attendre = attendre;
  }
}

export interface Repere {
  id: string;
  positions: string[];
}

export const REPERAGE_MAX = 100;
const LOT_MAX = 15;
const POSITIONS_PAR_LOT = 6;

/**
 * Réunit les articles qui se jouent entre les mêmes positions du tarif : les
 * textes ne se lisent alors qu'une fois pour tout le lot.
 */
export function formerLots(reperes: Repere[]): Repere[][] {
  const lots: { articles: Repere[]; positions: Set<string> }[] = [];
  for (const r of [...reperes].sort((a, b) => a.positions.join().localeCompare(b.positions.join()))) {
    const lot = lots.find(
      (l) => l.articles.length < LOT_MAX && new Set([...l.positions, ...r.positions]).size <= POSITIONS_PAR_LOT,
    );
    if (lot) {
      lot.articles.push(r);
      r.positions.forEach((p) => lot.positions.add(p));
    } else lots.push({ articles: [r], positions: new Set(r.positions) });
  }
  return lots.map((l) => l.articles);
}
