import { jsPDF } from 'jspdf';
import { ENCRE, GRIS, GRIS_CLAIR, chiffre } from '@/lib/facture-pdf';
import { tauxTva, taxesHorsTotal, taxesOrdonnees, type LigneDeclaration, type ValeursDeclaration } from '@/lib/declaration';
import { construireDeclarationPdf } from '@/lib/declaration-pdf';
import { MENTION_CODAGE, codeCorrige, designationGroupe, estProvisoire, grouper, type DocumentImprimable, type DossierCodage, type GroupeCodage, type LigneCodage, type LiquidationCodage } from '@/lib/codage';
import { decimal, dessinerArticles, dessinerDeclaration, net } from '@/lib/codage-formulaire';

/**
 * Ce qui s'imprime d'un dossier : l'état de codage (codage-formulaire.ts), la
 * déclaration en détail (declaration-pdf.ts), les droits et les justifications.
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

type Etat = 'valide' | 'brouillon' | 'provisoire';
const mention = (etat: Etat) =>
  `${etat === 'valide' ? '' : `BROUILLON — codes non confirmés${etat === 'provisoire' ? ', valeurs provisoires sans RFCV' : ''}. `}${MENTION_CODAGE}`;

/** La mention obligatoire et la pagination, de la page `debut` à la dernière. */
function piedDePage(doc: jsPDF, etat: Etat, debut = 1) {
  const pages = doc.getNumberOfPages() - debut + 1;
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(debut + p - 1);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...ENCRE);
    doc.text(net(mention(etat)), LARGEUR / 2, HAUTEUR - 11, { align: 'center' });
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
  piedDePage(doc, 'valide');
  return doc;
}

/**
 * La déclaration en détail, remplie depuis le dossier.
 *
 * Une case que le dossier ne connaît pas reste vide : le document sert à
 * savoir quoi payer, pas à faire croire que tout est renseigné.
 */
function donneesDeclaration(d: DossierCodage, lignes: GroupeCodage[], liq: LiquidationCodage) {
  const e = d.entete ?? {};
  const origines = [...new Set(lignes.map((l) => l.origine).filter(Boolean))];
  const nets = lignes.map((l) => l.poids_net);
  const n = (v: number | null) => (v === null ? '' : decimal(v));
  // 1, 2 et 3 : sorties ; 8 : transit ; le reste entre sur le territoire.
  const type = /^[123]/.test(d.regime) ? 'EX' : d.regime.startsWith('8') ? 'EU' : 'IM';
  const valeurs: ValeursDeclaration = {
    type_declaration: type,
    reference: d.reference ?? '',
    regime: d.regime,
    bureau: e.bureau ?? '',
    date: e.date_declaration || new Date().toLocaleDateString('fr-FR'),
    importateur: [d.destinataire, e.importateur_adresse].filter(Boolean).join(', '),
    rccm_cc: e.importateur_rc ?? '',
    exportateur: [d.expediteur, e.fournisseur_adresse].filter(Boolean).join(', '),
    pays_expedition: e.provenance || e.fournisseur_pays || '',
    pays_origine: origines.length > 1 ? 'Plusieurs, voir articles' : (origines[0] ?? ''),
    pays_destination: e.destination_finale || (type === 'IM' ? 'CI' : ''),
    mode_transport: e.transport_mode ?? '',
    moyen_transport: e.transport_moyen || e.transport_vol || '',
    lieu_chargement: e.transport_lieu ?? '',
    localisation: e.magasin ?? '',
    document_precedent: e.ds_numero ?? '',
    numero_connaissement: e.transport_titre ?? '',
    incoterm: e.nature_contrat ?? '',
    documents_joints: e.rfcv ? `RFCV n° ${e.rfcv}` : '',
    devise: d.devise,
    taux_change: d.taux_change === null ? '' : decimal3(d.taux_change),
    total_colis: d.nombre_colis === null ? '' : String(d.nombre_colis),
    masse_brute: n(d.poids_brut_total ?? liq.globaux.poids_brut_total_kg),
    masse_nette: nets.includes(null) ? '' : n(nets.reduce<number>((t, v) => t + (v ?? 0), 0)),
  };
  const articles = lignes.map((l, i): LigneDeclaration => ({
    cle: i, numero: l.numero, designation: designationGroupe(l), code_hs: l.hs_code ?? '', origine: l.origine ?? '',
    preference: '', fob: n(l.valeur_fob), poids_brut: n(l.poids_brut), poids_net: n(l.poids_net),
    quantite: n(l.quantite), unite: '', designation_tec: l.libelle_sh, taux_dd: l.taux_dd, verifie: l.code_en_base,
  }));
  return {
    valeurs,
    lignes: articles,
    liquidation: liq,
    mention: net(mention(d.statut === 'valide' ? 'valide' : estProvisoire(lignes) ? 'provisoire' : 'brouillon')),
  };
}

