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

insert into app_e08c374bc4_codage_lignes (dossier_id, numero_ligne, designation, valeur_fob, poids_brut, hs_code)
select d.id, n, 'Article ' || n, f, p, '3822190000'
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
         and abs(pcc - caf * .005) <= 1 and abs(tva - (caf + dd + rst) * .18) <= 1 and total_ligne = dd + rst + pcs + pua + pcc + tva)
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
rollback;
