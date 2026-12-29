# Barèmes et règles du transit ivoirien — ce qui est trouvé, ce qui manque

Relevé du 9 août 2026. Le fondateur a demandé de chercher les barèmes publics
plutôt que de les attendre. Voici le résultat, honnêtement séparé entre ce qui
est établi et ce qui ne l'est pas.

## Une limite à connaître

Une partie de la recherche s'est faite à l'aveugle. L'environnement où je
travaille filtre les sorties réseau : `cevalogistics.com`, `federmar.com`,
`douanes.ci`, `portabidjan.ci`, `oic.ci`, `eregulations.org` et les PDF
gouvernementaux sont **inaccessibles depuis ici**. Je n'ai pu passer que par la
recherche, jamais ouvrir les documents eux-mêmes. Les PDF suivants ont été
repérés et méritent d'être ouverts par le fondateur :

- `corridor.eregulations.org/media/Honoraires CAD.pdf` — honoraires du
  commissionnaire en douane agréé. C'est probablement le document qui manque le
  plus.
- Le guide de dédouanement de la CCI France–Côte d'Ivoire.
- `pwic.gouv.ci` — guides interactifs BSC et RFCV du guichet unique.

## Trois natures de chiffre, à ne jamais mélanger

C'est le principal enseignement de la recherche, et il est maintenant inscrit
dans le schéma (`nature` sur `frais_transit_local` et `regles_procedure`) :

| Nature | Ce que c'est | Peut entrer dans un prix ferme |
|---|---|---|
| **officiel** | Convention, circulaire, texte réglementaire | Oui |
| **contractuel** | Le devis de notre groupeur, de notre assureur | Oui |
| **indicatif** | Tarif public relevé sur un site commercial | **Non** |

Un tarif indicatif situe un ordre de grandeur et vieillit vite. Il s'affiche
avec sa date et sa source, jamais comme un montant dû.

## Établi et chargé en base

### Officiel

| Règle | Valeur | Référence |
|---|---|---|
| Seuil d'obligation du RFCV | 1 000 000 FCFA de valeur FOB | Convention État de Côte d'Ivoire — Webb Fontaine du 28/02/2013 ; circulaire n° 1618/MPMEF/DGD du 21/06/2013 |
| Redevance informatique (RPI) | 0,75 % du FOB attesté, minimum 100 000, si FOB > 1 000 000 ; forfait 70 000 au-delà de 500 000 et jusqu'à 1 000 000 ; exemption jusqu'à 500 000 | Circulaires DGD n° 1622 du 09/07/2013 et n° 1719 du 29/05/2015 |
| Délai de délivrance du RFCV | 5 jours ouvrés après dossier complet | idem |
| Caution d'agrément du commissionnaire | 50 000 000 FCFA (contre 30 M avant) | Réforme des Douanes, en vigueur au 01/01/2026 |
| Crédit d'enlèvement | 100 000 000 FCFA (contre 50 M avant) | idem |

Le RFCV mérite une attention particulière : il porte **la valeur et le code SH
retenus par l'organisme**. Si la facture et le RFCV divergent, c'est le RFCV qui
fixe l'assiette. Un client dont on a classé la marchandise sans anticiper cela
découvre son erreur trop tard.

### Indicatif — à confirmer

| Règle | Valeur relevée | Source |
|---|---|---|
| Franchise de magasinage au terminal | 10 jours depuis le déchargement | Documentation transitaire |
| Franchise de surestaries | 6 jours, négociable au volume | Usage des compagnies |

### Repères de fret, non contractuels

| Origine | Mode | Unité | Montant | Délai | Relevé |
|---|---|---|---|---|---|
| Chine | groupage maritime | m³ | 211 USD | 34–40 j | février 2026 |
| France | groupage maritime | m³ | dès 95 EUR | — | août 2026 |
| France | conteneur 20' | conteneur | dès 1 350 EUR | — | août 2026 |

