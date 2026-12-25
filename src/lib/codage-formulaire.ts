import type { jsPDF } from 'jspdf';
import { ENCRE, GRIS, chiffre } from '@/lib/facture-pdf';
import { dateSixChiffres, repartir, type DossierCodage, type LigneCodage } from '@/lib/codage';

/**
 * Les deux feuilles de l'état de codage, d'après le formulaire papier :
 * la déclaration en détail, puis le tableau des articles.
 *
 * Les positions sont relevées sur le formulaire (A4, en millimètres), y compris
 * le nombre de cases de chaque rubrique. Sans dossier, les mêmes fonctions
 * tracent le modèle vierge.
 */
const G = 12;
const D = 198;
const CASE = 3.85;
const H = 5.5;
const HAUT = 14;
const BAS = 279;

/** Les polices PDF standard ne connaissent que ce jeu de caractères. */
export const net = (s: string) =>
  s
    .replace(/[\u00a0\u2000-\u200b\u202f\u2060]/g, ' ')
    .replace(/[\u2010\u2011\u2212]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/[^\n\u0020-\u00ff\u0152\u0153\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g, '?');

export const decimal = (n: number | null | undefined) =>
  n === null || n === undefined
    ? '—'
    : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?=,|$))/g, ' ');

/** « Merck KGaA, 64271 Darmstadt » : la raison sociale, puis l'adresse. */
const separer = (s: string | null): [string, string] => {
  const [nom, ...reste] = (s ?? '').split(/\s*[\n,;]\s*/).filter(Boolean);
  return [nom ?? '', reste.join(' ')];
};

function crayon(doc: jsPDF) {
  const ecrire = (taille: number, gras = false, couleur = ENCRE) => {
    doc.setFont('helvetica', gras ? 'bold' : 'normal');
    doc.setFontSize(taille);
    doc.setTextColor(...couleur);
  };
  const trait = (x1: number, y1: number, x2: number, y2: number, epaisseur = 0.2) => {
    doc.setDrawColor(...ENCRE);
    doc.setLineWidth(epaisseur);
    doc.line(x1, y1, x2, y2);
  };
  const texte = (s: string, x: number, y: number, taille = 6.5, gras = false) => {
    ecrire(taille, gras);
    doc.text(net(s), x, y);
  };
  /** Écrit sur une ligne, en réduisant le corps plutôt qu'en coupant. */
  const ajuster = (s: string, x: number, y: number, largeur: number, taille: number, align: 'left' | 'center' | 'right' = 'left') => {
    let t = taille;
    let v = net(s);
    ecrire(t, true);
    while (t > 4.5 && doc.getTextWidth(v) > largeur) ecrire((t -= 0.25), true);
    while (v.length > 1 && doc.getTextWidth(v) > largeur) v = `${v.replace(/…$/, '').slice(0, -1)}…`;
    doc.text(v, align === 'left' ? x : align === 'center' ? x + largeur / 2 : x + largeur, y, { align });
  };
  /** Un caractère par case. Trop long : la valeur entière, sans les séparations. */
  const cases = (x: number, y: number, n: number, valeur = '') => {
    const v = net(valeur.replace(/\s+/g, ' ').trim().toUpperCase());
    const l = n * CASE;
    doc.setDrawColor(...ENCRE);
    doc.setLineWidth(0.2);
    doc.rect(x, y, l, H);
    if (v.length > n) return ajuster(v, x + 0.6, y + 3.9, l - 1.2, 8.5);
    for (let i = 1; i < n; i += 1) trait(x + i * CASE, y, x + i * CASE, y + H);
    ecrire(9, true);
    [...v].forEach((c, i) => doc.text(c, x + (i + 0.5) * CASE, y + 4, { align: 'center' }));
  };
  /** Jour, mois, année : séparations pleines entre eux, amorces entre les chiffres. */
  const date = (x: number, y: number, valeur = '') => {
    doc.setDrawColor(...ENCRE);
    doc.setLineWidth(0.2);
    doc.rect(x, y, 6 * CASE, H);
    for (let i = 1; i < 6; i += 1) trait(x + i * CASE, y + (i % 2 ? H - 1.6 : 0), x + i * CASE, y + H);
    ecrire(9, true);
    [...dateSixChiffres(valeur)].forEach((c, i) => doc.text(c, x + (i + 0.5) * CASE, y + 4, { align: 'center' }));
  };
  return { ecrire, trait, texte, ajuster, cases, date };
}

