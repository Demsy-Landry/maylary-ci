/*
 * LE NAVIGATEUR PROPOSE, LA BASE VÉRIFIE.
 *
 * Le prix de chaque ligne, le total et même le statut d'une commande venaient
 * du navigateur, et la base les acceptait tels quels. Un client connecté, avec
 * un peu de technique, pouvait donc :
 *   - enregistrer une commande à 1 FCFA ;
 *   - l'enregistrer directement au statut « paiement confirmé » ;
 *   - ajouter des articles à une commande déjà réglée.
 *
 * Aucun calcul ne change ici. On REFAIT celui de la caisse à partir du
 * catalogue, et on refuse ce qui ne tombe pas juste.
 *
 * QUI EST CONTRÔLÉ
 *
 * Seulement ce qui vient d'un navigateur (`current_user = 'authenticated'`).
 * Les fonctions internes — clôture d'un achat groupé, serveur — ont leurs
 * propres prix, déjà calculés ici.
 *
 * CE QUE CE FICHIER NE VÉRIFIE PAS
 *
 * Le MONTANT du transport express. Il vient d'une cotation faite en direct chez
 * le transporteur, que la base ne garde pas : elle exige qu'un transport soit
 * choisi et chiffré, elle ne sait pas encore dire si le chiffre est le bon.
 */

-- 1. L'en-tête : ce qu'un client n'a pas à décider est remis à zéro.
create or replace function public.app_e08c374bc4_commande_entete_propre()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_inclus boolean;
begin
  select fret_inclus_dans_prix into v_inclus from app_e08c374bc4_parametres_import where id = 1;

  new.statut := 'en_attente_paiement';
  new.reference_publique := null;
  new.created_at := now();
  new.reference_fournisseur := null;
  new.statut_fournisseur := null;
  new.cout_fournisseur_usd := null;
  new.envoye_fournisseur_le := null;
  new.erreur_fournisseur := null;
  new.numero_suivi := null;
  new.transporteur_suivi := null;
  new.url_suivi := null;
  new.suivi_maj_le := null;
  new.canal_paiement_declare := null;
  new.reference_transaction := null;
  new.preuve_paiement_chemin := null;
  new.paiement_declare_le := null;
  new.montant_declare_fcfa := null;
  new.montant_recu_fcfa := null;
  new.paiement_confirme_le := null;
  new.paiement_confirme_par := null;
  new.note_reglement := null;
  new.livree_le := null;
  new.reception_confirmee_le := null;
  new.reception_confirmee_par := null;
  new.fret_groupage_fcfa := null;
  new.fret_groupage_demande_le := null;
  new.fret_groupage_recu_le := null;

  -- Le transport est facturé à part : il n'y a rien à « rendre ».
  if v_inclus is false then
    new.remise_groupage_fcfa := 0;
  end if;
  if new.supplement_transporteur_fcfa < 0 or new.remise_groupage_fcfa < 0 then
    raise exception 'Le montant du transport est invalide.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- 2. Chaque ligne : le prix, le mode de transport et le nom viennent du catalogue.
create or replace function public.app_e08c374bc4_ligne_verifiee()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  p record;
  c record;
  v_prix numeric;
