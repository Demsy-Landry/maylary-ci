/*
 * LE FRET DE GROUPAGE SE DEMANDE AU TRANSITAIRE, PUIS COMPLÈTE LA FACTURE.
 *
 * Ce qui se passait avant : un client commandait un article qui voyage par la
 * mer, la caisse n'affichait aucun fret — c'est la règle de la maison, on
 * n'annonce pas un prix de groupage avant de l'avoir vérifié — et la commande
 * passait directement en attente de paiement. Le client payait donc ses
 * articles SANS leur transport. Le fret n'était facturé nulle part.
 *
 * Deux issues, toutes deux mauvaises : ou bien la maison portait le transport,
 * ou bien il fallait revenir vers un client déjà payé pour lui réclamer un
 * complément. La seconde est exclue — un montant annoncé puis modifié détruit
 * la confiance, même à la baisse.
 *
 * LE CIRCUIT POSÉ ICI
 *
 *   1. Le client commande. Si une ligne voyage en groupage, la commande entre
 *      en « attente de cotation du fret ». ELLE N'EST PAS PAYABLE.
 *   2. L'administration demande le prix au transitaire, hors de l'application,
 *      comme elle le fait déjà pour ses cotations.
 *   3. Elle saisit le montant obtenu. La base complète alors le total et ouvre
 *      le paiement, d'un seul geste.
 *   4. Le client reçoit une facture complète, articles et transport réunis, et
 *      paie une seule fois.
 *
 * POURQUOI EN BASE ET PAS DANS L'ÉCRAN
 *
 * Parce qu'un écran s'oublie et se contourne. Quatre chemins créent déjà des
 * commandes : la caisse, l'agent, le serveur MCP et l'administration. Poser la
 * règle ici la rend vraie pour tous les quatre, aujourd'hui et demain.
 *
 * CE QUE LE CLIENT NE VERRA JAMAIS
 *
 * Le nom du transitaire et les notes de cotation vivent dans une table à part,
 * réservée à l'administration. Le client voit le montant qu'il paie — c'est sa
 * facture — mais jamais d'où il vient. Le coût de revient reste à la maison,
 * sur toute la chaîne.
 */

/* ------------------------------------------------------------------ */
/* 1. Un nouvel état, avant le paiement.                               */
/* ------------------------------------------------------------------ */

alter table public.app_e08c374bc4_commandes_gp
  drop constraint if exists app_e08c374bc4_commandes_gp_statut_check;

alter table public.app_e08c374bc4_commandes_gp
  add constraint app_e08c374bc4_commandes_gp_statut_check
  check (statut = any (array[
    'en_attente_cotation_fret'::text,
    'en_attente_paiement'::text,
    'paiement_recu_verification'::text,
    'paiement_confirme'::text,
    'en_preparation'::text,
    'expediee'::text,
    'livree'::text,
    'annulee'::text
  ]));

/* ------------------------------------------------------------------ */
/* 2. Ce que la commande retient du fret de groupage.                  */
/* ------------------------------------------------------------------ */

alter table public.app_e08c374bc4_commandes_gp
  add column if not exists fret_groupage_fcfa numeric,
  add column if not exists fret_groupage_demande_le timestamptz,
  add column if not exists fret_groupage_recu_le timestamptz;

comment on column public.app_e08c374bc4_commandes_gp.fret_groupage_fcfa is
  'Fret maritime obtenu du transitaire, en FCFA. Null tant qu''il n''est pas connu : on n''annonce jamais un montant non vérifié.';
comment on column public.app_e08c374bc4_commandes_gp.fret_groupage_demande_le is
  'Quand la commande est entrée en attente de cotation. Sert à mesurer le délai de réponse du transitaire.';
comment on column public.app_e08c374bc4_commandes_gp.fret_groupage_recu_le is
  'Quand le montant du transitaire a été saisi.';

alter table public.app_e08c374bc4_commandes_gp
  drop constraint if exists fret_groupage_jamais_negatif;
alter table public.app_e08c374bc4_commandes_gp
  add constraint fret_groupage_jamais_negatif
  check (fret_groupage_fcfa is null or fret_groupage_fcfa >= 0);

/* La file d'attente de l'administration : peu de lignes, consultée souvent. */
create index if not exists app_e08c374bc4_commandes_attente_cotation_fret
  on public.app_e08c374bc4_commandes_gp (fret_groupage_demande_le)
  where statut = 'en_attente_cotation_fret';

/* ------------------------------------------------------------------ */
/* 3. La cotation elle-même : réservée à la maison.                    */
/* ------------------------------------------------------------------ */

create table if not exists public.app_e08c374bc4_fret_groupage_cotations (
  id uuid primary key default gen_random_uuid(),
  commande_id uuid not null
    references public.app_e08c374bc4_commandes_gp (id) on delete cascade,
  transitaire text not null,
  montant_fcfa numeric not null check (montant_fcfa >= 0),
  /* Ce que le transitaire a annoncé comme délai, tel quel. */
  delai_annonce text,
  /* Pièce jointe, numéro de cotation, conditions : la trace de la source. */
  note text,
  saisi_par uuid,
  created_at timestamptz not null default now()
);

comment on table public.app_e08c374bc4_fret_groupage_cotations is
  'Cotations de fret maritime obtenues auprès des transitaires. Jamais visible du client : il voit le montant sur sa facture, pas notre source ni notre coût de revient.';