/** Feuille 1 : « SYDAM — Déclaration en détail — État de codage ». */
export function dessinerDeclaration(doc: jsPDF, d: DossierCodage | null) {
  const { ecrire, trait, texte, ajuster, cases, date } = crayon(doc);
  const e = d?.entete ?? {};
  const barre = (y: number) => trait(G, y, D, y, 0.3);

  // Cadre, avec les trois titres posés dans le trait du haut.
  trait(G, HAUT, G, BAS, 0.5);
  trait(D, HAUT, D, BAS, 0.5);
  trait(G, BAS, D, BAS, 0.5);
  let x = G;
  for (const [t, debut] of [['SYDAM', 27], ['DÉCLARATION EN DÉTAIL', 64], ['ÉTAT DE CODAGE', 124]] as const) {
    trait(x, HAUT, debut - 1.5, HAUT, 0.5);
    texte(t, debut, HAUT + 1, 8.5, true);
    x = debut + doc.getTextWidth(t) + 1.5;
  }
  trait(x, HAUT, D, HAUT, 0.5);

  texte('RÉGIME STATISTIQUE :', 14, 22, 7.5);
  cases(61, 18, 4, d?.regime);
  texte('BUREAU :', 14, 30.5, 7.5);
  cases(32, 26.5, 4, e.bureau);
  texte('PROCÉDURE :', 76, 30.5, 7.5);
  cases(98, 26.5, 3, e.procedure);
  texte('RÉPERTOIRE :', 136, 30.5, 7.5);
  cases(158, 26.5, 8, e.repertoire);
  barre(34);

  const X33 = D - 33 * CASE;
  const [importateur, importateurAdresse] = separer(d?.destinataire ?? null);
  texte('IMPORTATEUR ou EXPORTATEUR RÉEL :', 14, 37.5, 7.5);
  texte('n° R.C.', 14, 42.5);
  cases(14, 43.5, 13, e.importateur_rc);
  texte('raison sociale', X33, 42.5);
  cases(X33, 43.5, 33, importateur);
  texte('adresse ou B.P.', X33, 51.6);
  cases(X33, 52.5, 33, e.importateur_adresse || importateurAdresse);
  barre(60);

  const [fournisseur, fournisseurAdresse] = separer(d?.expediteur ?? null);
  texte("FOURNISSEUR ou DESTINATAIRE À L'ÉTRANGER :", 14, 63.5, 7.5);
  texte('n° agrément à la T.C.R.', 14, 67.6);
  cases(14, 68.5, 13, e.fournisseur_tcr);
  texte('raison sociale', X33, 67.6);
  cases(X33, 68.5, 33, fournisseur);
  texte('pays', 54.5, 76.6);
  cases(54.5, 77.5, 3, e.fournisseur_pays);
  texte('pays, adresse ou B.P.', X33, 76.6);
  cases(X33, 77.5, 33, e.fournisseur_adresse || fournisseurAdresse);
  barre(85);

  texte('D.S. PRÉCÉDENTE :', 14, 88.5, 7.5);
  texte('type', 54.5, 87.8);
  cases(54.5, 88.7, 4, e.ds_type);
  texte('n° de déclaration', 73.5, 87.8);
  cases(73.5, 88.7, 12, e.ds_numero);
  texte('bureau', 122, 87.8);
  cases(122, 88.7, 4, e.ds_bureau);
  texte('date', 141, 87.8);
  date(141, 88.7, e.ds_date);
  barre(96);

  texte('RÉF. CEAO PRÉCÉDENTE :', 14, 99.5, 7.5);
  texte('type', 54.5, 98.8);
  cases(54.5, 99.7, 4, e.ceao_type);
  texte('n° de déclaration', 73.5, 98.8);
  cases(73.5, 99.7, 12, e.ceao_numero);
  texte('bureau', 122, 98.8);
  cases(122, 99.7, 10, e.ceao_bureau);
  texte('date', 163.5, 98.8);
  date(163.5, 99.7, e.ceao_date);
  barre(107);

  texte('TRANSPORT :', 14, 110.5, 7.5);
  texte('lieu chgt', 54.5, 109.8);
  cases(54.5, 110.7, 4, e.transport_lieu);
  texte('n° titre de transport', 73.5, 109.8);
  cases(73.5, 110.7, 11, e.transport_titre);
  texte('n° escale / vol', 118, 109.8);
  cases(118, 110.7, 6, e.transport_vol);
  texte('date', 144, 109.8);
  date(144, 110.7, e.transport_date);
  texte('mode', 54.5, 118.8);
  cases(54.5, 119.7, 1, e.transport_mode);
  texte('identification du moyen de transport', 73.5, 118.8);
  cases(73.5, 119.7, 20, e.transport_moyen);
  texte('nationalité', 153, 118.8);
  cases(153, 119.7, 3, e.transport_nationalite);
  barre(127);

  texte('BUR. FRT :', 14, 133, 7.5);
  cases(36.5, 129, 4, e.bureau_frontiere);
  texte('BUR. DEST. :', 60, 133, 7.5);
  cases(78.7, 129, 4, e.bureau_destination);
  texte('PROVENANCE :', 107, 133, 7.5);
  cases(129, 129, 3, e.provenance);
  texte('DEST. FINALE :', 151, 133, 7.5);
  cases(174.5, 129, 3, e.destination_finale);
  texte('N° DE MAGASIN :', 14, 140, 7.5);
  cases(44.5, 136, 4, e.magasin);
  texte('ENTREPÔT :', 107, 140, 7.5);
  cases(129, 136, 4, e.entrepot);
  barre(143.5);

  texte("N° CONVENTION D'AT.", 14, 149.2, 7.5);
  cases(56.4, 145.2, 10, e.convention_at);
  texte('DURÉE RÉGIME (en mois) :', 97, 149.2, 7.5);
  cases(133, 145.2, 2, e.duree_regime);
  texte('AMORTISSEMENT (en années)', 145, 149.2, 7.5);
  cases(D - 2 * CASE, 145.2, 2, e.amortissement);
  barre(152.5);

  texte('RÈGLEMENT FINANCIER', 14, 156, 7.5);
  texte('nature du contrat :', 84, 158);
  cases(105, 154, 3, e.nature_contrat);
  texte('relation acheteur / vendeur :', 127, 158);
  cases(D - 10 * CASE, 154, 1, e.relation_acheteur);
  texte('banque domiciliataire :', 14, 165.5);
  cases(55.5, 161.5, 4, e.banque);
  texte('n° du dossier de domiciliation :', 124, 165.5);
  cases(D - 10 * CASE, 161.5, 10, e.domiciliation);
  // Trois rangs, comme sur le formulaire ; un seul règlement, au rang du milieu.
  const rangs: [string, number, number, number, string | undefined][] = [
    ['mode régl.', 27, 33.4, 1, e.mode_reglement],
    ['devise', 46.7, 46.7, 3, d?.devise],
    ['montant et pays de transfert', 63.7, 63.7, 10, e.montant_transfert?.replace(/\s/g, '')],
    ['', 0, 106.6, 3, e.pays_transfert],
  ];
  for (const [titre, xt, xc, n, valeur] of rangs) {
    if (titre) texte(titre, xt, 170.6);
    for (let r = 0; r < 3; r += 1) cases(xc, 171.7 + r * H, n, r === 1 ? valeur : '');
  }
  texte('titulaire du dossier : n° R.C.', 14, 192.6);
  cases(14, 193.5, 13, e.titulaire_rc);
  texte('raison sociale', X33, 192.6);
  cases(X33, 193.5, 33, e.titulaire_nom);
  texte('adresse ou B.P.', X33, 201.6);
  cases(X33, 202.5, 33, e.titulaire_adresse);
  barre(211);

  // ---------- Notes : les conversions, comme on les pose à la main ----------
  texte('NOTES :', 14, 215, 7.5);
  const liq = d?.liquidation;
  if (liq) {
    const { globaux: g, conversion: c } = liq;
    const poser = (y: number, titre: string, source: string, francs: number) => {
      texte(titre, 16, y, 9.5, true);
      ajuster(source, 28, y, 34, 9.5, 'right');
      texte('=', 65, y, 9.5);
      ajuster(chiffre(francs), 68, y, 30, 9.5, 'right');
    };
    poser(222, 'FOB', `${decimal(c.fob_devise)} ${c.devise}`, g.fob_total_fcfa);
    poser(229, 'Fret', `${decimal(c.fret_devise)} ${c.devise}`, g.fret_total_fcfa);
    poser(236, 'Ass.', `${decimal(g.assurance_total_fcfa)} XOF`, g.assurance_total_fcfa);
    trait(100, 217.5, 102, 217.5, 0.3);
    trait(102, 217.5, 102, 237.5, 0.3);
    trait(100, 237.5, 102, 237.5, 0.3);
    trait(102, 227.5, 104, 227.5, 0.3);
    ajuster(`CAF = ${chiffre(g.caf_total_fcfa)}`, 105.5, 229, 40, 11);
    const droite = (y: number, titre: string, v: number, taille: number) => {
      texte(titre, 150, y, taille, true);
      ajuster(chiffre(v), 170, y, 26, taille, 'right');
    };
    droite(222, 'RPI', liq.totaux_taxes.RPI ?? 0, 8.5);
    droite(229, 'TS', liq.totaux_taxes.TS ?? 0, 8.5);
    droite(236, 'TOTAL', liq.total_a_payer_fcfa, 9.5);
    ecrire(6, false, GRIS);
    doc.text(`Taux : 1 ${c.devise} = ${String(c.taux).replace('.', ',')} XOF. Total : droits et taxes, RPI et TS compris.`, 16, 243.5);
  }
  barre(247);

  // ---------- Bas de feuille : numéros, bon à enlever, signature ----------
  trait(93.6, 247, 93.6, BAS, 0.4);
  trait(162.5, 247, 162.5, BAS, 0.4);
  const reglette = (y: number, titre: string, n: number, valeur = '') => {
    texte(titre, 14, y);
    const v = net(valeur.trim().toUpperCase());
    const l = n * CASE;
    trait(46, y + 0.8, 46 + l, y + 0.8);
    if (v.length > n) return ajuster(v, 46.5, y, l - 1, 8.5);
    for (let i = 0; i <= n; i += 1) trait(46 + i * CASE, y + (i % n ? -0.6 : -3), 46 + i * CASE, y + 0.8);
    ecrire(9, true);
    [...v].forEach((c, i) => doc.text(c, 46 + (i + 0.5) * CASE, y, { align: 'center' }));
  };
  reglette(253, 'n° de travail', 7, e.numero_travail);
  reglette(260, "n° d'enregistrement", 12, e.numero_enregistrement);
  texte('n° dossier', 14, 267);
  trait(46, 264, 46, 267.8);
  trait(46, 267.8, 46 + 12 * CASE, 267.8);
  ajuster(e.numero_dossier ?? '', 47, 267, 12 * CASE - 2, 9);
  reglette(274, 'date', 6, dateSixChiffres(e.date_declaration ?? ''));
  const points = (x1: number, x2: number, y: number) => {
    doc.setLineDashPattern([0.3, 0.7], 0);
    trait(x1, y, x2, y, 0.15);
    doc.setLineDashPattern([], 0);
  };
  texte('B.A.E. pour', 95.5, 252);
  points(109, 134, 252);
  texte('colis', 135.5, 252);
  texte('À', 95.5, 260);
  points(99, 134, 260);
  texte('le', 135.5, 260);
  points(139, 160, 260);
  texte("l'inspecteur de visite :", 95.5, 267);
  texte('À', 164.5, 252);
  points(168, 196, 252);
  texte('le', 164.5, 260);
  points(168, 196, 260);
  texte('le déclarant', 164.5, 267);
}

