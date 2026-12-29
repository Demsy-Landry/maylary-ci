-- La redevance informatique (RPI) se calcule par tranches de valeur FOB.
--
-- SOURCE : circulaire n° 1622/MPMEF/DGD du 9 juillet 2013, prise en application
-- de l'arrêté interministériel n° 241/MCAPPME/MPMEF du 1er juillet 2013 :
--   FOB supérieur à 1 000 000        : 0,75 % du FOB attesté, minimum 100 000 ;
--   FOB entre 500 000 et 1 000 000   : forfait de 70 000.
-- La circulaire n° 1719 du 29 mai 2015 exempte les déclarations dont le FOB est
-- inférieur ou égal à 500 000.
--
-- Le moteur appliquait le minimum de 100 000 à toute valeur. Le taux et le
-- minimum restent réglables dans la table des taxes ; seules les tranches,
-- fixées par le texte, sont écrites ici.
create function app_e08c374bc4_rpi(p_fob numeric, p_taux numeric, p_minimum numeric)
returns numeric language sql immutable set search_path = public, pg_temp as $$
  select case when p_fob > 1000000 then greatest(round(p_fob * p_taux), coalesce(p_minimum, 0))
              when p_fob > 500000 then 70000
              else 0 end
$$;
revoke all on function app_e08c374bc4_rpi(numeric, numeric, numeric) from public, anon, authenticated;

-- Une seule expression change dans le noyau : la remplacer évite de recopier
-- 240 lignes. Si elle a bougé, la migration s'arrête au lieu de passer à côté.
do $m$
declare
  v_def text := pg_get_functiondef('app_e08c374bc4_liquider_declaration_noyau(jsonb, numeric, numeric, numeric, text)'::regprocedure);
  v_avant constant text := 'greatest(round(v_fob_total * v_taxe.taux), coalesce(v_taxe.minimum_fcfa, 0))';
begin
  if (length(v_def) - length(replace(v_def, v_avant, ''))) / length(v_avant) <> 1 then
    raise exception 'Calcul de la RPI introuvable dans le noyau de liquidation.';
  end if;
  execute replace(v_def, v_avant, 'app_e08c374bc4_rpi(v_fob_total, v_taxe.taux, v_taxe.minimum_fcfa)');
end $m$;

update app_e08c374bc4_taxes_douanieres
   set source = 'Circulaires DGD n° 1622 du 09/07/2013 et n° 1719 du 29/05/2015',
       note = 'FOB supérieur à 1 000 000 : 0,75 %, minimum 100 000. Au-delà de 500 000 et jusqu''à 1 000 000 : forfait de 70 000. Jusqu''à 500 000 : exempté. Une fois par déclaration, due même sous régime d''entrepôt.'
 where code = 'RPI';
