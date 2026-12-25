import { jsPDF } from 'jspdf';
import { ENCRE, GRIS, GRIS_CLAIR, chiffre } from '@/lib/facture-pdf';
import { taxesOrdonnees } from '@/lib/declaration';
import { MENTION_CODAGE, codeCorrige, type DossierCodage, type LigneCodage } from '@/lib/codage';
import { decimal, dessinerArticles, dessinerDeclaration, net } from '@/lib/codage-formulaire';

/**
 * La fiche « État de codage » : les deux feuilles du formulaire papier
 * (codage-formulaire.ts), puis la liquidation et les justifications.
 */
const MARGE = 12;
const LARGEUR = 210;
const HAUTEUR = 297;
const UTILE = LARGEUR - 2 * MARGE;
const BAS = HAUTEUR - 18;

interface Colonne {
  titre: string;
  largeur: number;
  droite?: boolean;
}

/** La mention obligatoire et la pagination, une fois le nombre de pages connu. */
function piedDePage(doc: jsPDF, brouillon = false) {
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...ENCRE);
    doc.text(net(`${brouillon ? 'BROUILLON — codes non confirmés. ' : ''}${MENTION_CODAGE}`), LARGEUR / 2, HAUTEUR - 11, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...GRIS);
    doc.text(`Établi avec MayLary Group — page ${p} / ${pages}`, LARGEUR / 2, HAUTEUR - 7.5, { align: 'center' });
  }
}

/** Le formulaire vierge, à remplir à la main. */
export function construireModeleVierge(): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  dessinerDeclaration(doc, null);
  doc.addPage();
  dessinerArticles(doc, null, []);
  piedDePage(doc);
  return doc;
}

/** `annexes` à faux : les seules feuilles du formulaire, même avant la liquidation. */
export function construireFicheCodage(d: DossierCodage, lignes: LigneCodage[], regime: string, annexes = true): jsPDF {
  const liq = d.liquidation;
  if (annexes && !liq) throw new Error('Calculez la liquidation avant de demander le PDF complet.');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  dessinerDeclaration(doc, d);
  doc.addPage();
  dessinerArticles(doc, d, lignes);
  if (!annexes || !liq) {
    piedDePage(doc, d.statut !== 'valide');
    return doc;
  }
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

  doc.addPage();
  enTete();
  const c = liq.conversion;
  titre('Régime statistique', 12);
  rangee([['Régime', regime], ['Importateur', d.destinataire ?? ''], ['Fournisseur', d.expediteur ?? '']], 15);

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

  piedDePage(doc, d.statut !== 'valide');
  return doc;
}

const decimal3 = (n: number) => String(n).replace('.', ',');

export const nomFicheCodage = (reference: string | null) =>
  `etat-de-codage-${(reference || 'dossier').replace(/[^\w-]+/g, '-')}.pdf`;

/**
 * Ouvre un PDF prêt à imprimer.
 *
 * L'onglet s'ouvre pendant le clic, avant de construire le PDF : ouvert après,
 * le navigateur le prendrait pour une publicité. S'il est refusé quand même,
 * le fichier se télécharge.
 */
export function envoyerImpression(onglet: Window | null, pdf: jsPDF, nom: string) {
  if (!onglet || onglet.closed) return void pdf.save(nom);
  pdf.autoPrint();
  const url = URL.createObjectURL(pdf.output('blob'));
  onglet.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 600_000);
}
