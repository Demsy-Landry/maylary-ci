-- Un article en vente doit avoir un prix et ne porter aucun motif de blocage.
-- Constat de l'audit : le « Vidéoprojecteur Android compact — tension à
-- confirmer » était actif avec un prix de 0 F. Un client pouvait donc le
-- commander à zéro, alors que sa tension n'est même pas vérifiée. Ses neuf
-- frères porteurs du même doute sont, eux, bien désactivés : celui-ci avait
-- échappé au verrou tension.

-- 1. On le range avec ses frères.
update public.app_e08c374bc4_produits
set actif = false,
    indisponible_motif = 'tension_a_verifier',
    updated_at = now()
where id = '4e3ac916-9a55-40df-8a81-fb569d2d031c'
  and actif = true;

-- 2. Le verrou durable : la base refuse désormais ces deux situations, quelle
--    que soit la voie d'écriture (admin, import CJ, retarification, vendeur).
alter table public.app_e08c374bc4_produits
  add constraint produits_en_vente_ont_un_prix
  check (actif = false or prix_unitaire_fcfa > 0);

alter table public.app_e08c374bc4_produits
  add constraint produits_en_vente_sans_blocage
  check (actif = false or indisponible_motif is null);
