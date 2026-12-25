"""Contrôle un classement et prépare l'écriture dans un dossier de codage.

    python3 preparer.py <dossier_id> <lignes.json> <classements.json> <dossier_de_sortie>

lignes.json       [{"n": 1, "designation": "..."}]   les lignes SANS code du dossier
classements.json  [{"articles": [1, 2], "code_hs", "confiance", "justification_courte", "regles",
                    "texte_position", "texte_sous_position", "notes_considerees",
                    "positions_ecartees", "question", "position_manquante"}]

Mêmes champs et même rédaction que le service en ligne : l'écran et les
impressions ne voient pas la différence.
"""
import hashlib, json, re, sys, uuid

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
    groupes.append(c | {'articles': ' '.join(str(n) for n in c['articles']), 'confiance': c['confiance'] if c['code_hs'] else 'basse'})
if oublies := sorted(set(lignes) - vus):
    erreurs.append(f'articles oubliés : {oublies}')
if erreurs:
    sys.exit('\n'.join(erreurs))

def abreger(texte):
    """Remplace ce qui se répète par des jetons ~k~ : le SQL se transmet à la main."""
    if '~' in texte:
        sys.exit('le caractère ~ est réservé')
    jetons = []
    candidats = {f'"{k}":' for c in groupes for k in c} | set(re.findall(r'"(?:[^"\\]|\\.){10,}"', texte))
    candidats |= {'{"regle":"RGI 1","application":', '{"regle":"RGI 6","application":"Au niveau des sous-positions, le texte retenu est « ',
                  '"note":"Section XVII, note ', '"position":', '"motif":', '"portee":', ' »."}],', '"À retenir si ', '"À examiner si '}
    for x in sorted(candidats, key=lambda x: (-len(x), x)):
        if texte.count(x) >= 2:
            texte = texte.replace(x, f'~{len(jetons)}~')
            jetons.append(x)
    return texte, jetons


# L'empreinte des articles prouve que les numéros désignent bien ceux du fichier.
empreinte = hashlib.md5('|'.join(f'{n} {d}' for n, d in sorted(lignes.items())).encode()).hexdigest()
corps, jetons = abreger(json.dumps(groupes, ensure_ascii=False, separators=(',', ':')))
liste = json.dumps(jetons, ensure_ascii=False, separators=(',', ':'))
assert '$j$' not in corps + liste
open(f'{sortie}/ecrire.sql', 'w').write(f"""do $x$
declare t text := $j${corps}$j$; m jsonb := $j${liste}$j$; n int;
begin
  if (select md5(string_agg(numero_ligne||' '||designation, '|' order by numero_ligne)) from app_e08c374bc4_codage_lignes
       where dossier_id = '{dossier}' and hs_code is null) is distinct from '{empreinte}' then
    raise exception 'Les articles du dossier ont changé depuis le classement.';
  end if;
  -- Un jeton peut en contenir d'autres, plus courts donc numérotés après lui.
  for i in 0..jsonb_array_length(m) - 1 loop t := replace(t, '~'||i||'~', m->>i); end loop;
  update app_e08c374bc4_codage_lignes l set
    hs_code = nullif(c->>'code_hs', ''), confiance = c->>'confiance', justification = c->>'justification_courte',
    justification_detaillee = {DETAIL},
    proposition_ia = (c - 'articles') || jsonb_build_object('modele', 'session Claude', 'propose_le', now())
  from jsonb_array_elements(t::jsonb) c
  where l.dossier_id = '{dossier}' and l.numero_ligne = any (string_to_array(c->>'articles', ' ')::int[]) and l.hs_code is null;
  get diagnostics n = row_count;
  if n <> {len(vus)} then raise exception '% lignes au lieu de {len(vus)}', n; end if;
end $x$;
""")
print(f"{len(vus)} articles, {sum(len(c['articles']) for c in classements if not c['code_hs'])} sans code")