Ils servent à une seule chose : dire si le devis qu'on nous propose est dans le
marché. Ils sont dans une table qui le dit dans son nom
(`reperes_fret_marche`), lisible par l'administration seulement.

## Cherché et non trouvé

Ces montants ne sont **pas publiés en clair** et devront venir d'un devis ou du
fondateur. Ils restent `confirme = false`, et le moteur refuse de totaliser tant
qu'il en manque un.

- **Barème FEDERMAR.** La Fédération Maritime de Côte d'Ivoire fédère les
  syndicats de transitaires, consignataires, acconiers et armateurs. Une base
  tarifaire de 2002 a été réorganisée et officialisée en novembre 2010, en
  vigueur au 1er décembre 2010. Le contenu n'est pas public.
- **Honoraires du commissionnaire en douane.** Un relevé commercial donne
  150 000 à 300 000 FCFA selon la complexité du dossier — ordre de grandeur, pas
  barème.
- **Acconage et manutention** au terminal, par type et taille de conteneur.
- **Tarif du BSC** auprès de l'Office Ivoirien des Chargeurs.
- **Passage au scanner.**
- **Dégroupage** à Abidjan, à l'unité payante. C'est le poste le plus important
  du modèle groupage et celui dont l'absence bloque le plus de devis.

## À trancher par le fondateur

- **Droit Unique de Sortie** sur le cacao, le café, la noix de cajou : existe-t-il
  toujours, à quel taux, sur quelles positions ? Le corpus TEC ne le porte pas,
  et sans lui l'export d'un conteneur de fèves affiche 20 000 FCFA de droits,
  ce qui serait faux.
- **Délais réels par origine**, pour que le devis annonce un temps en même temps
  qu'un prix. Un client qui compare deux offres sans voir les délais compare mal.


## Génération d'images — état au 9 août 2026

Le fondateur veut de vraies images générées, pas des illustrations vectorielles.
La chaîne est construite et déployée (`app_e08c374bc4_generer_visuel`), réservée
à l'administrateur parce que chaque appel consomme du crédit.

Ce que le diagnostic a établi, modèle par modèle et clé par clé :

| Modèle | Clé gratuite | Clé principale |
|---|---|---|
| `nano-banana-pro-preview` | 429 quota dépassé | 429 crédits épuisés |
| `gemini-3-pro-image-preview` | 429 quota dépassé | 429 crédits épuisés |
| `gemini-2.5-flash-image` | 429 quota dépassé | 429 crédits épuisés |
| `imagen-4.0-generate-001` | 404 — pas exposé sur `generateContent` | idem |

Lecture : **les modèles d'image sont bien accessibles aux deux clés** — ils ne
renvoient pas « modèle inconnu ». Ils refusent pour une seule raison : le
crédit. La génération d'images n'est pas au palier gratuit, et le compte
principal est à zéro.

Il n'y a donc rien à corriger dans le code. Dès qu'un crédit est déposé sur le
compte Google, la fonction produit les visuels et les dépose dans le stockage.

## Textes de la Direction générale des Douanes relevés le 29/12/2026

Source : base documentaire de `www.douanes.ci`. **Relevé, pas encore appliqué dans
le moteur**, sauf la RPI et la TVA de chaque code.

