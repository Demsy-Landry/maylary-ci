-- Les taxes spéciales : boissons, tabacs, cosmétiques, plastiques, viandes, sucre…
--
-- TAUX : « TEC CEDEAO 2022, version SYDAM World » du 27/03/2026
-- (docs/reference/TEC_taxes_nationales_2026-03-27.tsv). Une seule exception, la
-- TMP : la circulaire n° 2389 du 29/01/2026 ramène à 5 F/kg net les emballages en
-- verre, métal et carton, et exclut le carton ondulé (4819.10) ; ce fichier les
-- porte encore à 50.
--
-- BASES
--   accises   valeur en douane + DD + RST, majorée de 25 % pour les boissons
--             (circ. 1665 du 29/01/2014) et les cosmétiques (circ. 2130 du
--             21/01/2021), sans majoration pour les marbres (circ. 1996 du
--             04/02/2019) et les tabacs (circ. 2389 du 29/01/2026) ;
--   TAI       la base du droit de douane (circ. 2205 du 23/05/2022) ;
--   au kilo   le poids net.
-- TVA : ces taxes entrent dans sa base, comme DD et RST. Écrit pour la TAI
-- (circ. 2205) et la TCI (circ. 1598) ; pour les autres, c'est ce que montre la
-- liquidation d'exemple du guide SYDAM World Plus (gasoil, juin 2025) :
-- 34 533 453 + DD 3 453 346 + RST 345 335 + TUB 532 478 939 + TUF 184 734 575
-- = 755 545 648, base de la TVA.
--
-- Ne se calculent pas ici, et l'outil le dit : les taxes des carburants (au
-- litre) et la TCI, due seulement si le CAF est sous le prix de déclenchement.
create table app_e08c374bc4_taxes_speciales (
  code       text primary key,
  libelle    text not null,
  mode       text not null check (mode in ('valeur', 'poids_net', 'manuel')),
  assiette   text not null default 'accise' check (assiette in ('caf', 'accise')),
  majoration numeric not null default 1 check (majoration >= 1),
  ordre      int not null,
  note       text,
  source     text not null
);
comment on column app_e08c374bc4_taxes_speciales.assiette is 'caf : valeur en douane ; accise : valeur en douane + DD + RST.';
alter table app_e08c374bc4_taxes_speciales enable row level security;
create policy taxes_speciales_lecture on app_e08c374bc4_taxes_speciales for select to anon, authenticated using (true);
revoke all on app_e08c374bc4_taxes_speciales from anon, authenticated;
grant select on app_e08c374bc4_taxes_speciales to anon, authenticated;
grant all on app_e08c374bc4_taxes_speciales to service_role;