begin
  select id, nom, prix_unitaire_fcfa, quantite_minimum, mode_acheminement, actif
    into p from app_e08c374bc4_produits where id = new.produit_id;
  if p.id is null or not p.actif then
    raise exception '« % » n''est plus en vente. Retirez cet article du panier.',
      coalesce(p.nom, new.nom_produit) using errcode = 'P0001';
  end if;

  select paiement_declare_le, fret_groupage_fcfa, statut, groupage_choisi_par_le_client
    into c from app_e08c374bc4_commandes_gp where id = new.commande_id;
  if c.statut not in ('en_attente_paiement', 'en_attente_cotation_fret')
     or c.paiement_declare_le is not null or c.fret_groupage_fcfa is not null then
    raise exception 'Cette commande ne peut plus être modifiée.' using errcode = 'P0001';
  end if;

  if new.quantite < greatest(1, coalesce(p.quantite_minimum, 1)) then
    raise exception '« % » se vend à partir de % pièces.', p.nom, p.quantite_minimum
      using errcode = 'P0001';
  end if;

  -- La même règle que la caisse : le palier le plus avantageux déjà atteint,
  -- sinon le prix de base.
  select min(prix_unitaire_fcfa) into v_prix
    from app_e08c374bc4_paliers_prix_public
   where produit_id = new.produit_id and quantite_min <= new.quantite;
  v_prix := coalesce(v_prix, p.prix_unitaire_fcfa);

  if new.prix_unitaire_fcfa is distinct from v_prix then
    raise exception 'Le prix de « % » a changé depuis son ajout au panier. Rechargez la page pour voir le prix à jour.', p.nom
      using errcode = 'P0001';
  end if;

  if new.declinaison_id is not null and not exists (
    select 1 from app_e08c374bc4_declinaisons d
     where d.id = new.declinaison_id and d.produit_id = new.produit_id
  ) then
    raise exception 'Le choix de taille ou de couleur de « % » n''est plus valable.', p.nom
      using errcode = 'P0001';
  end if;

  new.nom_produit := p.nom;
  new.sous_total := v_prix * new.quantite;
  new.mode_acheminement := case
    when p.mode_acheminement = 'groupage' or c.groupage_choisi_par_le_client then 'groupage'
    else 'cj_ddp' end;
  -- Nos coûts se lisent dans le catalogue, jamais dans ce qu'envoie un client.
  new.cout_achat_fcfa := null;
  new.cout_fret_fcfa := null;
  new.cout_assurance_fcfa := null;
  return new;
end $$;

-- 3. Le total, une fois toutes les lignes posées.
create or replace function public.app_e08c374bc4_total_verifie()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  for r in
    select c.montant_total_fcfa as total, c.remise_groupage_fcfa as remise,
           c.supplement_transporteur_fcfa as transport, c.transporteur_choisi,
           (select sum(l.sous_total) from app_e08c374bc4_lignes_commande_gp l
             where l.commande_id = c.id) as articles,
           exists (select 1 from app_e08c374bc4_lignes_commande_gp l
                     join app_e08c374bc4_produits p on p.id = l.produit_id
                    where l.commande_id = c.id and l.mode_acheminement = 'cj_ddp'
                      and p.source_donnee = 'import_cj_dropshipping') as express,
           (select fret_inclus_dans_prix from app_e08c374bc4_parametres_import where id = 1) as inclus
      from app_e08c374bc4_commandes_gp c
     where c.id in (select distinct commande_id from nouvelles)
  loop
    if r.express and r.inclus is false
       and (r.transporteur_choisi is null or r.transport <= 0) then
      raise exception 'Le transport de votre commande n''est pas encore chiffré. Réessayez dans un instant.'
        using errcode = 'P0001';
    end if;
    if not r.express and r.transport <> 0 then
      raise exception 'Le montant du transport est invalide.' using errcode = 'P0001';
    end if;
    if r.total <> greatest(0, r.articles - r.remise) + r.transport then
      raise exception 'Le total ne correspond pas aux articles. Rechargez la page.'
        using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists app_e08c374bc4_a_entete_propre on public.app_e08c374bc4_commandes_gp;
create trigger app_e08c374bc4_a_entete_propre
  before insert on public.app_e08c374bc4_commandes_gp
  for each row when (current_user = 'authenticated')
  execute function public.app_e08c374bc4_commande_entete_propre();

drop trigger if exists app_e08c374bc4_a_ligne_verifiee on public.app_e08c374bc4_lignes_commande_gp;
create trigger app_e08c374bc4_a_ligne_verifiee
  before insert on public.app_e08c374bc4_lignes_commande_gp
  for each row when (current_user = 'authenticated')
  execute function public.app_e08c374bc4_ligne_verifiee();

