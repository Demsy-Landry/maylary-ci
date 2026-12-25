import { jsPDF } from 'jspdf';
import { ENCRE, GRIS, GRIS_CLAIR, chiffre } from '@/lib/facture-pdf';
import { taxesOrdonnees } from '@/lib/declaration';
import { MENTION_CODAGE, codeCorrige, type DossierCodage, type LigneCodage } from '@/lib/codage';

/**
 * La fiche « État de codage » et ses annexes.
 *
 * Même parti que la déclaration (declaration-pdf.ts) : chaque case dans un
 * cadre, chiffres en gras, aucun sceau imité. Le fret s'affiche dans la devise
 * de la facture et l'assurance en XOF, comme sur la fiche remplie à la main ;
 * les notes de calcul portent les montants convertis.
 */
const MARGE = 12;
const LARGEUR = 210;
const HAUTEUR = 297;
const UTILE = LARGEUR - 2 * MARGE;
const BAS = HAUTEUR - 18;

/**
 * Les polices PDF standard ne connaissent qu'un jeu restreint de caractères.
 * Les autres s'impriment en signes sans rapport, ce qui sur un document
 * douanier se lit comme une erreur de fond.
 */
const net = (s: string) =>
  s
    .replace(/[\u00a0\u2000-\u200b\u202f\u2060]/g, ' ')
    .replace(/[\u2010\u2011\u2212]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/[^\n\u0020-\u00ff\u0152\u0153\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g, '?');

const decimal = (n: number | null | undefined) =>
  n === null || n === undefined
    ? '—'
    : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?=,|$))/g, ' ');

interface Colonne {
  titre: string;
  largeur: number;
  droite?: boolean;
}