/** Un seul PDF, fait des documents cochés, dans l'ordre où ils servent. */
export function construireImpression(
  d: DossierCodage,
  lignes: LigneCodage[],
  choix: ReadonlySet<DocumentImprimable>,
  libelles: Record<string, Record<string, string>> = {},
): jsPDF {
  const liq = d.liquidation;
  if (!liq && [...choix].some((c) => c !== 'etat')) throw new Error('Les droits ne sont pas encore calculés.');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const groupes = grouper(d, lignes);
  const etat: Etat = d.statut === 'valide' ? 'valide' : estProvisoire(groupes) ? 'provisoire' : 'brouillon';
  let commence = false;
  const ouvrir = () => {
    if (commence) doc.addPage();
    commence = true;
    return doc.getNumberOfPages();
  };

  if (choix.has('etat')) {
    const debut = ouvrir();
    dessinerDeclaration(doc, d);
    doc.addPage();
    dessinerArticles(doc, d, groupes);
    piedDePage(doc, etat, debut);
  }
  if (choix.has('declaration') && liq) {
    ouvrir();
    construireDeclarationPdf({ ...donneesDeclaration(d, groupes, liq), libelles }, doc);
  }
  if (choix.has('droits') && liq) {
    const debut = ouvrir();
    dessinerAnnexe(doc, d, lignes, groupes, liq, 'droits');
    piedDePage(doc, etat, debut);
  }
  if (choix.has('justifications') && liq) {
    const debut = ouvrir();
    dessinerAnnexe(doc, d, lignes, groupes, liq, 'justifications');
    piedDePage(doc, etat, debut);
  }
  return doc;
}

