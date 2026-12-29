-- Épreuves de l'état de codage. À passer sur une base LOCALE, jamais en production :
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/etat_de_codage.sql
-- Tout est annulé à la fin.
--
-- LE JEU DE LIGNES N'EST PAS LA DÉCLARATION MERCK. Le brief donne ses totaux et
-- sa première ligne (71 kg, 720 EUR) ; les douze autres sont fabriquées pour
-- tomber sur ces totaux. Remplacer par les vraies dès qu'elles sont fournies :
-- seule la vraie liste prouve la convention d'arrondi, ligne à ligne.
begin;
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');

create function pg_temp.verifie(ok boolean, quoi text) returns void language plpgsql as
$$ begin if ok is not true then raise exception 'ECHEC : %', quoi; end if; raise notice 'ok — %', quoi; end $$;
create function pg_temp.refuse(requete text, quoi text) returns void language plpgsql as $$
begin
  begin execute requete; exception when others then raise notice 'ok — % (%)', quoi, sqlerrm; return; end;
  raise exception 'ECHEC : % aurait dû être refusé', quoi;
end $$;

set local role authenticated;
set local request.jwt.sub = '00000000-0000-0000-0000-00000000000a';

insert into app_e08c374bc4_codage_dossiers (reference, fret_total, assurance_total, poids_brut_total, taux_change)
values ('MERCK-13', 1749, 35445, 2085, 700);
create temp table d as select id from app_e08c374bc4_codage_dossiers;
select pg_temp.verifie((select taux_change = 655.957 from app_e08c374bc4_codage_dossiers), 'l''euro vaut 655,957 même si 700 est envoyé');

insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation, valeur_fob, poids_brut, hs_code, ligne_rfcv)
-- Treize lignes au RFCV, presque toutes sous un seul code : elles restent treize.
select d.id, n, 'Article ' || n, f, p, '3822190000', n
from d, unnest(array[720,813,1933,2393,2308,1414,1606,1813,2618,1850,1470,1757,391],
               array[71,160,170,180,150,165,175,168,172,169,171,166,168]) with ordinality t(f, p, n);
select pg_temp.verifie((select sum(valeur_fob) = 21086 and sum(poids_brut) = 2085 from app_e08c374bc4_codage_lignes), 'jeu conforme aux totaux : 21 086 EUR, 2 085 kg');
select pg_temp.verifie((select bool_and(code_en_base and hs_code = '3822.19.00.00' and taux_dd = 0) from app_e08c374bc4_codage_lignes), 'code normalisé, taux lu dans le TEC');

-- Garde-fou 1
select pg_temp.refuse('update app_e08c374bc4_codage_lignes set taux_dd = 5', 'écrire un taux DD');
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set statut = ''valide''', 'écrire le statut');
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set liquidation = ''{}''', 'écrire la liquidation');

-- Garde-fou 2
update app_e08c374bc4_codage_lignes set hs_code = '9999.99.99.99' where numero_ligne = 2;
select pg_temp.verifie((select not code_en_base and taux_dd is null and libelle_sh is null from app_e08c374bc4_codage_lignes where numero_ligne = 2), 'code absent du TEC : taux vide');
select pg_temp.refuse('update app_e08c374bc4_codage_lignes set hs_code_valide_par_humain = true where numero_ligne = 2', 'confirmer un code absent du TEC');
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from d', 'liquider avec un code absent du TEC');
update app_e08c374bc4_codage_lignes set hs_code = '8421.19.00.00' where numero_ligne = 2;

-- Garde-fou 6
update app_e08c374bc4_codage_lignes set poids_brut = null where numero_ligne = 3;
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from d', 'liquider sans poids brut');
update app_e08c374bc4_codage_lignes set poids_brut = 170 where numero_ligne = 3;

-- Régime que l'outil ne sait pas liquider
reset role;
insert into app_e08c374bc4_regimes_douaniers select (jsonb_populate_record(r, '{"code":"T999","liquidation_supportee":false,"droits_exigibles":false}')).*
  from app_e08c374bc4_regimes_douaniers r where code = '4000';
set local role authenticated;
update app_e08c374bc4_codage_dossiers set regime = 'T999';
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from d', 'liquider un régime non liquidable');
update app_e08c374bc4_codage_dossiers set regime = '4000';

