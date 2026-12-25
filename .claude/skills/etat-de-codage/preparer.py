"""Contrôle un classement et prépare l'écriture dans un dossier de codage.

    python3 preparer.py <dossier_id> <lignes.json> <classements.json> <dossier_de_sortie>

lignes.json       [{"n": 1, "designation": "..."}]   les lignes SANS code du dossier
classements.json  [{"articles": [1, 2], "code_hs", "confiance", "justification_courte", "regles",
                    "texte_position", "texte_sous_position", "notes_considerees",
                    "positions_ecartees", "question", "position_manquante"}]

Mêmes champs et même rédaction que le service en ligne : l'écran et les
impressions ne voient pas la différence.
"""
import json, re, sys, uuid

dossier, f_lignes, f_classements, sortie = sys.argv[1:]
uuid.UUID(dossier)
lignes = {l['n']: l['designation'] for l in json.load(open(f_lignes))}
classements = json.load(open(f_classements))


def puces(champ, a, b, vide):
    return (f"coalesce((select string_agg('- '||(e->>'{a}')||' : '||(e->>'{b}'), E'\\n' order by o) "
            f"from jsonb_array_elements(c->'{champ}') with ordinality z(e, o)), '{vide}')")


# La justification détaillée se compose dans la base : la transmettre en plus de
# la proposition doublerait un texte qui passe tout entier par la conversation.
DETAIL = f"""E'RÈGLES APPLIQUÉES\\n'||{puces('regles', 'regle', 'application', '- À compléter.')}
    ||E'\\n\\nTEXTE DE LA POSITION (cité par l''IA, à confronter au tarif)\\n'||(c->>'texte_position')
    ||E'\\n\\nTEXTE DE LA SOUS-POSITION (cité par l''IA, à confronter au tarif)\\n'||(c->>'texte_sous_position')
    ||E'\\n\\nNOTES CONSIDÉRÉES\\n'||{puces('notes_considerees', 'note', 'portee', '- Aucune note déterminante.')}
    ||E'\\n\\nPOSITIONS ÉCARTÉES\\n'||{puces('positions_ecartees', 'position', 'motif', '- Aucune position concurrente plausible.')}
    ||case when c->>'question' <> '' then E'\\n\\nÀ PRÉCISER\\n'||(c->>'question') else '' end"""

erreurs, vus, groupes = [], set(), []
for c in classements:
    if c['code_hs'] and not re.fullmatch(r'\d{4}(\.\d{2}){3}', c['code_hs']):
        erreurs.append(f"code mal formé : {c['code_hs']}")
    if c['confiance'] not in ('haute', 'moyenne', 'basse'):
        erreurs.append(f"confiance inconnue : {c['confiance']}")
    if not c['code_hs'] and not c['position_manquante']:
        erreurs.append(f"articles {c['articles']} : ni code ni position manquante")
    for n in c['articles']:
        if n in vus:
            erreurs.append(f'article {n} classé deux fois')
        if n not in lignes:
            erreurs.append(f'article {n} : absent des lignes à classer')
            continue
        vus.add(n)
    # La référence, relue dans la base, prouve que le numéro désigne le bon article.
    refs = {str(n): lignes[n].split(' ')[0] for n in c['articles'] if n in lignes}
    groupes.append(c | {'articles': refs, 'confiance': c['confiance'] if c['code_hs'] else 'basse'})
if oublies := sorted(set(lignes) - vus):
    erreurs.append(f'articles oubliés : {oublies}')
if erreurs:
    sys.exit('\n'.join(erreurs))

LOT = 16
for i in range(0, len(groupes), LOT):
    donnees = json.dumps(groupes[i:i + LOT], ensure_ascii=False, separators=(',', ':'))
    assert '$codage$' not in donnees
    open(f'{sortie}/ecrire-{i // LOT + 1}.sql', 'w').write(f"""update app_e08c374bc4_codage_lignes l set
  hs_code = nullif(c->>'code_hs', ''), confiance = c->>'confiance', justification = c->>'justification_courte',
  justification_detaillee = {DETAIL},
  proposition_ia = (c - 'articles') || jsonb_build_object('modele', 'session Claude', 'propose_le', now())
from jsonb_array_elements($codage${donnees}$codage$::jsonb) c, jsonb_each_text(c->'articles') a(n, ref)
where l.dossier_id = '{dossier}' and l.numero_ligne = a.n::int and split_part(l.designation, ' ', 1) = a.ref
  and l.hs_code is null
returning l.numero_ligne, l.hs_code, l.code_en_base;
""")
print(f"{len(vus)} articles, {sum(len(g['articles']) for g in groupes if not g['code_hs'])} sans code, {-(-len(groupes) // LOT)} fichier(s) à exécuter")