create index if not exists app_e08c374bc4_fret_groupage_cotations_commande
  on public.app_e08c374bc4_fret_groupage_cotations (commande_id, created_at desc);

alter table public.app_e08c374bc4_fret_groupage_cotations enable row level security;

/*
 * On reprend mot pour mot la forme employée par les politiques des commandes,
 * plutôt que d'introduire une fonction d'aide ici : une seule manière de
 * reconnaître un administrateur dans tout le schéma, donc une seule à vérifier.
 */
drop policy if exists "cotations fret groupage : administration seule"
  on public.app_e08c374bc4_fret_groupage_cotations;
create policy "cotations fret groupage : administration seule"
  on public.app_e08c374bc4_fret_groupage_cotations
  for all
  using (exists (
    select 1 from public.app_e08c374bc4_profiles p
     where p.user_id = (select auth.uid()) and p.type_compte = 'admin'
  ))
  with check (exists (
    select 1 from public.app_e08c374bc4_profiles p
     where p.user_id = (select auth.uid()) and p.type_compte = 'admin'
  ));

/* ------------------------------------------------------------------ */
/* 4. Une commande qui part par la mer attend sa cotation.             */
/* ------------------------------------------------------------------ */

create or replace function public.app_e08c374bc4_commande_attend_cotation_fret()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  /*
   * Les lignes sont insérées après la commande : c'est ici, et pas à la
   * création de la commande, qu'on sait enfin si quelque chose part par la
   * mer. On ne touche qu'une commande encore intacte — ni payée, ni cotée.
   */
  if new.mode_acheminement = 'groupage' then
    update public.app_e08c374bc4_commandes_gp c
       set statut = 'en_attente_cotation_fret',
           fret_groupage_demande_le = coalesce(c.fret_groupage_demande_le, now())
     where c.id = new.commande_id
       and c.statut = 'en_attente_paiement'
       and c.fret_groupage_fcfa is null
       and c.paiement_declare_le is null;
  end if;
  return new;
end;
$$;

drop trigger if exists app_e08c374bc4_trg_attend_cotation_fret
  on public.app_e08c374bc4_lignes_commande_gp;
create trigger app_e08c374bc4_trg_attend_cotation_fret
  after insert on public.app_e08c374bc4_lignes_commande_gp
  for each row
  execute function public.app_e08c374bc4_commande_attend_cotation_fret();

/* ------------------------------------------------------------------ */
/* 5. Les trois garde-fous.                                            */
/* ------------------------------------------------------------------ */

create or replace function public.app_e08c374bc4_garde_fret_groupage()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  porte_du_groupage boolean;
begin
  /*
   * PREMIER GARDE-FOU — rien ne bouge après un paiement confirmé.
   *
   * C'est la règle la plus ferme de la maison : on ne revient jamais sur un
   * montant qu'un client a déjà réglé, pas même à la baisse.
   */
  if old.paiement_confirme_le is not null
     and (new.fret_groupage_fcfa is distinct from old.fret_groupage_fcfa
          or new.montant_total_fcfa is distinct from old.montant_total_fcfa) then
    raise exception
      'Commande %: le montant d''une commande déjà payée ne peut plus être modifié.',
      coalesce(old.reference_publique, old.id::text);
  end if;

  /*
   * DEUXIÈME GARDE-FOU — la saisie du fret complète la facture d'elle-même.
   *
   * Le total n'est pas recopié depuis l'écran : il est RECALCULÉ ici. Un
   * administrateur ne peut donc pas se tromper d'addition, ni ouvrir le
   * paiement en oubliant d'ajouter le transport.
   */
  if old.fret_groupage_fcfa is null and new.fret_groupage_fcfa is not null then
    new.fret_groupage_recu_le := coalesce(new.fret_groupage_recu_le, now());

    if old.statut = 'en_attente_cotation_fret' then
      new.montant_total_fcfa := old.montant_total_fcfa + new.fret_groupage_fcfa;
      new.statut := 'en_attente_paiement';
    end if;
  end if;

  /*
   * TROISIÈME GARDE-FOU — on ne quitte pas l'attente sans le chiffre.
   *
   * L'annulation reste ouverte : un client peut renoncer avant que le
   * transitaire ait répondu, et rien ne doit l'en empêcher.
   */
  if old.statut = 'en_attente_cotation_fret'
     and new.statut <> 'en_attente_cotation_fret'
     and new.statut <> 'annulee'
     and new.fret_groupage_fcfa is null then
    select exists (
      select 1 from public.app_e08c374bc4_lignes_commande_gp l
       where l.commande_id = old.id and l.mode_acheminement = 'groupage'
    ) into porte_du_groupage;

    if porte_du_groupage then
      raise exception
        'Commande %: le fret de groupage doit être obtenu du transitaire avant d''aller plus loin.',
        coalesce(old.reference_publique, old.id::text);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists app_e08c374bc4_trg_garde_fret_groupage
  on public.app_e08c374bc4_commandes_gp;
create trigger app_e08c374bc4_trg_garde_fret_groupage
  before update on public.app_e08c374bc4_commandes_gp
  for each row
  execute function public.app_e08c374bc4_garde_fret_groupage();