function dessinerAnnexe(doc: jsPDF, d: DossierCodage, lignes: LigneCodage[], groupes: GroupeCodage[], liq: LiquidationCodage, partie: 'droits' | 'justifications') {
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
    doc.text(partie === 'droits' ? 'DROITS ET TAXES' : 'JUSTIFICATION DES CODES', MARGE, 15);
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
  if (partie === 'justifications') return justifier();
  const c = liq.conversion;
  titre('Régime statistique', 12);
  rangee([['Régime', liq.regime ? `${liq.regime.code} — ${liq.regime.libelle}` : d.regime], ['Importateur', d.destinataire ?? ''], ['Fournisseur', d.expediteur ?? '']], 15);

  // ---------- Notes de calcul ----------
  const g = liq.globaux;
  titre('Notes de calcul', 26);
  rangee([
    [`FOB — ${decimal(c.fob_devise)} ${c.devise}, taux ${decimal3(c.taux)}`, `${chiffre(g.fob_total_fcfa)} XOF`],
    [`Fret — ${decimal(c.fret_devise)} ${c.devise}`, `${chiffre(g.fret_total_fcfa)} XOF`],
    ['Assurance', `${chiffre(g.assurance_total_fcfa)} XOF`],
    ['CAF TOTAL', `${chiffre(g.caf_total_fcfa)} XOF`],
  ]);
  const totaux = taxesOrdonnees(liq.totaux_taxes).map(([code, m]): [string, string] => [code, chiffre(m)]);
  // Au-delà de huit taxes, un montant ne tient plus dans sa case.
  const parRang = totaux.length > 8 ? Math.ceil(totaux.length / 2) : totaux.length;
  for (let i = 0; i < totaux.length; i += parRang) rangee(totaux.slice(i, i + parRang));
  place(15);
  doc.setDrawColor(...ENCRE);
  doc.setLineWidth(0.8);
  doc.rect(MARGE, y, UTILE, 12);
  ecrire(9, true);
  doc.text('TOTAL GÉNÉRAL', MARGE + 3, y + 7.6);
  ecrire(15, true);
  doc.text(`${chiffre(liq.total_a_payer_fcfa)} XOF`, LARGEUR - MARGE - 3, y + 8.2, { align: 'right' });
  y += 15;
  const reste = taxesHorsTotal(liq.lignes);
  if (reste.length) {
    ecrire(7.5, true, [190, 40, 40]);
    for (const t of doc.splitTextToSize(net(`À calculer à la main, non compris dans ce total : ${reste.join(' ')}`), UTILE) as string[]) {
      place(3.6);
      doc.text(t, MARGE, y + 2.6);
      y += 3.6;
    }
    y += 2;
  }

  // ---------- Liquidation par article ----------
  titre('Liquidation par ligne (XOF)', 14);
  const speciales = liq.lignes.some((l) => l.taxes.some((t) => t.speciale));
  const codes = ['DD', 'RST', 'PCS', 'PUA', 'PCC', ...(speciales ? ['Spéciales'] : []), 'TVA'];
  tableau(
    [
      { titre: 'N°', largeur: 10 },
      { titre: 'CAF', largeur: speciales ? 22 : 26, droite: true },
      { titre: 'Taux DD', largeur: speciales ? 13 : 15, droite: true },
      { titre: 'Taux TVA', largeur: speciales ? 14 : 16, droite: true },
      ...codes.map((code) => ({ titre: code, largeur: code === 'DD' || code === 'TVA' ? (speciales ? 19 : 22) : code === 'Spéciales' ? 19 : speciales ? 12 : 13, droite: true })),
      { titre: 'Total ligne', largeur: speciales ? 22 : 23, droite: true },
    ],
    liq.lignes.map((l, i) => {
      const m: Record<string, number> = Object.fromEntries(l.taxes.map((t) => [t.code, t.montant_fcfa]));
      m['Spéciales'] = l.taxes.reduce((s, t) => s + (t.speciale ? t.montant_fcfa : 0), 0);
      return [
        l.numero ?? String(i + 1),
        chiffre(l.caf_fcfa),
        `${decimal(groupes[i].taux_dd)} %`,
        `${tauxTva(l)} %`,
        ...codes.map((code) => chiffre(m[code] ?? 0)),
        chiffre(l.taxes.reduce((s, t) => s + t.montant_fcfa, 0)),
      ];
    }),
  );

  // ---------- Justifications ----------
  function justifier() {
    titre('Classement par article', 40);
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
    // Dans l'ordre des lignes : ce qu'une ligne réunit se lit d'un trait.
    const rangs = new Map(lignes.map((l, i) => [l.id, i + 1]));
    const articles = groupes.flatMap((g) => g.articles.map((l) => ({ l, ligne: g.numero })));
    articles.forEach(({ l, ligne }) => {
      place(42);
      ecrire(9, true);
      doc.text(`LIGNE ${ligne} — ARTICLE ${rangs.get(l.id)}`, MARGE, y + 3);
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
  }
}

const decimal3 = (n: number) => String(n).replace('.', ',');

const NOMS: Record<DocumentImprimable, string> = {
  etat: 'etat-de-codage', declaration: 'declaration-en-detail', droits: 'droits-et-taxes', justifications: 'justification-des-codes',
};
export const nomImpression = (reference: string | null, choix: ReadonlySet<DocumentImprimable>) =>
  `${choix.size === 1 ? NOMS[[...choix][0]] : 'dossier-de-codage'}-${(reference || 'dossier').replace(/[^\w-]+/g, '-')}.pdf`;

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