const COLONNES = [
  { titre: 'Colis', l: 14 },
  { titre: 'TARIF', l: 50 },
  { titre: 'Origine', l: 16 },
  { titre: 'Brut', l: 17 },
  { titre: 'Net', l: 16 },
  { titre: 'FOB', l: 27 },
  { titre: 'FRET', l: 19 },
  { titre: 'ASSURANCE', l: 27 },
];
/** « Poids » coiffe les deux colonnes Brut et Net. */
const POIDS = { debut: 3, fin: 5 };
const TETE = 13;
const RANG = 9.7;
const RANGS = 26;
/** Le RFCV et les devises en haut, un rang vide et les totaux en bas. */
const PAR_FEUILLE = RANGS - 4;

/** La somme, ou rien s'il manque une valeur : un total partiel tromperait. */
const somme = (valeurs: (number | null)[]) =>
  valeurs.length === 0 || valeurs.some((v) => v === null)
    ? null
    : Math.round(valeurs.reduce<number>((t, v) => t + (v ?? 0), 0) * 1000) / 1000;

/**
 * Feuille 2 et suivantes : le tableau des articles, totaux au bas du dernier.
 * Il se remplit de ce qui est connu, avant même la liquidation.
 */
export function dessinerArticles(doc: jsPDF, d: DossierCodage | null, lignes: LigneCodage[]) {
  const { trait, ajuster } = crayon(doc);
  const bruts = somme(lignes.map((l) => l.poids_brut));
  const nets = somme(lignes.map((l) => l.poids_net));
  const fobs = somme(lignes.map((l) => l.valeur_fob));
  const part = (total: number | null | undefined, base: number | null, poids: (number | null)[]) =>
    total !== null && total !== undefined && base ? repartir(total, poids.map((p) => p ?? 0)) : null;
  const frets = part(d?.fret_total, bruts, lignes.map((l) => l.poids_brut));
  const assurances = part(d?.assurance_total, fobs, lignes.map((l) => l.valeur_fob));
  const ou = (n: number | null | undefined) => (n === null || n === undefined ? '' : decimal(n));
  const bords = COLONNES.reduce<number[]>((x, c) => [...x, x[x.length - 1] + c.l], [G]);
  const bas = HAUT + TETE + RANGS * RANG;

  const feuilles = Math.max(1, Math.ceil(lignes.length / PAR_FEUILLE));
  for (let f = 0; f < feuilles; f += 1) {
    if (f > 0) doc.addPage();

    // ---------- Quadrillage et titres ----------
    trait(G, HAUT, D, HAUT, 0.3);
    for (let n = 0; n <= RANGS; n += 1) trait(G, HAUT + TETE + n * RANG, D, HAUT + TETE + n * RANG, n === 0 ? 0.3 : 0.2);
    bords.forEach((x, i) => {
      // Le numéro de RFCV occupe les deux premières colonnes de son rang.
      if (i === 1 && d) {
        trait(x, HAUT, x, HAUT + TETE);
        trait(x, HAUT + TETE + RANG, x, bas);
      } else trait(x, i === POIDS.debut + 1 ? HAUT + TETE / 2 : HAUT, x, bas);
    });
    trait(bords[POIDS.debut], HAUT + TETE / 2, bords[POIDS.fin], HAUT + TETE / 2);
    COLONNES.forEach((c, i) => {
      const y = i >= POIDS.debut && i < POIDS.fin ? HAUT + TETE - 2 : HAUT + TETE / 2 + 1.3;
      ajuster(c.titre, bords[i] + 1, y, c.l - 2, 9, 'center');
    });
    ajuster('Poids', bords[POIDS.debut], HAUT + TETE / 2 - 2, bords[POIDS.fin] - bords[POIDS.debut], 9, 'center');
    if (!d) continue;

    const rang = (n: number, valeurs: string[], taille = 10.5) =>
      valeurs.forEach((v, i) => {
        if (v) ajuster(v, bords[i] + 1, HAUT + TETE + n * RANG + 6.3, COLONNES[i].l - 2, taille, 'center');
      });
    const rfcv = d.entete.rfcv?.trim();
    ajuster(
      rfcv ? `RFCV n° ${rfcv}` : d.reference ? `Réf. ${d.reference}` : '',
      G + 2, HAUT + TETE + 6.3, bords[POIDS.debut] - G - 4, 11,
    );
    rang(1, [d.nombre_colis === null ? '' : String(d.nombre_colis), '', '', 'kg', 'kg', d.devise, d.devise, 'XOF'], 9);
    lignes.slice(f * PAR_FEUILLE, (f + 1) * PAR_FEUILLE).forEach((l, i) => {
      const k = f * PAR_FEUILLE + i;
      rang(i + 2, [
        `L${k + 1}`, l.hs_code ?? '', l.origine ?? '', ou(l.poids_brut), ou(l.poids_net), ou(l.valeur_fob),
        ou(frets?.[k]), ou(assurances?.[k]),
      ]);
    });
    if (f === feuilles - 1 && lignes.length > 0) {
      rang(lignes.length - f * PAR_FEUILLE + 3, [
        '', 'TOTAUX', '', ou(bruts), ou(nets), ou(fobs), ou(d.fret_total), ou(d.assurance_total),
      ]);
    }
  }
}