insert into app_e08c374bc4_taxes_speciales (code, libelle, mode, assiette, majoration, ordre, note, source) values
  ('TAI', 'Taxe d''ajustement à l''importation', 'valeur', 'caf', 1, 10, null, 'Circulaire n° 2205 du 23/05/2022'),
  ('TSB', 'Taxe spéciale sur les boissons', 'valeur', 'accise', 1.25, 20, 'Vin ordinaire : 35 % avec le code additionnel V35.', 'Circulaires n° 1665 du 29/01/2014 et 1926 du 16/05/2018'),
  ('TCB', 'Taxe spéciale sur les cosmétiques', 'valeur', 'accise', 1.25, 30, '3304.99 sans hydroquinone : 10 % avec le code additionnel 0CB.', 'Circulaires n° 2130 du 21/01/2021 et 2180 du 02/02/2022'),
  ('TSM', 'Taxe spéciale sur les marbres', 'valeur', 'accise', 1, 40, null, 'Circulaire n° 1996 du 04/02/2019'),
  ('TAB', 'Taxe spéciale sur les tabacs', 'valeur', 'accise', 1, 50, 'Produit sans rapport avec le tabac : 0 avec le code additionnel 0TA. Cigarettes : la base ne peut être sous 25 000 F les 1 000 (20 000 F en union douanière).', 'Circulaires n° 2188 du 08/03/2022, 2343 du 31/01/2025 et 2389 du 29/01/2026'),
  ('TSS', 'Taxe tabacs, développement du sport', 'valeur', 'accise', 1, 60, 'Produit sans rapport avec le tabac : 0 avec le code additionnel 0TA.', 'Circulaire n° 2343 du 31/01/2025'),
  ('TFS', 'Taxe tabacs, lutte contre le sida et le tabagisme', 'valeur', 'accise', 1, 70, 'Produit sans rapport avec le tabac : 0 avec le code additionnel 0TA.', 'Circulaire n° 2343 du 31/01/2025'),
  ('TMP', 'Taxe sur les emballages (plastique, métal, verre, carton)', 'poids_net', 'accise', 1, 80, 'Pas un emballage, ou emballage réutilisable ou destiné à l''exportation : 0 avec le code additionnel 9TM.', 'Circulaires n° 2343 du 31/01/2025 et 2389 du 29/01/2026'),
  ('PSV', 'Prélèvement compensatoire sur les viandes et volailles', 'poids_net', 'accise', 1, 90, null, 'Circulaire n° 2108 du 29/07/2020'),
  ('TPQ', 'Taxe de péréquation sur le sucre', 'poids_net', 'accise', 1, 100, null, 'Circulaire n° 2164 du 23/09/2021'),
  ('PSS', 'Prélèvement spécial (jute, sacs, cordages)', 'poids_net', 'accise', 1, 110, null, 'TEC version SYDAM World du 27/03/2026'),
  ('TCI', 'Taxe conjoncturelle à l''importation', 'manuel', 'caf', 1, 120, 'Due seulement si le prix CAF est inférieur au prix de déclenchement. 10 % de la valeur calculée sur ce prix.', 'Circulaire n° 1598 du 28/03/2013'),
  ('TUB', 'Taxe spécifique unique sur les produits pétroliers', 'manuel', 'accise', 1, 130, 'Calculée sur le volume.', 'TEC version SYDAM World du 27/03/2026'),
  ('TUF', 'Taxe sur les carburants, entretien routier', 'manuel', 'accise', 1, 140, 'Calculée sur le volume.', 'TEC version SYDAM World du 27/03/2026'),
  ('TUE', 'Taxe sur les produits pétroliers', 'manuel', 'accise', 1, 150, 'Calculée sur le volume.', 'TEC version SYDAM World du 27/03/2026');

alter table app_e08c374bc4_tec_dd_reference add column taxes_speciales jsonb not null default '{}';
comment on column app_e08c374bc4_tec_dd_reference.taxes_speciales is
  'Taux propres au code : pourcentage, ou francs par kilo net selon app_e08c374bc4_taxes_speciales.mode.';
