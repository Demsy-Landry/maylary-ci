-- Onze droits de douane remis au taux que la douane applique.
--
-- SOURCE : « TEC CEDEAO 2022, version SYDAM World », mise à jour du 27/03/2026
-- (docs/reference/TEC_taxes_nationales_2026-03-27.tsv). Sur 6 381 codes comparés
-- à la base, dix taux différaient (35 ou 10 %) et un code manquait. Les onze y
-- sont à 20 %, catégorie 3.
update app_e08c374bc4_tec_dd_reference
   set taux_dd = 20, categorie = 3, updated_at = now(),
       source_reglement = 'TEC CEDEAO 2022, version SYDAM World du 27/03/2026'
 where code_hs in ('0403.90.99.00', '0701.90.00.00', '0703.10.00.00', '5208.52.10.00',
                   '8524.11.00.00', '8524.12.00.00', '8524.19.00.00',
                   '8524.91.00.00', '8524.92.00.00', '8524.99.00.00')
   and taux_dd <> 20;

insert into app_e08c374bc4_tec_dd_reference (code_hs, designation, unite_us, taux_dd, categorie, taux_tva, source_reglement)
values ('9405.29.00.00', '-- Autres', 'kg', 20, 3, 18, 'TEC CEDEAO 2022, version SYDAM World du 27/03/2026')
on conflict (code_hs) do nothing;
