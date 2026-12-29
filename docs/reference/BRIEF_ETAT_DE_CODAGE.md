# BRIEF CLAUDE CODE — Module « État de Codage & Liquidation » (LE-DECLARANT / Maylary)

> À coller tel quel dans Claude Code, à la racine du dépôt `Demsy-Landry/maylary-ci`.
> Complète le document existant `LE-DECLARANT_REFERENCE_CLAUDE_CODE.md` : si les deux divergent, **ce brief fait foi pour les formules de répartition**.

---

## 1. Objectif du module

Construire, dans l'application Maylary existante, un module de production `État de Codage` permettant à un déclarant en douane ivoirien de :

1. Déposer les documents d'un dossier (facture commerciale, packing list, LTA/BL) en image ou PDF.
2. Faire extraire automatiquement l'en-tête du dossier et les lignes de marchandises.
3. Obtenir une proposition de classement tarifaire SH par article, **vérifiée contre la base TEC UEMOA interne** (6 299 codes, taux DD vérifiés à 100 %).
4. Calculer la liquidation complète des droits et taxes.
5. Générer une fiche imprimable conforme à la fiche SYDAM « État de codage », accompagnée d'une annexe de justification par article.
6. Conserver l'historique des dossiers traités, par utilisateur.

Le module est une **aide à la décision**. La validation humaine du déclarant reste obligatoire avant toute saisie SYDAM. L'interface doit le rendre explicite, et ne jamais présenter une proposition IA comme une certitude.

---

## 2. Stack et intégration

- Existant : React 18 + TypeScript + Vite + Tailwind + shadcn/ui + Supabase.
- Déploiement : Vercel (`maylary-ci.vercel.app`), rewrite SPA déjà en place dans `vercel.json`.
- Le module s'intègre comme service interne LE-DECLARANT, pas comme application séparée.
- Règle modèle unique déjà en vigueur : **Claude uniquement pour la classification**, avec vérification obligatoire contre la table `tec_dd_reference` avant tout affichage de taux.

---

## 3. Règles de classement tarifaire (non négociable)

Le classement doit appliquer **strictement et dans l'ordre** les Règles Générales d'Interprétation du Système Harmonisé :

- **RGI 1** — Le texte des positions et des notes de section/chapitre prime sur toute impression générale ou sur le titre d'un chapitre. Ne jamais passer à une règle suivante si la RGI 1 tranche déjà.
- **RGI 2(a)** — Articles incomplets ou non finis présentant les caractéristiques essentielles de l'article complet.
- **RGI 2(b)** — Mélanges et assemblages de matières.
- **RGI 3(a)** — Position la plus spécifique.
- **RGI 3(b)** — Caractère essentiel (matière ou composant qui confère le caractère).
- **RGI 3(c)** — Position numériquement la plus élevée, en dernier recours uniquement.
- **RGI 4** — Classement par analogie la plus proche.
- **RGI 5** — Emballages, étuis et contenants.
- **RGI 6** — Comparaison au niveau des sous-positions, selon la même logique que RGI 1 à 5.

**Sortie exigée par article :** la ou les RGI appliquées, le texte exact de la position/sous-position retenue, les notes de section/chapitre considérées, et pourquoi chaque position concurrente plausible a été écartée.

**Garde-fou obligatoire :** tout code SH proposé par l'IA doit être recherché dans `tec_dd_reference`. S'il n'existe pas en base, la ligne est marquée en erreur et le taux DD n'est jamais affiché depuis l'IA. Le taux DD affiché provient **toujours** de la base, jamais du modèle.

---

## 4. Formules de calcul (validées sur déclaration SYDAM réelle)

### 4.1 Répartition du fret et de l'assurance

Le poids brut et le poids net sont des **données sources** lues sur la packing list, article par article. Ils ne sont jamais calculés par répartition.

```
# Fret : réparti au prorata du POIDS BRUT
Fret_i = Fret_total × (PoidsBrut_i / PoidsBrut_total)

# Assurance : répartie au prorata de la VALEUR FOB
Assurance_i = Assurance_total × (FOB_i / FOB_total)
```

Vérification de référence (dossier Merck Life Science, 13 lignes, totaux : poids brut 2 085 kg, FOB 21 086 EUR, fret 1 749 EUR, assurance 35 445 XOF) :
- L1 : Fret = 1749 × (71 / 2085) = **60** ✓
- L1 : Assurance = 35445 × (720 / 21086) = **1210** ✓

### 4.2 CAF

```
CAF_i = FOB_i + Fret_i + Assurance_i
```

### 4.3 Conversion de devise

```
EUR → XOF : taux fixe BCEAO 655,957
```

Ce taux est un ancrage légal fixe. **Ne jamais l'appeler depuis une API de marché.**
La conversion s'applique au **FOB et au fret**. L'assurance est saisie et conservée en **XOF**, jamais convertie.

### 4.4 Droits et taxes, par article (base = CAF de la ligne)

| Taxe | Formule | Taux |
|---|---|---|
| DD | CAF × taux | Variable, **issu de `tec_dd_reference`** |
| RST | CAF × 1 % | Fixe |
| PCS | CAF × 0,8 % | Fixe |
| PUA | CAF × 0,2 % | Fixe |
| PCC | CAF × 0,5 % | Fixe |
| Taxes spéciales | selon la taxe, voir `BAREMES_TRANSIT_CI.md` | `tec_dd_reference.taxes_speciales` et `taxes_speciales` |
| TVA | (CAF + DD + RST + taxes spéciales) × taux | **18, 9 ou 0 % selon le code** (`tec_dd_reference.taux_tva`, TEC SYDAM World du 27/03/2026) — PCS, PUA et PCC **exclus** de la base TVA |