| Sujet | Règle | Référence |
|---|---|---|
| Taxes par code SH | `TEC_taxes_nationales_2026-03-27.tsv` : TVA à 0, 9 ou 18 %, accises et taxes spéciales | TEC enrichi, version SYDAM World du 27/03/2026 |
| RPI, exemptions | Animaux vivants, poissons, fruits et légumes frais, or, échantillons commerciaux, produits pétroliers (sauf huiles minérales et graisses)… ; mise à la consommation à la suite d'un régime suspensif | Circulaires n° 1623 du 12/07/2013 et n° 1719 du 29/05/2015 |
| TVA à 9 % sur demande | Jute et sisal, aliments du bétail et de basse-cour, intrants d'aliments et d'engrais : code additionnel 9VA | Circulaire n° 2389 du 29/01/2026 |
| AIRSI (SYDAM : ASI) | 5 % de la valeur en douane ; importateurs à l'impôt synthétique ou à la taxe forfaitaire ; hors biens d'équipement | Circulaire n° 1995 du 01/02/2019 |
| Origine Union européenne | DD à 0 pour les codes des quatre phases ; les autres taxes restent dues ; numéro ATD/APE et déclaration séparée | Circulaires n° 2424 du 23/09/2026, n° 2054 et n° 2067 |
| PUA | Ne vise que les marchandises des États hors Union africaine | Circulaire n° 1862 du 29/06/2017 |
| PCS | 0,8 % sur les marchandises des pays tiers à l'UEMOA | Circulaire n° 1960 du 02/10/2018 |
| Fret aérien | Compté en entier : l'abattement de 20 % est supprimé | Note d'information n° 290 du 26/09/2014 |
| Assurance | Obligatoire ; absence de certificat : amende de 20 % de la valeur | Circulaire n° 848 du 13/05/1997 |

## Taxes spéciales (relevé du 30/12/2026)

E = CAF + DD + RST. Toutes entrent dans la base de la TVA. Taux par code :
`TEC_taxes_nationales_2026-03-27.tsv`.

| Taxe | Formule | Source |
|---|---|---|
| TSB boissons | E × 1,25 × 14, 17, 25, 35, 40 ou 45 % | circ. 1665 (29/01/2014), 1926 (16/05/2018) |
| TCB cosmétiques | E × 1,25 × 10 ou 15 % | circ. 2130 (21/01/2021), 2180 (02/02/2022) |
| TSM marbres | E × 10 % | circ. 1996 (04/02/2019) |
| TAB, TSS, TFS tabacs | E × 57 %, 6 %, 7 % | circ. 2343 (31/01/2025), 2389 (29/01/2026) |
| TAI ajustement | CAF × 10 ou 15 % | circ. 2205 (23/05/2022) |
| TMP emballages | poids net × 50 F (plastique) ou 5 F (verre, métal, carton) | circ. 2389 (29/01/2026) |
| PSV viandes | poids net × 20 à 1 000 F | circ. 2108 (29/07/2020), TEC |
| TPQ sucre | poids net × 100 F | circ. 2164 (23/09/2021), TEC |
| PSS jute, sacs | poids net × 100, 350 ou 400 F | TEC |
| TCI conjoncturelle | à la main : 10 % sur le prix de déclenchement, si le CAF est en dessous | circ. 1598 (28/03/2013) |
| TUB, TUF, TUE carburants | à la main, au volume | guide SYDAM World Plus, p. 20 |

Points à confirmer par un déclarant :
- la majoration de 25 % est écrite pour les boissons **alcoolisées** ; elle est appliquée à toute la TSB ;
- la circulaire 2343 donne TSS 7 % et TFS 6 %, le tarif l'inverse (même total) : le tarif est suivi ;
- le tarif porte encore la TMP à 50 F pour le verre, le métal et le carton : la circulaire 2389 est suivie ;
- l'entrée de PSV, TPQ, PSS et TMP dans la base de la TVA vient de l'exemple du guide, pas d'un texte propre à ces taxes ;
- le plancher des cigarettes (25 000 F les 1 000) et les véhicules de 13 CV et plus (10 %) ne sont pas calculés.

RPI non due (circ. 1623 du 12/07/2013) : mise à la consommation en suite d'un régime suspensif et mutations
entre régimes suspensifs (codes finissant par 50, 51, 52, 70), plus les marchandises et importateurs exemptés,
que le déclarant indique. Le transit et le dépôt restent soumis : ils n'ont pas payé de RPI.

Fret : le guide SYDAM World Plus (juin 2025) fait saisir FOB, fret et assurance **par article** ; aucun texte
trouvé n'impose de méthode de répartition.
