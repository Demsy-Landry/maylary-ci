/*
 * LE MONTANT DU TRANSPORT DOIT ÊTRE CELUI DU TRANSPORTEUR.
 *
 * Remplace le contrôle du 2 janvier, qui exigeait un transport chiffré sans
 * pouvoir dire si le chiffre était le bon. Transporteur, montant et délai
 * doivent maintenant se retrouver, tous les trois, dans une cotation :
 *   - demandée par ce client ;
 *   - pour exactement ce colis ;
 *   - de moins de deux heures.
 *
 * `hint = 'recoter'` dit à la caisse de redemander le prix d'elle-même.
 * Aucun calcul ne change. Une commande déjà passée n'est jamais relue.
 */
create or replace function public.app_e08c374bc4_total_verifie()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r record; v_empreinte text; v_cotation uuid;
begin
  for r in
    select c.id, c.user_id, c.montant_total_fcfa as total, c.remise_groupage_fcfa as remise,
           c.supplement_transporteur_fcfa as transport, c.transporteur_choisi, c.delai_transporteur,
           c.fret_facture_articles_fcfa, c.fret_reel_panier_fcfa,
           (select sum(l.sous_total) from app_e08c374bc4_lignes_commande_gp l
             where l.commande_id = c.id) as articles,
           (select fret_inclus_dans_prix from app_e08c374bc4_parametres_import where id = 1) as inclus
      from app_e08c374bc4_commandes_gp c
     where c.id in (select distinct commande_id from nouvelles)
  loop
    -- Le colis express, décrit comme le serveur l'a décrit en le cotant.
    select string_agg(x.produit_id::text || 'x' || x.q, '|' order by x.produit_id::text collate "C")
      into v_empreinte
      from (select l.produit_id, sum(l.quantite) as q
              from app_e08c374bc4_lignes_commande_gp l
              join app_e08c374bc4_produits p on p.id = l.produit_id
             where l.commande_id = r.id and l.mode_acheminement = 'cj_ddp'
               and p.source_donnee = 'import_cj_dropshipping'
             group by l.produit_id) x;

    if v_empreinte is null then
      if r.transport <> 0 or r.remise <> 0 then
        raise exception 'Le montant du transport est invalide.' using errcode = 'P0001';
      end if;
    elsif r.inclus is false or r.transport <> 0 or r.remise <> 0 then
      if r.inclus is false and (r.transporteur_choisi is null or r.transport <= 0) then
        raise exception 'Le transport de votre commande n''est pas encore chiffré. Réessayez dans un instant.'
          using errcode = 'P0001', hint = 'recoter';
      end if;

      select q.id into v_cotation
        from app_e08c374bc4_cotations_fret q
       where q.user_id = r.user_id and q.empreinte = v_empreinte and q.expire_le > now()
         and q.remise_fcfa = r.remise
         and q.fret_facture_articles_fcfa is not distinct from r.fret_facture_articles_fcfa
         and q.fret_reel_panier_fcfa is not distinct from r.fret_reel_panier_fcfa
         and exists (select 1 from jsonb_array_elements(q.options) o
                      where o->>'transporteur' = r.transporteur_choisi
                        and (o->>'supplement_fcfa')::numeric = r.transport
                        and o->>'delai' is not distinct from r.delai_transporteur)
       order by q.creee_le desc limit 1;
      if v_cotation is null then
        raise exception 'Le prix du transport doit être redemandé au transporteur. Vérifiez le total avant de confirmer à nouveau.'
          using errcode = 'P0001', hint = 'recoter';
      end if;
      update app_e08c374bc4_cotations_fret
         set commande_id = coalesce(commande_id, r.id) where id = v_cotation;
    end if;

    if r.total <> greatest(0, r.articles - r.remise) + r.transport then
      raise exception 'Le total ne correspond pas aux articles. Rechargez la page.'
        using errcode = 'P0001';
    end if;
  end loop;
  return null;
end $$;

revoke all on function public.app_e08c374bc4_total_verifie() from public, anon, authenticated;
