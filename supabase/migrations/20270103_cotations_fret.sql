/*
 * LES PRIX DU TRANSPORT, RANGÉS HORS DE PORTÉE DU CLIENT.
 *
 * Le prix express est donné en direct par le transporteur. Il passait par le
 * navigateur sans laisser de trace : la base ne pouvait pas savoir si le
 * montant reçu était celui qu'on avait annoncé.
 *
 * Le serveur (`fret_panier`) écrit ici chaque cotation. Aucune règle d'accès :
 * ni un visiteur ni un client connecté ne lit ou n'écrit cette table.
 *
 * `empreinte` décrit le colis coté : « produit x quantité », trié. Une cotation
 * ne vaut que pour CE colis — sinon le prix d'un article léger servirait à en
 * expédier dix lourds.
 */
create table if not exists public.app_e08c374bc4_cotations_fret (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  empreinte text not null,
  options jsonb not null,
  remise_fcfa numeric not null default 0,
  fret_facture_articles_fcfa numeric,
  fret_reel_panier_fcfa numeric,
  creee_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '2 hours',
  commande_id uuid references public.app_e08c374bc4_commandes_gp(id) on delete set null
);
create index if not exists app_e08c374bc4_cotations_fret_recherche
  on public.app_e08c374bc4_cotations_fret (user_id, expire_le desc);
create index if not exists app_e08c374bc4_cotations_fret_commande
  on public.app_e08c374bc4_cotations_fret (commande_id);

alter table public.app_e08c374bc4_cotations_fret enable row level security;
revoke all on public.app_e08c374bc4_cotations_fret from anon, authenticated;