update app_e08c374bc4_tec_dd_reference t
   set taxes_speciales = v.taxes::jsonb
  from (values
    ('{"PSV": 80}', '0202.20.00.00'),
    ('{"PSV": 20}', '0202.30.00.00 0203.11.00.00 0203.12.00.00 0203.19.00.00 0203.21.00.00 0203.22.00.00 0203.29.00.00 0206.10.00.00 0206.21.00.00 0206.29.00.00 0206.30.00.00 0206.41.00.00 0206.49.00.00 0504.00.00.00'),
    ('{"PSV": 1000}', '0207.11.00.00 0207.12.00.00 0207.13.00.00 0207.14.00.00 0207.24.00.00 0207.25.00.00 0207.26.00.00 0207.27.00.00 0207.41.00.00 0207.42.00.00 0207.43.00.00 0207.44.00.00 0207.45.00.00 0207.51.00.00 0207.52.00.00 0207.53.00.00 0207.54.00.00 0207.55.00.00 0207.60.00.00'),
    ('{"PSV": 600}', '0210.11.00.00 0210.12.00.00'),
    ('{"PSV": 200}', '0210.19.00.00 0210.20.00.00'),
    ('{"TCI": 10}', '0402.99.00.00 1101.00.00.00 1507.10.00.00 1507.90.00.00 1511.10.00.00 1511.90.10.00 1511.90.91.00 1511.90.99.00 1512.11.00.00 1512.19.00.00 1512.21.00.00 1901.90.30.00 1901.90.40.00 1901.90.91.00 1901.90.99.00 6305.10.00.00'),
    ('{"PSV": 500}', '1601.00.90.00'),
    ('{"PSV": 400}', '1602.90.00.00'),
    ('{"TPQ": 100}', '1701.12.00.00 1701.13.00.00 1701.14.10.00 1701.14.90.00 1701.91.10.00 1701.91.90.00 1701.99.10.00 1701.99.90.00'),
    ('{"TSB": 25}', '2002.10.00.00 2002.90.20.00'),
    ('{"TSB": 14}', '2009.11.10.00 2009.11.90.00 2009.12.10.00 2009.12.90.00 2009.19.10.00 2009.19.90.00 2009.21.10.00 2009.21.90.00 2009.29.10.00 2009.29.90.00 2009.31.10.00 2009.31.90.00 2009.39.10.00 2009.39.90.00 2009.41.10.00 2009.41.90.00 2009.49.10.00 2009.49.90.00 2009.50.10.00 2009.50.90.00 2009.61.10.00 2009.61.90.00 2009.69.10.00 2009.69.90.00 2009.71.10.00 2009.71.90.00 2009.79.10.00 2009.79.90.00 2009.81.10.00 2009.81.90.00 2009.89.11.00 2009.89.19.00 2009.89.21.00 2009.89.29.00 2009.89.31.00 2009.89.39.00 2009.89.91.00 2009.89.99.00 2009.90.10.00 2009.90.90.00 2201.10.20.00 2201.90.00.00 2202.10.00.00 2202.91.00.00 2202.99.10.00 2202.99.90.00'),
    ('{"TSB": 17}', '2203.00.10.00 2203.00.90.00 2206.00.10.00 2206.00.99.00'),
    ('{"TSB": 40}', '2204.10.00.00 2204.21.00.00 2204.22.00.00 2204.29.90.00 2205.10.00.00 2205.90.00.00'),
    ('{"TSB": 35}', '2204.30.00.00'),
    ('{"TSB": 45}', '2207.10.90.00 2208.20.10.00 2208.20.90.00 2208.30.00.00 2208.40.00.00 2208.50.00.00 2208.60.00.00 2208.70.00.00 2208.90.00.00'),
    ('{"TAB": 57, "TFS": 7, "TSS": 6}', '2402.10.00.00 2402.20.00.00 2402.90.00.00 2403.11.00.00 2403.19.00.00 2403.91.00.00 2403.99.10.00 2403.99.90.00 2404.11.00.00 2404.12.00.00 2404.19.00.00 2404.91.00.00 2404.92.00.00 2404.99.00.00 8543.40.10.00 8543.40.90.00 8543.90.00.00 9614.00.00.00'),
    ('{"TUB": 25}', '2709.00.00.00 2710.12.90.00 2710.19.19.00 2710.20.00.00 2713.90.00.00'),
    ('{"TUE": 19.18}', '2710.12.10.00'),
    ('{"TUB": 146.59, "TUF": 73, "TUE": 20}', '2710.12.21.00 2710.12.29.00 2710.12.40.00'),
    ('{"TUE": 22.49}', '2710.12.30.00'),
    ('{"TUB": 55, "TUF": 20, "TUE": 20}', '2710.12.50.00'),
    ('{"TUB": 84.03, "TUF": 25}', '2710.19.21.00'),
    ('{"TUB": 10}', '2710.19.22.00 2710.19.23.00 2710.19.24.00 2710.19.25.00'),
    ('{"TUB": 20}', '2710.19.31.00 2710.19.32.00 2710.19.33.00 2710.19.39.10 2710.19.39.90'),
    ('{"TCB": 10}', '3303.00.10.00 3303.00.20.00 3303.00.90.00 3304.10.00.00 3304.20.00.00 3304.30.00.00 3304.91.00.00 3305.10.00.00 3305.20.00.00 3305.30.00.00 3305.90.00.00 6704.11.00.00'),
    ('{"TCB": 15}', '3304.99.00.00'),
    ('{"TFS": 7, "TSS": 6}', '3824.99.99.00'),
    ('{"TMP": 50}', '3920.10.10.00 3920.10.20.00 3920.20.10.00 3920.20.20.00 3920.30.10.00 3920.30.20.00 3920.43.00.00 3920.49.00.00 3920.51.00.00 3920.59.00.00 3920.61.00.00 3920.62.00.00 3920.63.00.00 3920.69.00.00 3920.71.00.00 3920.73.00.00 3920.79.00.00 3920.91.00.00 3920.92.00.00 3920.93.00.00 3920.94.00.00 3920.99.00.00 3921.11.00.00 3921.12.00.00 3921.13.00.00 3921.14.00.00 3921.19.00.00 3921.90.10.00 3921.90.20.00 3923.10.00.00 3923.21.00.00 3923.29.00.00 3923.30.90.00'),
    ('{"TMP": 5}', '4819.20.90.00 4819.40.00.00 4819.60.00.00 7010.90.11.00 7010.90.19.00 7010.90.22.00 7010.90.31.00 7010.90.39.00 7010.90.42.00 7309.00.10.00 7309.00.90.00 7310.10.00.00 7310.21.00.00 7310.29.00.00 7419.80.10.00 7508.90.90.00 7607.19.10.00 7607.20.10.00 7611.00.00.00 7612.90.10.00 7806.00.90.00 8007.00.00.00'),
    ('{"PSS": 400}', '5303.90.00.00 5903.90.00.00'),
    ('{"PSS": 100, "TAI": 10, "TCI": 10}', '5310.10.00.00'),
    ('{"PSS": 100}', '5310.90.00.00 5311.00.00.00'),
    ('{"PSS": 350}', '5607.41.00.00 5607.49.00.00'),
    ('{"TAI": 10}', '6402.19.10.00 6402.20.10.00 6402.91.10.00 6402.99.10.00'),
    ('{"TSM": 10}', '6802.21.00.00 6802.23.00.00 6802.29.00.00 6802.91.00.00'),
    ('{"TAI": 15}', '8504.33.00.00 8504.34.00.00'),
    ('{"TAB": 57, "TSS": 5}', '8543.70.00.00')
  ) as v(taxes, codes)
 where t.code_hs = any (string_to_array(v.codes, ' '));