-- La liquidation
create temp table r as select app_e08c374bc4_codage_liquider(id) j from d;
select pg_temp.verifie((select (j#>>'{globaux,fob_total_fcfa}')::numeric = 13831504 from r), 'FOB 13 831 504');
select pg_temp.verifie((select (j#>>'{globaux,fret_total_fcfa}')::numeric = 1147268 from r), 'fret 1 147 268');
select pg_temp.verifie((select (j#>>'{globaux,caf_total_fcfa}')::numeric = 15014217 from r), 'CAF 15 014 217');
select pg_temp.verifie((select round((j#>>'{lignes,0,fret_fcfa}')::numeric / 655.957) = 60 from r), 'L1 : fret 60 EUR');
select pg_temp.verifie((select (j#>>'{lignes,0,assurance_fcfa}')::numeric = 1210 from r), 'L1 : assurance 1 210 XOF');
select pg_temp.verifie((select (j#>>'{totaux_taxes,RPI}')::numeric = round(13831504 * 0.0075) and (j#>>'{totaux_taxes,TS}')::numeric = 20000 from r), 'RPI et TS une seule fois');
select pg_temp.verifie((select bool_and(abs(dd - caf * l.taux_dd / 100) <= 1 and abs(rst - caf * .01) <= 1 and abs(pcs - caf * .008) <= 1 and abs(pua - caf * .002) <= 1
         and abs(pcc - caf * .005) <= 1 and abs(tva - (caf + dd + rst) * case l.hs_code when '3822.19.00.00' then 0 else .18 end) <= 1 and total_ligne = dd + rst + pcs + pua + pcc + tva)
  from app_e08c374bc4_codage_liquidations q join app_e08c374bc4_codage_lignes l on l.id = q.ligne_id), 'taxes de chaque ligne : formules du § 4.4');
select pg_temp.verifie((select total_general = (select sum(total_ligne) from app_e08c374bc4_codage_liquidations) + round(13831504 * 0.0075) + 20000 from app_e08c374bc4_codage_dossiers), 'total général : § 4.6');

-- Une ligne modifiée périme la liquidation
update app_e08c374bc4_codage_lignes set valeur_fob = 721 where numero_ligne = 1;
select pg_temp.verifie((select liquidation is null and total_general is null from app_e08c374bc4_codage_dossiers) and not exists (select 1 from app_e08c374bc4_codage_liquidations), 'modifier une ligne efface la liquidation');
update app_e08c374bc4_codage_lignes set valeur_fob = 720 where numero_ligne = 1;
select app_e08c374bc4_codage_liquider(id) is not null from d;

-- Garde-fou 4
update app_e08c374bc4_codage_lignes set hs_code_valide_par_humain = true where numero_ligne < 13;
select pg_temp.refuse('select app_e08c374bc4_codage_valider(id) from d', 'valider avec une ligne non confirmée');
update app_e08c374bc4_codage_lignes set hs_code_valide_par_humain = true;
update app_e08c374bc4_codage_lignes set hs_code = '3822.90.00.00', hs_code_valide_par_humain = true where numero_ligne = 1;
select pg_temp.verifie((select not hs_code_valide_par_humain from app_e08c374bc4_codage_lignes where numero_ligne = 1), 'changer le code fait tomber la confirmation');
update app_e08c374bc4_codage_lignes set hs_code_valide_par_humain = true where numero_ligne = 1;
select pg_temp.refuse('select app_e08c374bc4_codage_valider(id) from d', 'valider un dossier non liquidé');
update app_e08c374bc4_codage_dossiers set poids_brut_total = 2000;
select app_e08c374bc4_codage_liquider(id) is not null from d;
select pg_temp.refuse('select app_e08c374bc4_codage_valider(id) from d', 'valider avec des poids discordants');
update app_e08c374bc4_codage_dossiers set poids_brut_total = 2085;
select app_e08c374bc4_codage_liquider(id) is not null from d;
select app_e08c374bc4_codage_valider(id) from d;
select pg_temp.verifie((select statut = 'valide' from app_e08c374bc4_codage_dossiers), 'dossier validé');

-- Lecture seule ensuite
select pg_temp.refuse('update app_e08c374bc4_codage_lignes set valeur_fob = 1', 'modifier une ligne d''un dossier validé');
select pg_temp.refuse('delete from app_e08c374bc4_codage_lignes', 'supprimer une ligne d''un dossier validé');
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set reference = ''x''', 'modifier un dossier validé');
select pg_temp.refuse('insert into app_e08c374bc4_codage_documents(dossier_id,nom_fichier,storage_path,type_document) select id, ''f'', ''00000000-0000-0000-0000-00000000000a/'' || id || ''/f'', ''facture'' from d', 'ajouter une pièce à un dossier validé');
insert into app_e08c374bc4_codage_documents(dossier_id,nom_fichier,storage_path,type_document) select id, 'f', '00000000-0000-0000-0000-00000000000a/' || id || '/f', 'fiche' from d;

-- Duplication
create temp table c as select app_e08c374bc4_codage_dupliquer(id) id from d;
select pg_temp.verifie((select count(*) = 13 and not bool_or(hs_code_valide_par_humain) from app_e08c374bc4_codage_lignes where dossier_id = (select id from c)), 'la copie a 13 lignes, aucune confirmée');
select pg_temp.refuse('insert into app_e08c374bc4_codage_documents(dossier_id,nom_fichier,storage_path,type_document) select id, ''f'', ''autre/'' || id || ''/f'', ''facture'' from c', 'désigner le fichier d''un autre');
select pg_temp.refuse('select app_e08c374bc4_codage_reserver(''00000000-0000-0000-0000-00000000000a'', null, ''classer'')', 'réserver un appel depuis le navigateur');
select pg_temp.verifie(jsonb_array_length(app_e08c374bc4_exporter_mes_donnees()->'etats_de_codage') = 2, 'export des données personnelles');

-- Un autre compte ne voit et ne touche rien
set local request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
reset role; grant select on c, d to service_role; set local role authenticated;
select pg_temp.verifie(not exists (select 1 from app_e08c374bc4_codage_dossiers) and not exists (select 1 from app_e08c374bc4_codage_lignes) and not exists (select 1 from app_e08c374bc4_codage_liquidations), 'cloison entre comptes');
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from c', 'liquider le dossier d''un autre');
select pg_temp.refuse('select app_e08c374bc4_codage_dupliquer(id) from c', 'copier le dossier d''un autre');
select pg_temp.refuse('insert into app_e08c374bc4_codage_lignes(dossier_id,numero_ligne) select id, 99 from c', 'écrire dans le dossier d''un autre');

-- Fonction serveur : inscription et plafond
set local role service_role;
select pg_temp.verifie(app_e08c374bc4_codage_inscrire((select id from c), '{"reference":"F-1","devise":"USD","fret_total":null}', '[{"designation":"A","valeur_fob":10,"poids_brut":2}]', '["x"]') = 1, 'extraction : lignes remplacées');
select pg_temp.verifie((select reference = 'F-1' and taux_change is null and fret_total = 1749 from app_e08c374bc4_codage_dossiers where id = (select id from c)), 'extraction : garde ce que les documents taisent');
reset role;
update app_e08c374bc4_parametres_classification set codage_extractions_par_jour = 1;
select pg_temp.verifie(app_e08c374bc4_codage_reserver('00000000-0000-0000-0000-00000000000a', null, 'extraire') is not null
  and app_e08c374bc4_codage_reserver('00000000-0000-0000-0000-00000000000a', null, 'extraire') is null, 'plafond du jour');

-- Un dossier validé reste supprimable par son propriétaire, en entier.
set local role authenticated;
set local request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
delete from app_e08c374bc4_codage_dossiers where id = (select id from d);
select pg_temp.verifie(not exists (select 1 from app_e08c374bc4_codage_lignes where dossier_id = (select id from d)), 'suppression en cascade');

-- ---------------------------------------------------------------------------
-- Lignes du RFCV : regrouper, éclater
-- ---------------------------------------------------------------------------
create temp table g as select id from app_e08c374bc4_codage_dossiers where false;
grant all on g to service_role;
insert into app_e08c374bc4_codage_dossiers (reference, fret_total, assurance_total) values ('GROUPES', 100, 1000);
insert into g select id from app_e08c374bc4_codage_dossiers where reference = 'GROUPES';
create function pg_temp.lignes() returns text language sql as $$
  select string_agg(numero || '=' || hs_code || '/' || coalesce(origine, '') || '/' || coalesce(valeur_fob::text, '?') || '/' || coalesce(poids_brut::text, '?'), ' ' order by rang)
  from public.app_e08c374bc4_codage_grouper((select id from pg_temp.g)) $$;
select pg_temp.refuse('select * from app_e08c374bc4_codage_grouper((select id from g))', 'appeler le regroupement depuis le navigateur');

-- Sans RFCV : même code et même origine font une ligne.
insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation, valeur_fob, poids_brut, hs_code, origine)
select g.id, n, 'A' || n, f, p, c, o from g, (values (1, 10, 1, '3822.19.00.00', 'CN'), (2, 20, 2, '8421.19.00.00', 'CN'), (3, 30, 3, '3822.19.00.00', ' cn ')) v(n, f, p, c, o);
reset role;
select pg_temp.verifie(pg_temp.lignes() = '1=3822.19.00.00/CN/40/4 2=8421.19.00.00/CN/20/2', 'sans RFCV : regroupées par code et origine');
-- Exemple 1 : trois lignes au RFCV, un seul code, toujours trois lignes.
update app_e08c374bc4_codage_lignes set ligne_rfcv = numero_ligne, hs_code = '3822.19.00.00' where dossier_id = (select id from g);
select pg_temp.verifie(pg_temp.lignes() = '1=3822.19.00.00/CN/10/1 2=3822.19.00.00/CN/20/2 3=3822.19.00.00/CN/30/3', 'trois lignes du RFCV ne fusionnent jamais');
-- Exemple 2 : une seule ligne au RFCV, un article change de code.
update app_e08c374bc4_codage_lignes set ligne_rfcv = 1 where dossier_id = (select id from g);
select pg_temp.verifie(pg_temp.lignes() = '1=3822.19.00.00/CN/60/6', 'même ligne, même code, même origine : la ligne principale');
update app_e08c374bc4_codage_lignes set hs_code = '8421.19.00.00' where dossier_id = (select id from g) and numero_ligne = 2;
select pg_temp.verifie(pg_temp.lignes() = '1.1=3822.19.00.00/CN/40/4 1.2=8421.19.00.00/CN/20/2', 'un code différent éclate la ligne');
-- Exemple 3 : l'origine éclate aussi.
update app_e08c374bc4_codage_lignes set origine = 'DE' where dossier_id = (select id from g) and numero_ligne = 3;
select pg_temp.verifie(pg_temp.lignes() = '1.1=3822.19.00.00/CN/10/1 1.2=8421.19.00.00/CN/20/2 1.3=3822.19.00.00/DE/30/3', 'une origine différente éclate la ligne');

-- Chaque sous-ligne se calcule avec ses propres valeurs, RPI et TS une fois.
set local role authenticated;
create temp table r2 as select app_e08c374bc4_codage_liquider(id) j from g;
select pg_temp.verifie((select string_agg(l->>'numero', ' ') = '1.1 1.2 1.3' from r2, jsonb_array_elements(j->'lignes') l), 'la liquidation porte les numéros éclatés');
select pg_temp.verifie((select bool_and((l->>'fob_fcfa')::numeric = trunc((array[10, 20, 30])[n] * 655.957)
         and abs((l->>'fret_fcfa')::numeric - 65595 * (array[1, 2, 3])[n] / 6.0) <= 1
         and abs((l->>'assurance_fcfa')::numeric - 1000 * (array[10, 20, 30])[n] / 60.0) <= 1)
  from r2, jsonb_array_elements(j->'lignes') with ordinality z(l, n)), 'FOB, fret au poids et assurance au FOB, par sous-ligne');
select pg_temp.verifie((select (j#>>'{totaux_taxes,TS}')::numeric = 20000 and (j#>>'{totaux_taxes,RPI}')::numeric = 0 from r2), 'TS une seule fois malgré l''éclatement, pas de RPI jusqu''à 500 000 de FOB');
update app_e08c374bc4_codage_lignes set origine = 'CN' where dossier_id = (select id from g) and numero_ligne = 3;
select pg_temp.verifie((select liquidation is null from app_e08c374bc4_codage_dossiers where id = (select id from g)), 'changer une origine efface la liquidation');

-- Les poids : lus, saisis, jamais répartis.
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set rfcv_lignes = ''[{"numero":1},{"numero":1}]'' where id = (select id from g)', 'deux lignes du RFCV sous un même numéro');
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set rfcv_lignes = ''[{"numero":1,"valeur_fob":-3}]'' where id = (select id from g)', 'une valeur négative au RFCV');
update app_e08c374bc4_codage_lignes set poids_brut = null where dossier_id = (select id from g);
reset role;
update app_e08c374bc4_codage_dossiers set rfcv_lignes = '[{"numero":1,"poids_brut":12.5}]' where id = (select id from g);
select pg_temp.verifie(pg_temp.lignes() = '1.1=3822.19.00.00/CN/40/? 1.2=8421.19.00.00/CN/20/?', 'le poids du RFCV ne se répartit pas entre sous-lignes');
set local role authenticated;
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from g', 'liquider des sous-lignes sans poids');
update app_e08c374bc4_codage_dossiers set poids_lignes = '{"1|3822.19.00.00|CN|1,3":{"brut":8},"1|8421.19.00.00|CN|2":{"brut":4.5}}' where id = (select id from g);
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set poids_lignes = ''{"x":{"brut":-1}}'' where id = (select id from g)', 'saisir un poids négatif');
select pg_temp.refuse('update app_e08c374bc4_codage_dossiers set poids_lignes = ''{"x":{"reparti":3}}'' where id = (select id from g)', 'une marque de répartition illisible');
update app_e08c374bc4_codage_dossiers set poids_lignes = jsonb_set(poids_lignes, '{x}', '{"brut":1,"reparti":true}') where id = (select id from g);
reset role;
select pg_temp.verifie(pg_temp.lignes() = '1.1=3822.19.00.00/CN/40/8 1.2=8421.19.00.00/CN/20/4.5', 'le poids saisi vaut pour sa sous-ligne');
update app_e08c374bc4_codage_lignes set hs_code = '3822.19.00.00' where dossier_id = (select id from g);
select pg_temp.verifie(pg_temp.lignes() = '1=3822.19.00.00/CN/60/12.5', 'ligne réunie : le poids saisi avant ne vaut plus, celui du RFCV revient');
set local role authenticated;
select app_e08c374bc4_codage_liquider(id) is not null from g;
update app_e08c374bc4_codage_lignes set ligne_rfcv = null where dossier_id = (select id from g) and numero_ligne = 2;
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from g', 'liquider un article sans ligne du RFCV');

-- ---------------------------------------------------------------------------
-- La valeur définitive, la mise à FOB, le plus élevé
-- ---------------------------------------------------------------------------
delete from app_e08c374bc4_codage_lignes where dossier_id = (select id from g);
update app_e08c374bc4_codage_dossiers set poids_lignes = '{}', rfcv_lignes = '[{"numero":1,"valeur_fob":12000,"devise":"EUR"},{"numero":2,"valeur_fob":500,"devise":"EUR"}]' where id = (select id from g);
insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation, valeur_fob, poids_brut, hs_code, ligne_rfcv)
select g.id, n, 'V' || n, f, 1, c, r from g, (values (1, 6000, '3822.19.00.00', 1), (2, 4000, '8421.19.00.00', 1), (3, null, '3822.19.00.00', 2)) v(n, f, c, r);
reset role;
create function pg_temp.fobs() returns text language sql as $$
  select string_agg(numero || '=' || coalesce(trim_scale(valeur_fob)::text, '?') || '/' || source_fob, ' ' order by rang)
  from public.app_e08c374bc4_codage_grouper((select id from pg_temp.g)) $$;
select pg_temp.verifie(pg_temp.fobs() = '1.1=7200/rfcv 1.2=4800/rfcv 2=500/rfcv', 'le RFCV redresse 10 000 en 12 000 : 7 200 et 4 800 ; sans valeur de facture, la sienne suffit');
update app_e08c374bc4_codage_dossiers set entete = '{"nature_contrat":"EXW"}', frais_fob = 500 where id = (select id from g);
select pg_temp.verifie(pg_temp.fobs() = '1.1=7200/rfcv 1.2=4800/rfcv 2=500/rfcv', 'EXW avec RFCV : la DARRV a fait la mise à FOB, rien ne s''ajoute');
set local role authenticated;
create temp table r3 as select app_e08c374bc4_codage_liquider(id) j from g;
select pg_temp.verifie((select (j#>>'{globaux,fob_total_fcfa}')::numeric = trunc(7200 * 655.957) + trunc(4800 * 655.957) + trunc(500 * 655.957) and (j#>>'{conversion,fob_devise}')::numeric = 12500 from r3), 'les droits se calculent sur la valeur du RFCV');
update app_e08c374bc4_codage_dossiers set rfcv_lignes = '[{"numero":1,"valeur_fob":100,"devise":"EUR"},{"numero":2,"valeur_fob":500,"devise":"USD"}]' where id = (select id from g);
select pg_temp.verifie((select liquidation is null from app_e08c374bc4_codage_dossiers where id = (select id from g)), 'changer une valeur du RFCV efface la liquidation');
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from g', 'une valeur du RFCV dans une autre devise');
update app_e08c374bc4_codage_lignes set valeur_fob = (array[1, 1, 1])[numero_ligne], ligne_rfcv = 1, origine = numero_ligne::text where dossier_id = (select id from g);
reset role;
select pg_temp.verifie(pg_temp.fobs() = '1.1=33.33/rfcv 1.2=33.34/rfcv 1.3=33.33/rfcv', 'les sous-lignes retombent au centime sur le RFCV');

-- La valeur attestée de chaque article l'emporte sur les proportions de facture.
update app_e08c374bc4_codage_lignes set fob_rfcv = (array[50, 30, 20])[numero_ligne] where dossier_id = (select id from g);
select pg_temp.verifie(pg_temp.fobs() = '1.1=50/rfcv 1.2=30/rfcv 1.3=20/rfcv', 'éclatée, chaque sous-ligne garde la valeur attestée de ses articles');
update app_e08c374bc4_codage_lignes set fob_rfcv = null where dossier_id = (select id from g);

-- Faisabilité : facture en EXW, sans RFCV.
update app_e08c374bc4_codage_dossiers set rfcv_lignes = '[]' where id = (select id from g);
update app_e08c374bc4_codage_lignes set valeur_fob = (array[2000, 3000, 5000])[numero_ligne], ligne_rfcv = null where dossier_id = (select id from g);
select pg_temp.verifie(pg_temp.fobs() = '1=2100/mise_a_fob 2=3150/mise_a_fob 3=5250/mise_a_fob', 'EXW 10 000 + 500 de frais = FOB 10 500');
update app_e08c374bc4_codage_dossiers set entete = '{"nature_contrat":"CIF"}' where id = (select id from g);
select pg_temp.verifie(pg_temp.fobs() = '1=2000/facture 2=3000/facture 3=5000/facture', 'hors EXW, aucune mise à FOB');
set local role authenticated;
update app_e08c374bc4_codage_dossiers set entete = '{"nature_contrat":"EXW"}', frais_fob = null where id = (select id from g);
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from g', 'liquider un EXW sans ses frais de mise à FOB');

create function pg_temp.retenus() returns text language sql as $$
  select coalesce(trim_scale(fret_total)::text, '?') || '/' || coalesce(assurance_total::text, '?') from public.app_e08c374bc4_codage_dossiers where id = (select id from pg_temp.g) $$;
update app_e08c374bc4_codage_dossiers set entete = '{"transport_mode":"4"}', fret_facture = 1500, fret_transport = 1800, assurance_facture = 100, assurance_locale = 50000 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '1800/65595', 'avion : LTA 1 800 contre facture 1 500 ; assurance de 100 EUR contre 50 000 XOF');
update app_e08c374bc4_codage_dossiers set fret_facture = 2000, assurance_locale = 70000 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '2000/70000', 'dans l''autre sens aussi');
update app_e08c374bc4_codage_dossiers set fret_total = 1 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '2000/70000', 'le montant retenu ne se force pas');
update app_e08c374bc4_codage_dossiers set fret_rfcv = 1900, assurance_rfcv = 10 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '1900/6559', 'fret et assurance attestés au RFCV : définitifs, même moins élevés');
update app_e08c374bc4_codage_dossiers set fret_rfcv = null, assurance_rfcv = null where id = (select id from g);
update app_e08c374bc4_codage_dossiers set entete = '{"transport_mode":"1"}', fret_facture = 1500 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '1500/70000', 'bateau : le fret payé au fournisseur, sans comparaison');
update app_e08c374bc4_codage_dossiers set devise = 'USD' where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '1500/?', 'sans taux de change, l''assurance de la facture ne se compare pas');
update app_e08c374bc4_codage_dossiers set taux_change = 600 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '1500/70000', 'le taux connu, la comparaison se fait');
update app_e08c374bc4_codage_dossiers set fret_facture = null, fret_transport = null, assurance_facture = null, assurance_locale = null where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '?/?', 'sources effacées : le total se redemande');
update app_e08c374bc4_codage_dossiers set fret_total = 12, assurance_total = 34 where id = (select id from g);
select pg_temp.verifie(pg_temp.retenus() = '12/34', 'sans source, le total se saisit');

-- ---------------------------------------------------------------------------
-- La mémoire des articles
-- ---------------------------------------------------------------------------
reset role;
select pg_temp.verifie((select reference is null and voisine = 'sachet plastique imprimé' from app_e08c374bc4_codage_cles('Sachet plastique 10x20 cm, imprimé')), 'les dimensions s''effacent');
select pg_temp.verifie((select reference = 'SAC-1020' and voisine = 'sachet plastique' from app_e08c374bc4_codage_cles('SAC-1020 Sachet plastique 10 mm x 20 mm x 3 m')), 'la référence se lit en tête');
select pg_temp.verifie((select reference is null from app_e08c374bc4_codage_cles('100x200 Sachet plastique')), 'une cote n''est pas une référence');
select pg_temp.verifie((select voisine like '%750 w%' and voisine like '%50 g m²%' from app_e08c374bc4_codage_cles('Moteur 750 W, isolant 50 g/m²')), 'puissance et grammage restent');
set local role authenticated;
delete from app_e08c374bc4_codage_dossiers;
insert into app_e08c374bc4_codage_dossiers (reference) values ('ANCIEN'), ('NEUF');
insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation, hs_code)
select id, n, t, c from app_e08c374bc4_codage_dossiers, (values
  (1, 'AB-12345 Réactif de laboratoire', '3822.19.00.00'), (2, 'Sachet plastique 10x20 cm', '8421.19.00.00'), (3, 'Pièce jamais confirmée', '3822.19.00.00'),
  (4, 'Vanne en laiton', '3822.19.00.00'), (5, 'Vanne en laiton', '8421.19.00.00')) v(n, t, c) where reference = 'ANCIEN';
update app_e08c374bc4_codage_lignes set hs_code_valide_par_humain = true where numero_ligne <> 3;
insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation)
select id, n, t from app_e08c374bc4_codage_dossiers, (values
  (1, 'AB-12345  Réactif de laboratoire'), (2, 'AB-12345 Réactif, flacon 1 l'), (3, 'Sachet plastique 30x40 cm'), (4, 'Pièce jamais confirmée'),
  (5, 'Boîte en carton 10 cm'), (6, 'Boîte en carton 20 cm'), (7, 'Vanne en laiton')) v(n, t) where reference = 'NEUF';
create temp table m as select app_e08c374bc4_codage_reprendre(id) j, id from app_e08c374bc4_codage_dossiers where reference = 'NEUF';
create temp view neuf as select l.* from app_e08c374bc4_codage_lignes l join m on m.id = l.dossier_id;
select pg_temp.verifie((select (j->>'repris')::int = 3 and jsonb_array_length(j->'a_classer') = 3 from m), 'trois repris sans IA ; les deux boîtes n''en demandent qu''une');
select pg_temp.verifie((select string_agg(coalesce(hs_code, '-') || ':' || coalesce(confiance, '-'), ' ' order by numero_ligne) =
  '3822.19.00.00:haute 3822.19.00.00:moyenne 8421.19.00.00:moyenne -:- -:- -:- -:-' from neuf), 'identique : haute ; même référence ou autre taille : à vérifier ; non confirmé ou contradictoire : rien');
select pg_temp.verifie((select not bool_or(hs_code_valide_par_humain) from neuf), 'une reprise n''est jamais confirmée d''office');
update app_e08c374bc4_codage_lignes set hs_code = '3822.90.00.00' where numero_ligne = 5 and dossier_id = (select id from m);
select app_e08c374bc4_codage_reprendre(id) from m;
select pg_temp.verifie((select hs_code = '3822.90.00.00' and confiance = 'moyenne' from neuf where numero_ligne = 6), 'l''article semblable suit son premier');
set local request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
insert into app_e08c374bc4_codage_dossiers (reference) values ('AUTRE');
insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation) select id, 1, 'AB-12345 Réactif de laboratoire' from app_e08c374bc4_codage_dossiers;
select pg_temp.verifie((select (app_e08c374bc4_codage_reprendre(id)->>'repris')::int = 0 from app_e08c374bc4_codage_dossiers), 'la mémoire d''un compte ne sert qu''à lui');
select pg_temp.refuse('select app_e08c374bc4_codage_reprendre(id) from m', 'reprendre dans le dossier d''un autre');
reset role;
-- La RPI par tranches, au franc près aux deux seuils (circulaire n° 1622).
select pg_temp.verifie((select string_agg((app_e08c374bc4_liquider_declaration_noyau(
    jsonb_build_array(jsonb_build_object('fob', f, 'poids_brut', 1, 'position', '3822.19.00.00')), 0, 0, 1, '4000')#>>'{totaux_taxes,RPI}'), ' ' order by f)
  from unnest(array[500000, 500001, 1000000, 1000001, 20000000]) f) = '0 70000 70000 100000 150000', 'RPI : 0, 70 000, 70 000, 100 000 puis 0,75 %');
select pg_temp.verifie((app_e08c374bc4_liquider_declaration_noyau('[{"fob":300000,"poids_brut":1,"position":"3822.19.00.00"},{"fob":300000,"poids_brut":1,"position":"3822.19.00.00"},{"fob":300000,"poids_brut":1,"position":"3822.19.00.00"}]', 0, 0, 3, '4000')#>>'{totaux_taxes,RPI}') = '70000', 'RPI sur le FOB total, une fois pour trois lignes');
select pg_temp.verifie((app_e08c374bc4_liquider_declaration_noyau('[{"fob":800000,"poids_brut":1}]', 0, 0, 1, '1000')#>>'{totaux_taxes,RPI}') = '0', 'pas de RPI à l''exportation');
-- La TVA suit le code : 18 %, 9 %, 0 % ; case vide du tarif, 0 %.
select pg_temp.verifie((select string_agg((l->>'position') || '=' || (t->>'taux')::numeric::float || '/' ||
         ((t->>'montant_fcfa')::numeric = round((l->>'base_tva_fcfa')::numeric * (t->>'taux')::numeric))::text, ' ' order by n)
  from jsonb_array_elements(app_e08c374bc4_liquider_declaration_noyau(
    '[{"fob":1000000,"poids_brut":1,"position":"8708100000"},{"fob":1000000,"poids_brut":1,"position":"1901.10.00.00"},{"fob":1000000,"poids_brut":1,"position":"3822.19.00.00"},{"fob":1000000,"poids_brut":1,"position":"0101.29.00.00"}]',
    0, 0, 4, '4000')->'lignes') with ordinality z(l, n), jsonb_array_elements(l->'taxes') t where t->>'code' = 'TVA')
  = '8708.10.00.00=0.18/true 1901.10.00.00=0.09/true 3822.19.00.00=0/true 0101.29.00.00=0/true', 'TVA au taux du code');
select pg_temp.verifie((select count(*) = 0 from app_e08c374bc4_tec_dd_reference where taux_tva is null), 'tous les codes ont leur TVA');
select pg_temp.verifie((app_e08c374bc4_tec_verifier('1901.10.00.00')->>'taux_tva_pourcent')::numeric = 9, 'la vérification d''un code rend sa TVA');
-- ---------------------------------------------------------------------------
-- Les taxes spéciales. Montants attendus posés à la main, sur 1 000 000 de CAF.
-- ---------------------------------------------------------------------------
create function pg_temp.taxes(ligne jsonb, regime text default '4000') returns text language sql as $$
  select string_agg((t->>'code') || '=' || (t->>'montant_fcfa'), ' ' order by n)
  from jsonb_array_elements(app_e08c374bc4_liquider_declaration_noyau(jsonb_build_array('{"fob":1000000,"poids_brut":1}'::jsonb || ligne), 0, 0, 1, regime)#>'{lignes,0,taxes}')
       with ordinality z(t, n) where t->>'code' not in ('RST', 'PCS', 'PUA', 'PCC') $$;
-- (1 000 000 + 200 000 + 10 000) × 1,25 × 40 % = 605 000 ; TVA (1 210 000 + 605 000) × 18 %.
select pg_temp.verifie(pg_temp.taxes('{"position":"2204.21.00.00"}') = 'DD=200000 TSB=605000 TVA=326700', 'vin : TSB 40 % sur la base majorée de 25 %, et TVA par-dessus');
select pg_temp.verifie(pg_temp.taxes('{"position":"2204.21.00.00","taux_speciaux":{"TSB":35}}') = 'DD=200000 TSB=529375 TVA=313088', 'vin ordinaire : 35 % retenu par le déclarant');
select pg_temp.verifie(pg_temp.taxes('{"position":"3304.99.00.00"}') = 'DD=200000 TCB=226875 TVA=258638', 'cosmétique : TCB 15 % sur la base majorée');
select pg_temp.verifie(pg_temp.taxes('{"position":"2402.20.00.00"}') = 'DD=200000 TAB=689700 TSS=72600 TFS=84700 TVA=370260', 'tabac : trois taxes sur la même base, sans majoration');
select pg_temp.verifie(pg_temp.taxes('{"position":"8543.90.00.00","taux_speciaux":{"TAB":0,"TSS":0,"TFS":0}}') !~ 'TAB|TSS|TFS', 'pièce électrique : les taxes sur le tabac s''écartent');
select pg_temp.verifie(pg_temp.taxes('{"position":"8504.33.00.00"}') ~ 'TAI=150000 ', 'transformateur : TAI 15 % du CAF');
select pg_temp.verifie(pg_temp.taxes('{"position":"6802.21.00.00"}') ~ 'DD=200000 TSM=121000 ', 'marbre : 10 % sans majoration');
-- 40 kg nets : 40 × 1 000 ; 350 000 de DD ; TVA 0 ou 9 % selon le code.
select pg_temp.verifie(pg_temp.taxes('{"position":"0207.12.00.00","poids_net":40}') ~ 'DD=350000 PSV=40000 ', 'volaille : 1 000 F par kilo net');
select pg_temp.verifie(pg_temp.taxes('{"position":"3923.21.00.00","poids_net":100}') ~ ' TMP=5000 ' and pg_temp.taxes('{"position":"7010.90.11.00","poids_net":100}') ~ ' TMP=500 '
  and pg_temp.taxes('{"position":"4819.10.00.00","poids_net":100}') !~ 'TMP', 'emballages : 50 F plastique, 5 F verre, carton ondulé exclu');
select pg_temp.verifie(pg_temp.taxes('{"position":"2204.21.00.00"}', '7000') !~ 'TSB', 'rien en entrepôt');
select pg_temp.verifie((select l->'a_calculer' @> '[{"code":"TCI"}]' and l::text !~ '"code": "TCI", "montant' from (select app_e08c374bc4_liquider_declaration_noyau('[{"fob":1000000,"poids_brut":1,"position":"1511.90.91.00"}]', 0, 0, 1, '4000')#>'{lignes,0}' l) x), 'TCI : annoncée, pas calculée');
select pg_temp.verifie((select l#>>'{lignes,0,a_calculer,0,motif}' = 'Poids net manquant.' and (l->>'total_a_payer_fcfa')::numeric = (select sum(value::numeric) from jsonb_each_text(l->'totaux_taxes'))
  from (select app_e08c374bc4_liquider_declaration_noyau('[{"fob":1000000,"poids_brut":1,"position":"3923.21.00.00"},{"fob":1000000,"poids_brut":1,"position":"2204.21.00.00"}]', 0, 0, 2, '4000') l) x), 'poids net absent : signalé ; le total est la somme des taxes');
-- La liquidation d'exemple du guide SYDAM World Plus : l'arithmétique de la TVA.
select pg_temp.verifie(34533453 + 3453346 + 345335 + 532478939 + 184734575 = 755545648, 'base de TVA du guide : CAF + DD + RST + taxes spéciales');
select pg_temp.verifie((select count(*) = 0 from app_e08c374bc4_tec_dd_reference t, jsonb_object_keys(t.taxes_speciales) k where not exists (select 1 from app_e08c374bc4_taxes_speciales s where s.code = k)), 'chaque taxe du tarif est décrite');

-- Dans un dossier
set local role authenticated;
set local request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
insert into app_e08c374bc4_codage_dossiers (reference, fret_total, assurance_total, poids_brut_total, devise) values ('SPECIALES', 0, 0, 200, 'XOF');
create temp table s as select id from app_e08c374bc4_codage_dossiers where reference = 'SPECIALES';
insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation, valeur_fob, poids_brut, hs_code)
select id, n, t, 500000, 50, c from s, (values (1, 'Vin rouge', '2204.21.00.00'), (2, 'Vin blanc', '2204.21.00.00'), (3, 'Sachets', '3923.21.00.00'), (4, 'Réactif', '3822.19.00.00')) v(n, t, c);
select pg_temp.verifie((select taxes_tec = '{"TSB":40}' from app_e08c374bc4_codage_lignes where designation = 'Vin rouge'), 'le tarif de la ligne se lit dans la base');
select pg_temp.refuse('update app_e08c374bc4_codage_lignes set taxes_tec = ''{}'' where designation = ''Vin rouge''', 'écrire le tarif d''une taxe spéciale');
select pg_temp.refuse('update app_e08c374bc4_codage_lignes set taux_speciaux = ''{"TAB":0}'' where designation = ''Vin rouge''', 'retenir un taux pour une taxe étrangère au code');
select pg_temp.refuse('update app_e08c374bc4_codage_lignes set taux_speciaux = ''{"TSB":-1}'' where designation = ''Vin rouge''', 'taux négatif');
select pg_temp.refuse('select app_e08c374bc4_codage_liquider(id) from s', 'taxe au kilo sans poids net');
update app_e08c374bc4_codage_lignes set poids_net = 40 where designation = 'Sachets';
create temp view liq as select app_e08c374bc4_codage_liquider(id) j from s;
select pg_temp.verifie((select j#>>'{totaux_taxes,TSB}' = '605000' and j#>>'{totaux_taxes,TMP}' = '2000' and j#>>'{totaux_taxes,RPI}' = '100000' from liq), 'dossier : TSB et TMP dans les totaux');
select pg_temp.verifie((select sum(l.total_ligne) = (select (d.total_general - (d.liquidation#>>'{totaux_taxes,RPI}')::numeric - (d.liquidation#>>'{totaux_taxes,TS}')::numeric) from app_e08c374bc4_codage_dossiers d join s using (id))
  and bool_or(l.speciales = '{"TSB":605000}') from app_e08c374bc4_codage_liquidations l join s on s.id = l.dossier_id), 'dossier : les lignes retombent sur le total');
update app_e08c374bc4_codage_lignes set taux_speciaux = '{"TSB":35}' where designation = 'Vin rouge';
select pg_temp.verifie((select liquidation is null from app_e08c374bc4_codage_dossiers join s using (id)), 'changer un taux retenu annule la liquidation');
select pg_temp.verifie((select j#>>'{totaux_taxes,TSB}' = '605000' from liq), 'un seul article sur deux : le tarif s''applique');
update app_e08c374bc4_codage_lignes set taux_speciaux = '{"TSB":35}' where designation = 'Vin blanc';
select pg_temp.verifie((select j#>>'{totaux_taxes,TSB}' = '529375' from liq), 'toute la ligne d''accord : 35 % s''applique');
update app_e08c374bc4_codage_dossiers set rpi_exemption = 'Échantillons commerciaux' where id = (select id from s);
select pg_temp.verifie((select j#>>'{totaux_taxes,RPI}' = '0' and (j->>'total_a_payer_fcfa')::numeric = (select sum(value::numeric) from jsonb_each_text(j->'totaux_taxes')) from liq), 'exemption : RPI à 0, total recalculé');
update app_e08c374bc4_codage_dossiers set rpi_exemption = null, regime = '4070' where id = (select id from s);
select pg_temp.verifie((select j#>>'{totaux_taxes,RPI}' = '0' and j#>>'{totaux_taxes,TS}' = '20000' from liq), 'sortie d''entrepôt : la RPI a été payée à l''entrée');
update app_e08c374bc4_codage_lignes set hs_code = '3923.21.00.00' where designation = 'Vin blanc';
select pg_temp.verifie((select taux_speciaux = '{}' and taxes_tec = '{"TMP":50}' from app_e08c374bc4_codage_lignes where designation = 'Vin blanc'), 'le code change : le taux retenu tombe');
reset role;
rollback;
