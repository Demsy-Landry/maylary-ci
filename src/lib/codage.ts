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
  { code: 'declaration', titre: 'Déclaration en détail', aide: 'Tout ce qu’il y a à payer, article par article.' },
  { code: 'droits', titre: 'Droits et taxes', aide: 'Le calcul résumé dans un tableau.' },
  { code: 'justifications', titre: 'Justification des codes', aide: 'Pourquoi chaque code SH a été retenu.' },
] as const;
export type DocumentImprimable = (typeof DOCUMENTS_IMPRIMABLES)[number]['code'];

/** Ce qui empêche encore le calcul des droits. Les articles y sont par numéro. */
export function manquesAuCalcul(d: DossierCodage, lignes: LigneCodage[]) {
  const numeros = (f: (l: LigneCodage) => boolean) => lignes.flatMap((l, i) => (f(l) ? [i + 1] : []));
  return {
    champs: (['taux_change', 'fret_total', 'assurance_total'] as const).filter((c) => d[c] === null),
    codes: numeros((l) => !l.code_en_base),
    valeurs: numeros((l) => l.valeur_fob === null),
    poids: numeros((l) => !l.poids_brut),
  };
}

/** Ordre de la fiche — le même que celui de la liquidation en base. */
export const COLONNES_LIGNES =
  'id, dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, hs_code, libelle_sh, taux_dd, code_en_base, statut_tec, confiance, justification, justification_detaillee, proposition_ia, hs_code_valide_par_humain';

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