drop trigger if exists app_e08c374bc4_z_total_verifie on public.app_e08c374bc4_lignes_commande_gp;
create trigger app_e08c374bc4_z_total_verifie
  after insert on public.app_e08c374bc4_lignes_commande_gp
  referencing new table as nouvelles
  for each statement when (current_user = 'authenticated')
  execute function public.app_e08c374bc4_total_verifie();

/*
 * 4. TOUT OU RIEN.
 *
 * L'en-tête et les lignes partaient en deux envois : si le second échouait, il
 * restait une commande sans article. Ici les deux vivent ou tombent ensemble.
 * La fonction s'exécute AVEC LES DROITS DU CLIENT : elle ne contourne aucune
 * règle d'accès, elle ne fait que les appliquer d'un bloc.
 */
create or replace function public.app_e08c374bc4_passer_commande(p_commande jsonb, p_lignes jsonb)
returns table (id uuid, reference_publique text, statut text, montant_total_fcfa numeric)
language plpgsql security invoker set search_path to 'public' as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Connectez-vous pour valider votre commande.' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_array_length(p_lignes), 0) = 0 then
    raise exception 'Votre panier est vide.' using errcode = 'P0001';
  end if;

  insert into app_e08c374bc4_commandes_gp as c (
    user_id, mode_paiement, montant_total_fcfa, nom_destinataire, telephone_destinataire,
    adresse_livraison, ville_livraison, notes_client, remise_groupage_fcfa,
    fret_facture_articles_fcfa, fret_reel_panier_fcfa, transporteur_choisi,
    supplement_transporteur_fcfa, delai_transporteur, groupage_choisi_par_le_client)
  values (
    auth.uid(), p_commande->>'mode_paiement', (p_commande->>'montant_total_fcfa')::numeric,
    p_commande->>'nom_destinataire', p_commande->>'telephone_destinataire',
    p_commande->>'adresse_livraison', p_commande->>'ville_livraison',
    p_commande->>'notes_client', coalesce((p_commande->>'remise_groupage_fcfa')::numeric, 0),
    (p_commande->>'fret_facture_articles_fcfa')::numeric,
    (p_commande->>'fret_reel_panier_fcfa')::numeric, p_commande->>'transporteur_choisi',
    coalesce((p_commande->>'supplement_transporteur_fcfa')::numeric, 0),
    p_commande->>'delai_transporteur',
    coalesce((p_commande->>'groupage_choisi_par_le_client')::boolean, false))
  returning c.id into v_id;

  insert into app_e08c374bc4_lignes_commande_gp (
    commande_id, produit_id, nom_produit, quantite, prix_unitaire_fcfa, sous_total,
    declinaison_id, declinaison_libelle)
  select v_id, l.produit_id, l.nom_produit, l.quantite, l.prix_unitaire_fcfa,
         l.prix_unitaire_fcfa * l.quantite, l.declinaison_id, l.declinaison_libelle
    from jsonb_to_recordset(p_lignes) as l(
      produit_id uuid, nom_produit text, quantite integer, prix_unitaire_fcfa numeric,
      declinaison_id uuid, declinaison_libelle text);

  insert into app_e08c374bc4_historique_statut_commande_gp (commande_id, statut)
  select c.id, c.statut from app_e08c374bc4_commandes_gp c where c.id = v_id;

  return query select c.id, c.reference_publique, c.statut, c.montant_total_fcfa
    from app_e08c374bc4_commandes_gp c where c.id = v_id;
end $$;

revoke all on function public.app_e08c374bc4_passer_commande(jsonb, jsonb) from public, anon;
grant execute on function public.app_e08c374bc4_passer_commande(jsonb, jsonb) to authenticated;
revoke all on function public.app_e08c374bc4_commande_entete_propre() from public, anon, authenticated;
revoke all on function public.app_e08c374bc4_ligne_verifiee() from public, anon, authenticated;
revoke all on function public.app_e08c374bc4_total_verifie() from public, anon, authenticated;