-- taxes_tec : ce que le tarif prévoit, relu par la base comme taux_dd.
-- taux_speciaux : ce que le déclarant retient à la place (code additionnel, 0 si
-- la taxe ne concerne pas l'article).
alter table app_e08c374bc4_codage_lignes
  add column taxes_tec jsonb not null default '{}',
  add column taux_speciaux jsonb not null default '{}';
grant insert (taux_speciaux), update (taux_speciaux) on app_e08c374bc4_codage_lignes to authenticated;
alter table app_e08c374bc4_codage_liquidations add column speciales jsonb not null default '{}';

-- RPI : elle n'est due ni à la mise à la consommation en suite d'un régime
-- suspensif, ni entre deux régimes suspensifs (circ. 1623 du 12/07/2013) : elle a
-- été payée à l'entrée. Le transit et le dépôt n'en ont pas supporté : ils restent.
update app_e08c374bc4_regimes_douaniers set rpi_exigible = false where code ~ '^[457][0-9](50|51|52|70)$';
-- Les exemptions par nature de marchandise ou d'importateur (circ. 1623 et 1719)
-- ne se lisent pas dans un code : le déclarant les indique.
alter table app_e08c374bc4_codage_dossiers add column rpi_exemption text check (length(rpi_exemption) between 1 and 200);
grant insert (rpi_exemption), update (rpi_exemption) on app_e08c374bc4_codage_dossiers to authenticated;

-- Le taux retenu d'une ligne : celui sur lequel tous ses articles s'accordent.
create function app_e08c374bc4_codage_taux(p_articles uuid[]) returns jsonb
language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select coalesce(jsonb_object_agg(cle, valeur), '{}') from (
    select e.key cle, min(e.value::text)::jsonb valeur
    from app_e08c374bc4_codage_lignes l, jsonb_each(l.taux_speciaux) e
    where l.id = any (p_articles)
    group by e.key having count(*) = cardinality(p_articles) and count(distinct e.value) = 1) x
$$;
revoke all on function app_e08c374bc4_codage_taux(uuid[]) from public, anon, authenticated;

-- Les fonctions en service ne sont pas recopiées : seule l'expression visée
-- change, et la migration s'arrête si elle ne la trouve pas exactement une fois.
do $m$
declare
  v record;
  v_def text;
begin
  for v in select * from (values
    -- Le noyau
    (1, 'app_e08c374bc4_liquider_declaration_noyau(jsonb,numeric,numeric,numeric,text)',
     'v_ts          numeric := 0;',
     'v_ts          numeric := 0;
  v_sp          record;
  v_taux_sp     numeric;
  v_accise      numeric;
  v_assise      numeric;
  v_speciales   jsonb;
  v_a_calculer  jsonb;'),
    (2, 'app_e08c374bc4_liquider_declaration_noyau(jsonb,numeric,numeric,numeric,text)',
     '    v_taxes_l := ''[]''::jsonb;',
     '    -- Les taxes spéciales du code. Toutes partent de la même valeur : elles ne
    -- s''empilent pas entre elles, mais entrent ensemble dans la base de la TVA.
    v_accise := v_base_tva;
    v_speciales := ''[]''::jsonb;
    v_a_calculer := ''[]''::jsonb;
    for v_sp in
      select s.*, e.value::numeric tarif from jsonb_each_text(coalesce(v_tec.taxes_speciales, ''{}'')) e
      join app_e08c374bc4_taxes_speciales s on s.code = e.key
      where v_regime.droits_exigibles order by s.ordre
    loop
      v_taux_sp := coalesce((v_ligne#>>array[''taux_speciaux'', v_sp.code])::numeric, v_sp.tarif);
      continue when v_taux_sp = 0;
      if v_sp.mode = ''manuel'' or (v_sp.mode = ''poids_net'' and coalesce((v_ligne->>''poids_net'')::numeric, 0) <= 0) then
        -- Un zéro aurait l''air d''un calcul : on dit ce qui manque.
        v_a_calculer := v_a_calculer || jsonb_build_object(''code'', v_sp.code, ''libelle'', v_sp.libelle,
          ''motif'', case v_sp.mode when ''manuel'' then v_sp.note else ''Poids net manquant.'' end);
        continue;
      end if;
      v_assise := case when v_sp.mode = ''poids_net'' then (v_ligne->>''poids_net'')::numeric
                       when v_sp.assiette = ''caf'' then v_caf_l
                       else v_accise * v_sp.majoration end;
      v_montant := round(v_assise * v_taux_sp / case v_sp.mode when ''poids_net'' then 1 else 100 end);
      v_base_tva := v_base_tva + v_montant;
      v_speciales := v_speciales || jsonb_build_object(
        ''code'', v_sp.code, ''libelle'', v_sp.libelle,
        ''base_fcfa'', case v_sp.mode when ''poids_net'' then v_assise else round(v_assise) end,
        ''taux'', case v_sp.mode when ''poids_net'' then v_taux_sp else v_taux_sp / 100 end,
        ''montant_fcfa'', v_montant, ''confirme'', true,
        ''speciale'', true, ''par_kg'', v_sp.mode = ''poids_net'');
    end loop;

    v_taxes_l := ''[]''::jsonb;'),
    (3, 'app_e08c374bc4_liquider_declaration_noyau(jsonb,numeric,numeric,numeric,text)',
     '      v_taxes_l := v_taxes_l || jsonb_build_object(',
     '      if v_taxe.assiette = ''base_tva'' then v_taxes_l := v_taxes_l || v_speciales; end if;
      v_taxes_l := v_taxes_l || jsonb_build_object('),
    (4, 'app_e08c374bc4_liquider_declaration_noyau(jsonb,numeric,numeric,numeric,text)',
     '''taxes'',           v_taxes_l',
     '''taxes'',           v_taxes_l,
      ''a_calculer'',      v_a_calculer'),
    (5, 'app_e08c374bc4_liquider_declaration_noyau(jsonb,numeric,numeric,numeric,text)',
     'v_totaux := v_totaux || jsonb_build_object(''RPI'', v_rpi, ''TS'', v_ts);',
     'v_totaux := v_totaux || coalesce((select jsonb_object_agg(code, montant) from (
      select t->>''code'' code, sum((t->>''montant_fcfa'')::numeric) montant
      from jsonb_array_elements(v_resultats) l, jsonb_array_elements(l->''taxes'') t
      where (t->>''speciale'')::boolean group by 1) q), ''{}'');
  v_totaux := v_totaux || jsonb_build_object(''RPI'', v_rpi, ''TS'', v_ts);'),
    -- La vérification d'un code
    (6, 'app_e08c374bc4_tec_verifier(text)',
     '''taux_tva_pourcent'', v_ligne.taux_tva,',
     '''taux_tva_pourcent'', v_ligne.taux_tva, ''taxes_speciales'', v_ligne.taxes_speciales,'),
    -- La ligne de codage
    (7, 'app_e08c374bc4_codage_ligne_avant()',
     '  new.statut_tec   := v_tec.statut;',
     '  new.statut_tec   := v_tec.statut;
  new.taxes_tec    := coalesce(v_tec.taxes_speciales, ''{}'');
  -- Un taux retenu vaut pour ce code-là : que le code change, il se redemande.
  if tg_op = ''UPDATE'' and new.hs_code is distinct from old.hs_code then new.taux_speciaux := ''{}''; end if;
  if jsonb_typeof(new.taux_speciaux) <> ''object'' or exists (
       select 1 from jsonb_each(new.taux_speciaux) e
       where not new.taxes_tec ? e.key or jsonb_typeof(e.value) <> ''number''
          or e.value::text::numeric not between 0 and 5000) then
    raise exception ''Taux de taxe spéciale illisible.'' using errcode = ''22023'';
  end if;'),
    (8, 'app_e08c374bc4_codage_ligne_apres()',
     '(new.hs_code, new.taux_dd, new.valeur_fob, new.poids_brut,',
     '(new.taxes_tec, new.taux_speciaux, new.poids_net, new.hs_code, new.taux_dd, new.valeur_fob, new.poids_brut,'),
    (9, 'app_e08c374bc4_codage_ligne_apres()',
     '(old.hs_code, old.taux_dd, old.valeur_fob, old.poids_brut,',
     '(old.taxes_tec, old.taux_speciaux, old.poids_net, old.hs_code, old.taux_dd, old.valeur_fob, old.poids_brut,'),
    -- Le dossier
    (10, 'app_e08c374bc4_codage_dossier_avant()',
     'new.frais_fob, new.entete->>''nature_contrat'')',
     'new.frais_fob, new.rpi_exemption, new.entete->>''nature_contrat'')'),
    (11, 'app_e08c374bc4_codage_dossier_avant()',
     'old.frais_fob, old.entete->>''nature_contrat'')',
     'old.frais_fob, old.rpi_exemption, old.entete->>''nature_contrat'')'),
    -- La liquidation du dossier
    (12, 'app_e08c374bc4_codage_liquider(uuid)',
     '  -- LA CONVERSION : ',
     '  -- Une taxe au kilo se calcule sur le poids net : sans lui, pas de total.
  select string_agg(g.numero, '', '' order by g.rang) into v_fautes
  from app_e08c374bc4_codage_grouper(p_dossier) g
  where coalesce(g.poids_net, 0) <= 0
    and (select droits_exigibles from app_e08c374bc4_regimes_douaniers where code = v_d.regime)
    and exists (select 1 from app_e08c374bc4_codage_lignes l, jsonb_each_text(l.taxes_tec || app_e08c374bc4_codage_taux(g.articles)) e
                join app_e08c374bc4_taxes_speciales s on s.code = e.key
                where l.id = g.articles[1] and s.mode = ''poids_net'' and e.value::numeric > 0);
  if v_fautes is not null then
    raise exception ''Poids net manquant — ligne(s) %. Une taxe de ce code se calcule au kilo net.'', v_fautes using errcode = ''22023'';
  end if;

  -- LA CONVERSION : '),
    (13, 'app_e08c374bc4_codage_liquider(uuid)',
     '''poids_brut'', poids_brut) order by rang)',
     '''poids_brut'', poids_brut,
                                      ''poids_net'', poids_net, ''taux_speciaux'', app_e08c374bc4_codage_taux(articles)) order by rang)'),
    (14, 'app_e08c374bc4_codage_liquider(uuid)',
     '  v_res := v_res || jsonb_build_object(''conversion'',',
     '  if v_d.rpi_exemption is not null then
    v_res := v_res || jsonb_build_object(
      ''total_a_payer_fcfa'', (v_res->>''total_a_payer_fcfa'')::numeric - (v_res#>>''{totaux_taxes,RPI}'')::numeric,
      ''totaux_taxes'', (v_res->''totaux_taxes'') || ''{"RPI":0}'', ''rpi_exemption'', v_d.rpi_exemption);
  end if;

  v_res := v_res || jsonb_build_object(''conversion'','),
    (15, 'app_e08c374bc4_codage_liquider(uuid)',
     'pcc, tva, total_ligne)', 'pcc, tva, speciales, total_ligne)'),
    (16, 'app_e08c374bc4_codage_liquider(uuid)',
     'coalesce((t->>''TVA'')::numeric,0),',
     'coalesce((t->>''TVA'')::numeric,0),
         t - array[''DD'', ''RST'', ''PCS'', ''PUA'', ''PCC'', ''TVA''],'),
    -- La copie d'un dossier
    (17, 'app_e08c374bc4_codage_dupliquer(uuid)',
     'assurance_locale, assurance_rfcv, copie_de)', 'assurance_locale, assurance_rfcv, rpi_exemption, copie_de)'),
    (18, 'app_e08c374bc4_codage_dupliquer(uuid)',
     'assurance_locale, assurance_rfcv, id', 'assurance_locale, assurance_rfcv, rpi_exemption, id'),
    (19, 'app_e08c374bc4_codage_dupliquer(uuid)',
     'justification_detaillee, proposition_ia)', 'justification_detaillee, proposition_ia, taux_speciaux)'),
    (20, 'app_e08c374bc4_codage_dupliquer(uuid)',
     'justification_detaillee, proposition_ia
', 'justification_detaillee, proposition_ia, taux_speciaux
')
  ) as t(rang, fonction, avant, apres) order by rang loop
    v_def := pg_get_functiondef(v.fonction::regprocedure);
    if (length(v_def) - length(replace(v_def, v.avant, ''))) / length(v.avant) <> 1 then
      raise exception 'Expression % introuvable dans %.', v.rang, v.fonction;
    end if;
    execute replace(v_def, v.avant, v.apres);
  end loop;
end $m$;

-- Relit le tarif pour les dossiers ouverts ; les validés ne bougent pas.
update app_e08c374bc4_codage_lignes l set hs_code = l.hs_code
  from app_e08c374bc4_codage_dossiers d
 where d.id = l.dossier_id and d.statut <> 'valide'
   and exists (select 1 from app_e08c374bc4_tec_dd_reference t where t.code_hs = l.hs_code and t.taxes_speciales <> '{}');
