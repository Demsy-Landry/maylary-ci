---
name: etat-de-codage
description: Remplir un dossier « État de codage » de Maylary depuis la session Claude du déclarant, sans passer par l'API payante. À utiliser quand l'utilisateur donne une facture, une packing list ou un connaissement et demande de coder, classer ou compléter SON dossier.
---

# État de codage, à la main de Claude

Usage personnel du déclarant, sur ses propres dossiers. Les clients de l'application passent, eux, par le service en ligne `app_e08c374bc4_etat_codage`.

Les consignes de lecture (`CONSIGNE_EXTRACTION`) et de classement (`CONSIGNE_CLASSEMENT`) sont dans `supabase/functions/app_e08c374bc4_etat_codage/index.ts`. Les lire et les suivre : même méthode, même résultat.

## Déroulé

1. **Trouver le dossier.** Il se crée dans l'application. Le chercher par référence dans `app_e08c374bc4_codage_dossiers` ; s'il y en a plusieurs, demander lequel. Ne jamais toucher au dossier d'un autre compte, ni à un dossier `valide`.
2. **Lire les pièces** fournies dans la conversation, page par page, en images. Recouper le total des lignes avec le pied de facture.
   - Dossier sans lignes : préparer l'inscription avec la fonction SQL `app_e08c374bc4_codage_inscrire`. Elle EFFACE les lignes existantes : ne jamais l'appeler sur un dossier qui en a.
   - Dossier déjà rempli (packing list arrivée après) : mettre à jour les seuls poids, ligne par ligne.
   - RFCV fourni : inscrire son résumé dans `rfcv_lignes` et la ligne de chaque article dans `ligne_rfcv`. Rattachement incertain : laisser vide et le dire.
3. **Lister les articles sans code.** Regarder d'abord si un article identique ou semblable porte déjà un code confirmé dans un autre dossier du même compte : le reprendre, en le signalant à vérifier. Pour le reste, lire pour les positions en jeu les lignes de `app_e08c374bc4_tec_dd_reference`, les notes de `app_e08c374bc4_sh_notes_legales` et, pour les sections IX à XXI, `app_e08c374bc4_sh_pdf_texte`.
4. **Classer par groupes** d'articles de même nature, puis lancer `preparer.py`, qui contrôle le tout et écrit `ecrire.sql`. Tout passe ou rien : relire ensuite les lignes dans la base.
5. **Vérifier avant d'écrire** : chaque code doit exister dans la base. Montrer au déclarant les codes, les doutes et les articles sans code.
6. **Demander l'accord**, écrire, puis relire la base et dire ce qui a été écrit. C'est la base de production.
7. Dire ce qui manque pour calculer les droits : poids brut (par article ou par ligne), fret, assurance, taux de change.

## Règles

- Un poids, un fret ou une assurance absents des pièces restent vides. Ne jamais les répartir ni les estimer. Seul le poids brut peut être réparti selon le FOB, et seulement par le déclarant, avec le bouton de l'application.
- **La ligne du RFCV commande.** Deux lignes du RFCV ne se réunissent jamais, même sous un seul code. Dans une ligne, même code et même origine se regroupent ; sinon la ligne s'éclate (1.1, 1.2…) et chaque sous-ligne se calcule avec ses propres valeurs. La base le fait seule (`codage_grouper`) : ne rien regrouper à la main dans les articles.
- **La valeur du RFCV est définitive** (la DARRV peut redresser la facture). Sans RFCV, la valeur de la facture n'est que provisoire.
- Mise à FOB seulement si la facture est en EXW et qu'il n'y a pas de RFCV : inscrire les frais de départ dans `frais_fob`, ne jamais les inventer.
- Fret et assurance : inscrire ce que chaque pièce écrit (`fret_facture`, `fret_transport`, `assurance_facture`, `assurance_locale`…). La base choisit le montant retenu ; ne pas écrire `fret_total` ni `assurance_total`.
- Les lignes du RFCV sont celles de son résumé au SYDAM : réunir ses articles par code SH attesté, dans l'ordre d'apparition des codes. L'origine n'y change rien, elle éclate ensuite. `fob_rfcv` porte la valeur attestée de chaque article (jamais la « valeur taxable »).
- Fret et assurance attestés au RFCV sont définitifs ; le plus élevé ne se cherche qu'avant lui.
- Le code attesté au RFCV est le point de départ ; s'en écarter demande une raison tirée des textes.
- Un code absent de la base ne s'écrit pas : laisser vide et nommer la position à consulter.
- Le taux vient de la base, jamais de Claude.
- Ne jamais cocher la confirmation (`hs_code_valide_par_humain`) : elle appartient au déclarant, dans l'application.
- Aucune donnée client (factures, noms, listes d'articles) dans le dépôt : fichiers de travail dans le dossier temporaire seulement.