### 4.5 Taxes au niveau du dossier (une seule fois, pas par ligne)

```
RPI = max(FOB_total × 0,75 % , 100 000 XOF)   si FOB_total > 1 000 000
RPI = 70 000 XOF                              si FOB_total au-delà de 500 000 et jusqu'à 1 000 000
RPI = 0                                       si FOB_total <= 500 000
      (circulaires DGD n° 1622 du 09/07/2013 et n° 1719 du 29/05/2015)
TS  = 20 000 XOF forfaitaire par déclaration
```

### 4.6 Total général

```
Total = Σ(DD_i + RST_i + PCS_i + PUA_i + PCC_i + spéciales_i + TVA_i) + RPI + TS
```

---

## 5. Fonctionnalités à construire

### 5.1 Dépôt et extraction documentaire
- Upload multi-fichiers : JPEG, PNG, PDF.
- PDF converti page par page en image côté client (pdf.js), 15 pages max par fichier.
- Stockage des fichiers source dans Supabase Storage, rattachés au dossier.

### 5.2 Traitement intégral du dossier (une passe)
Extraction de l'en-tête : expéditeur, destinataire, référence (n° facture ou LTA/BL), poids brut total, nombre de colis, fret total, assurance totale, devise.
Extraction des lignes : désignation, quantité, valeur FOB, poids brut, origine — en recoupant facture et packing list lorsque les deux sont présentes.
Classement SH par article selon la section 3.

### 5.3 Tableau d'état de codage éditable
Colonnes : désignation, code SH, libellé SH, taux DD (depuis la base), FOB, poids brut, niveau de confiance, justification courte, justification détaillée.
Les lignes à confiance moyenne ou basse sont visuellement prioritaires pour la revue.
Toutes les valeurs restent éditables par le déclarant.

### 5.4 Liquidation
Application des formules de la section 4, affichage ligne par ligne et totaux dossier.

### 5.5 Fiche imprimable + annexes
Reproduction fidèle de la fiche SYDAM « État de codage » :
- Bloc en-tête : régime statistique, bureau, procédure, répertoire, importateur/exportateur réel (n° RC, raison sociale), fournisseur à l'étranger, D.S. précédente, transport, règlement financier.
- Tableau des lignes : n° article, tarif (SH), origine, poids brut, poids net, FOB, fret, assurance.
- Bloc notes de calcul : FOB, fret, assurance, CAF total, RPI, TS, total général.
- **Annexe par article** : désignation, code SH retenu, libellé, taux DD, confiance, et justification détaillée du classement (RGI appliquées, notes considérées, positions écartées).
- Export PDF.

### 5.6 Historique et comptes
- Authentification Supabase, un espace par utilisateur.
- Sauvegarde de chaque dossier traité : documents source, état de codage validé, liquidation, fiche générée.
- Recherche par référence, date, importateur.
- Consultation d'un dossier passé en lecture seule, duplication possible pour un dossier similaire.

---

## 6. Schéma de données proposé

```
dossiers
  id, user_id, reference, expediteur, destinataire,
  poids_brut_total, nombre_colis, devise,
  fret_total, assurance_total, statut, created_at

dossier_lignes
  id, dossier_id, numero_ligne, designation, quantite,
  valeur_fob, poids_brut, poids_net, origine,
  hs_code, libelle_sh, taux_dd, confiance,
  justification, justification_detaillee,
  hs_code_valide_par_humain (bool), created_at

dossier_documents
  id, dossier_id, nom_fichier, storage_path, type_document, created_at

dossier_liquidations
  id, dossier_id, ligne_id, caf, dd, rst, pcs, pua, pcc, tva, total_ligne

tec_dd_reference   # existante — 6 299 codes, taux DD vérifiés
  hs_code, libelle, taux_dd, unite_statistique
```

---

## 7. Garde-fous à implémenter explicitement

1. Aucun taux DD affiché ne provient du modèle. Source unique : `tec_dd_reference`.
2. Un code SH absent de la base déclenche une alerte visible, pas un affichage silencieux.
3. Mention permanente dans l'interface et sur la fiche imprimée : proposition d'aide à la décision, validation par le déclarant obligatoire avant saisie SYDAM.
4. Un dossier ne peut être marqué « validé » que si chaque ligne a été explicitement confirmée par l'utilisateur (`hs_code_valide_par_humain`).
5. Taux EUR/XOF codé en dur à 655,957, jamais récupéré via API.
6. Le poids brut et le poids net ne sont jamais calculés par répartition.

---

## 8. Référence terrain

Le dossier de test de référence est un dossier Merck Life Science KGaA (Darmstadt, DE) à 13 lignes, dont les valeurs manuscrites validées servent de jeu de test :

| | Poids brut | FOB (EUR) | Fret (EUR) | Assurance (XOF) |
|---|---|---|---|---|
| Totaux | 2 085 | 21 086 | 1 749 | 35 445 |

CAF total attendu : **15 014 217 XOF**
(FOB 13 831 504 + Fret 1 147 268 + Assurance 35 445)

Toute implémentation doit reproduire ces totaux exactement avant d'être considérée comme correcte.