export function construireFicheCodage(d: DossierCodage, lignes: LigneCodage[], regime: string): jsPDF {
  const liq = d.liquidation;
  if (!liq) throw new Error('Liquidez le dossier avant d’imprimer la fiche.');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 0;

  const ecrire = (taille: number, gras = false, couleur = ENCRE) => {
    doc.setFont('helvetica', gras ? 'bold' : 'normal');
    doc.setFontSize(taille);
    doc.setTextColor(...couleur);
  };
  const cadre = (epaisseur = 0.25) => {
    doc.setDrawColor(...GRIS);
    doc.setLineWidth(epaisseur);
  };
  const enTete = () => {
    ecrire(12, true);
    doc.text('ÉTAT DE CODAGE', MARGE, 15);
    ecrire(8, true);
    doc.text(net(`Réf. ${d.reference ?? '—'}`), LARGEUR - MARGE, 12, { align: 'right' });
    ecrire(7, false, GRIS);
    doc.text(
      d.statut === 'valide' && d.valide_le
        ? `Codes confirmés par le déclarant le ${new Date(d.valide_le).toLocaleDateString('fr-FR')}`
        : 'BROUILLON — codes non confirmés',
      LARGEUR - MARGE, 16, { align: 'right' },
    );
    doc.setDrawColor(...ENCRE);
    doc.setLineWidth(0.5);
    doc.line(MARGE, 18, LARGEUR - MARGE, 18);
    y = 22;
  };
  const place = (h: number) => {
    if (y + h <= BAS) return false;
    doc.addPage();
    enTete();
    return true;
  };
  const titre = (texte: string, suite: number) => {
    place(8 + suite);
    doc.setFillColor(...GRIS_CLAIR);
    doc.rect(MARGE, y, UTILE, 5.5, 'F');
    ecrire(7.5, true);
    doc.text(net(texte.toUpperCase()), MARGE + 2, y + 3.9);
    y += 7;
  };
  const rangee = (cases: [string, string][], hauteur = 11) => {
    place(hauteur + 1.5);
    const l = (UTILE - (cases.length - 1) * 1.5) / cases.length;
    cases.forEach(([intitule, valeur], i) => {
      const x = MARGE + i * (l + 1.5);
      cadre();
      doc.rect(x, y, l, hauteur);
      ecrire(5.8, false, GRIS);
      doc.text(net(intitule), x + 1.5, y + 3);
      ecrire(8, true);
      const max = Math.max(1, Math.floor((hauteur - 4) / 3.4));
      (doc.splitTextToSize(net(valeur || '—'), l - 3) as string[])
        .slice(0, max)
        .forEach((t, k) => doc.text(t, x + 1.5, y + 7 + k * 3.4));
    });
    y += hauteur + 1.5;
  };
  const tableau = (colonnes: Colonne[], rangees: string[][], total?: string[]) => {
    const ligne = (valeurs: string[], gras: boolean, fond: boolean) => {
      if (fond) {
        doc.setFillColor(...GRIS_CLAIR);
        doc.rect(MARGE, y, UTILE, 5.4, 'F');
      }
      cadre(0.15);
      let x = MARGE;
      colonnes.forEach((c, i) => {
        doc.rect(x, y, c.largeur, 5.4);
        ecrire(7, gras);
        doc.text(net(valeurs[i] ?? ''), c.droite ? x + c.largeur - 1.2 : x + 1.2, y + 3.7, { align: c.droite ? 'right' : 'left' });
        x += c.largeur;
      });
      y += 5.4;
    };
    const tetes = () => ligne(colonnes.map((c) => c.titre), true, true);
    tetes();
    for (const r of rangees) {
      if (place(5.4)) tetes();
      ligne(r, true, false);
    }
    if (total) {
      if (place(5.4)) tetes();
      ligne(total, true, true);
    }
    y += 3;
  };

  enTete();

  // ---------- En-tête ----------
  const e = d.entete;
  titre('Identification', 12);
  rangee([['Régime statistique', regime], ['Bureau', e.bureau ?? '']]);
  rangee([['Procédure', e.procedure ?? ''], ['Répertoire', e.repertoire ?? ''], ['D.S. précédente', e.ds_precedente ?? '']]);
  rangee([['Importateur / exportateur réel — raison sociale', d.destinataire ?? ''], ['N° RC', e.importateur_rc ?? '']], 15);
  rangee([["Fournisseur à l'étranger", d.expediteur ?? '']], 15);
  rangee([['Transport', e.transport ?? ''], ['Règlement financier', e.reglement_financier ?? ''], ['Nombre de colis', d.nombre_colis === null ? '' : String(d.nombre_colis)]]);

  // ---------- Articles ----------
  const c = liq.conversion;
  const net_total = lignes.every((l) => l.poids_net !== null) ? lignes.reduce((s, l) => s + (l.poids_net ?? 0), 0) : null;
  titre('Articles', 14);
  tableau(
    [
      { titre: 'N°', largeur: 10 },
      { titre: 'Tarif (SH)', largeur: 28 },
      { titre: 'Origine', largeur: 20 },
      { titre: 'Poids brut (kg)', largeur: 25, droite: true },
      { titre: 'Poids net (kg)', largeur: 25, droite: true },
      { titre: `FOB (${c.devise})`, largeur: 28, droite: true },
      { titre: `Fret (${c.devise})`, largeur: 24, droite: true },
      { titre: 'Assurance (XOF)', largeur: 26, droite: true },
    ],
    lignes.map((l, i) => [
      String(i + 1),
      l.hs_code ?? '',
      (l.origine ?? '—').slice(0, 12),
      decimal(l.poids_brut),
      decimal(l.poids_net),
      decimal(l.valeur_fob),
      chiffre((c.fret_devise * (l.poids_brut ?? 0)) / c.poids_lignes_kg),
      chiffre(liq.lignes[i].assurance_fcfa),
    ]),
    ['', 'TOTAUX', '', decimal(c.poids_lignes_kg), decimal(net_total), decimal(c.fob_devise), decimal(c.fret_devise), chiffre(liq.globaux.assurance_total_fcfa)],
  );

  // ---------- Notes de calcul ----------
  const g = liq.globaux;
  titre('Notes de calcul', 26);
  rangee([
    [`FOB — ${decimal(c.fob_devise)} ${c.devise}, taux ${decimal3(c.taux)}`, `${chiffre(g.fob_total_fcfa)} XOF`],
    [`Fret — ${decimal(c.fret_devise)} ${c.devise}`, `${chiffre(g.fret_total_fcfa)} XOF`],
    ['Assurance', `${chiffre(g.assurance_total_fcfa)} XOF`],
    ['CAF TOTAL', `${chiffre(g.caf_total_fcfa)} XOF`],
  ]);
  rangee(taxesOrdonnees(liq.totaux_taxes).map(([code, m]): [string, string] => [code, chiffre(m)]));
  place(15);
  doc.setDrawColor(...ENCRE);
  doc.setLineWidth(0.8);
  doc.rect(MARGE, y, UTILE, 12);
  ecrire(9, true);
  doc.text('TOTAL GÉNÉRAL', MARGE + 3, y + 7.6);
  ecrire(15, true);
  doc.text(`${chiffre(liq.total_a_payer_fcfa)} XOF`, LARGEUR - MARGE - 3, y + 8.2, { align: 'right' });
  y += 15;

  // ---------- Liquidation par article ----------
  titre('Liquidation par article (XOF)', 14);
  const codes = ['DD', 'RST', 'PCS', 'PUA', 'PCC', 'TVA'];
  tableau(
    [
      { titre: 'N°', largeur: 10 },
      { titre: 'CAF', largeur: 28, droite: true },
      { titre: 'Taux DD', largeur: 16, droite: true },
      ...codes.map((code) => ({ titre: code, largeur: code === 'DD' || code === 'TVA' ? 24 : 15, droite: true })),
      { titre: 'Total ligne', largeur: 24, droite: true },
    ],
    liq.lignes.map((l, i) => {
      const m = Object.fromEntries(l.taxes.map((t) => [t.code, t.montant_fcfa]));
      return [
        String(i + 1),
        chiffre(l.caf_fcfa),
        `${decimal(lignes[i].taux_dd)} %`,
        ...codes.map((code) => chiffre(m[code] ?? 0)),
        chiffre(l.taxes.reduce((s, t) => s + t.montant_fcfa, 0)),
      ];
    }),
  );

  // ---------- Annexes ----------
  doc.addPage();
  enTete();
  titre('Annexe — justification du classement par article', 40);
  const paragraphe = (texte: string, taille: number, gras = false) => {
    ecrire(taille, gras);
    for (const t of doc.splitTextToSize(net(texte), UTILE - 2) as string[]) {
      place(taille * 0.45);
      // Un saut de page redessine l'en-tête avec sa propre police.
      ecrire(taille, gras);
      doc.text(t, MARGE + 1, y + 2.6);
      y += taille * 0.45;
    }
  };
  lignes.forEach((l, i) => {
    place(42);
    ecrire(9, true);
    doc.text(`ARTICLE ${i + 1}`, MARGE, y + 3);
    y += 5;
    paragraphe(l.designation, 7.5, true);
    y += 1.5;
    const corrige = codeCorrige(l);
    rangee([
      ['Code SH retenu', l.hs_code ?? ''],
      ['Taux DD (base TEC)', l.taux_dd === null ? 'non confirmé' : `${decimal(l.taux_dd)} %`],
      ["Confiance de l'IA", l.proposition_ia ? (corrige ? 'sans objet' : (l.confiance ?? '')) : 'sans objet'],
      ['Confirmé par le déclarant', l.hs_code_valide_par_humain ? 'OUI' : 'NON'],
    ]);
    rangee([['Libellé au tarif', l.libelle_sh ?? '']], 14);
    if (corrige) {
      paragraphe(
        `Code choisi par le déclarant. L'IA proposait ${l.proposition_ia?.code_hs || 'aucun code'} ; relisez la justification ci-dessous, qui peut porter sur cette proposition.`,
        7, true,
      );
    }
    if (l.justification) paragraphe(l.justification, 7.5);
    y += 1;
    paragraphe(l.justification_detaillee || 'Aucune justification détaillée renseignée.', 7);
    y += 5;
  });

  // Le pied vient en dernier : c'est seulement ici qu'on connaît le nombre de pages.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    cadre(0.2);
    doc.line(MARGE, HAUTEUR - 14, LARGEUR - MARGE, HAUTEUR - 14);
    ecrire(6.8, true);
    doc.text(net(MENTION_CODAGE), LARGEUR / 2, HAUTEUR - 10, { align: 'center' });
    ecrire(6, false, GRIS);
    doc.text(`Établi avec MayLary Group — page ${p} / ${pages}`, LARGEUR / 2, HAUTEUR - 6.5, { align: 'center' });
  }
  return doc;
}

const decimal3 = (n: number) => String(n).replace('.', ',');

export const nomFicheCodage = (reference: string | null) =>
  `etat-de-codage-${(reference || 'dossier').replace(/[^\w-]+/g, '-')}.pdf`;
