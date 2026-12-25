/*
 * LE TRANSITAIRE, C'EST NOUS.
 *
 * La migration précédente a créé une colonne `transitaire` pour désigner celui
 * à qui l'on demande un prix de fret maritime. C'était un contresens, et le
 * fondateur l'a relevé aussitôt : MayLary Group EST le transitaire. Celui
 * qu'on consulte est le TRANSPORTEUR — la compagnie qui porte le conteneur.
 *
 * Le mot n'est pas un détail. Laissé dans le schéma, il serait passé dans les
 * écrans, puis dans ce qu'on écrit au client — qui aurait lu que MayLary
 * « demande le prix à son transitaire », c'est-à-dire à lui-même.
 *
 * La migration précédente est laissée telle qu'elle a été appliquée : on
 * corrige par-dessus, on ne réécrit pas l'histoire. Le garde conditionnel
 * rend ce fichier sans effet sur une base déjà renommée.
 */

do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'app_e08c374bc4_fret_groupage_cotations'
       and column_name = 'transitaire'
  ) then
    alter table public.app_e08c374bc4_fret_groupage_cotations
      rename column transitaire to transporteur;
  end if;
end $$;

comment on column public.app_e08c374bc4_fret_groupage_cotations.transporteur is
  'Compagnie consultée pour obtenir ce prix de fret maritime. Le transitaire, lui, c''est nous.';

comment on table public.app_e08c374bc4_fret_groupage_cotations is
  'Cotations de fret maritime obtenues auprès des transporteurs. Jamais visible du client : il voit le montant sur sa facture, pas notre source ni notre coût de revient.';
