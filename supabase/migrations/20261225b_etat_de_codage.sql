-- État de codage & liquidation : le dossier douanier d'un bout à l'autre.
--
-- Source : docs/reference/BRIEF_ETAT_DE_CODAGE.md.
--
-- LES GARDE-FOUS VIVENT ICI, PAS DANS L'ÉCRAN
--
-- Un garde-fou posé dans le navigateur se contourne avec une requête. Ceux du
-- brief (§ 7) sont donc tenus par la base :
--
--   1. le taux DD et le libellé d'une ligne sont écrits par un déclencheur,
--      depuis le TEC. Aucun rôle du navigateur n'a le droit de les écrire, et
--      une valeur envoyée par la fonction serveur est écrasée ;
--   2. un code absent du TEC laisse un taux VIDE et la ligne non confirmable ;
--   3. un dossier ne passe à « valide » que par `codage_valider`, qui exige la
--      confirmation humaine de chaque ligne ;
--   4. l'euro vaut 655,957, quoi qu'on envoie ;
--   5. un poids absent bloque la liquidation : il n'est jamais déduit.
--
-- AUCUN MOTEUR EN DOUBLE
--
-- Les droits et taxes viennent de `liquider_declaration_noyau`, celui de
-- l'atelier et de la déclaration. Un second moteur finirait par diverger.
--
-- LES NOMS
--
-- `app_e08c374bc4_dossiers` existe déjà et porte les dossiers import/export.
-- D'où le préfixe `codage_`.

-- ---------------------------------------------------------------------------
-- Réglages
-- ---------------------------------------------------------------------------
alter table app_e08c374bc4_parametres_classification
  add column if not exists modele_codage text not null default 'claude-opus-5-6',
  add column if not exists codage_lignes_par_jour integer not null default 100,
  add column if not exists codage_extractions_par_jour integer not null default 10;

comment on column app_e08c374bc4_parametres_classification.modele_codage is
  'Modèle Claude de l''état de codage. Toujours Claude : ce module ignore la colonne « fournisseur ».';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table app_e08c374bc4_codage_dossiers (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reference        text,
  expediteur       text,
  destinataire     text,
  poids_brut_total numeric check (poids_brut_total >= 0),
  nombre_colis     integer check (nombre_colis >= 0),
  devise           text not null default 'EUR' check (devise ~ '^[A-Z]{3}$'),
  taux_change      numeric check (taux_change > 0),
  fret_total       numeric check (fret_total >= 0),
  -- En XOF, toujours. Jamais convertie (brief § 4.3).
  assurance_total  numeric check (assurance_total >= 0),
  regime           text not null default '4000' references app_e08c374bc4_regimes_douaniers(code),
  -- Les cases de l'en-tête de la fiche qui ne servent à aucun calcul.
  entete           jsonb not null default '{}'::jsonb check (jsonb_typeof(entete) = 'object'),
  -- Ce que l'extraction a signalé : écarts entre documents, incoterm, devises.
  alertes          jsonb not null default '[]'::jsonb check (jsonb_typeof(alertes) = 'array'),
  statut           text not null default 'brouillon' check (statut in ('brouillon', 'valide')),
  liquidation      jsonb,
  caf_total        numeric,
  total_general    numeric,
  liquide_le       timestamptz,
  valide_le        timestamptz,
  copie_de         uuid references app_e08c374bc4_codage_dossiers(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on app_e08c374bc4_codage_dossiers (user_id, created_at desc);
create index on app_e08c374bc4_codage_dossiers (copie_de);

create table app_e08c374bc4_codage_lignes (
  id                        uuid primary key default gen_random_uuid(),
  dossier_id                uuid not null references app_e08c374bc4_codage_dossiers(id) on delete cascade,
  numero_ligne              integer not null,
  designation               text not null default '',
  quantite                  numeric check (quantite >= 0),
  valeur_fob                numeric check (valeur_fob >= 0),
  poids_brut                numeric check (poids_brut >= 0),
  poids_net                 numeric check (poids_net >= 0),
  origine                   text,
  hs_code                   text,
  -- Écrits par le déclencheur depuis le TEC, par personne d'autre.
  libelle_sh                text,
  taux_dd                   numeric,
  code_en_base              boolean not null default false,
  statut_tec                text,
  confiance                 text check (confiance in ('haute', 'moyenne', 'basse')),
  justification             text,
  justification_detaillee   text,
  -- La proposition telle que le modèle l'a rendue. Elle reste, même corrigée :
  -- c'est elle qui dit ce que l'humain a changé.
  proposition_ia            jsonb,
  hs_code_valide_par_humain boolean not null default false,
  valide_le                 timestamptz,
  created_at                timestamptz not null default now()
);
create index on app_e08c374bc4_codage_lignes (dossier_id, numero_ligne);

create table app_e08c374bc4_codage_documents (
  id            uuid primary key default gen_random_uuid(),
  dossier_id    uuid not null references app_e08c374bc4_codage_dossiers(id) on delete cascade,
  nom_fichier   text not null,
  storage_path  text not null,
  -- Les images réellement lues : une par page de PDF, ou l'image elle-même.
  pages         text[] not null default '{}',
  type_document text not null check (type_document in ('facture', 'packing_list', 'transport', 'autre', 'fiche')),
  created_at    timestamptz not null default now()
);
create index on app_e08c374bc4_codage_documents (dossier_id);

create table app_e08c374bc4_codage_liquidations (
  id          uuid primary key default gen_random_uuid(),
  dossier_id  uuid not null references app_e08c374bc4_codage_dossiers(id) on delete cascade,
  ligne_id    uuid not null references app_e08c374bc4_codage_lignes(id) on delete cascade,
  fob         numeric not null,
  fret        numeric not null,
  assurance   numeric not null,
  caf         numeric not null,
  dd          numeric not null,
  rst         numeric not null,
  pcs         numeric not null,
  pua         numeric not null,
  pcc         numeric not null,
  tva         numeric not null,
  total_ligne numeric not null
);
create index on app_e08c374bc4_codage_liquidations (dossier_id);
create index on app_e08c374bc4_codage_liquidations (ligne_id);

-- Chaque appel au modèle coûte. Le journal porte le plafond du jour.
create table app_e08c374bc4_codage_usage (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  dossier_id    uuid references app_e08c374bc4_codage_dossiers(id) on delete set null,
  action        text not null check (action in ('extraire', 'classer')),
  modele        text not null,
  jetons_entree integer,
  jetons_sortie integer,
  aboutie       boolean not null default true,
  cree_le       timestamptz not null default now()
);
create index on app_e08c374bc4_codage_usage (user_id, action, cree_le);
create index on app_e08c374bc4_codage_usage (dossier_id);

-- ---------------------------------------------------------------------------
-- Déclencheurs
-- ---------------------------------------------------------------------------
create function app_e08c374bc4_codage_dossier_avant()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if old.statut = 'valide' then
      raise exception 'Ce dossier est validé : il se consulte, il ne se modifie plus. Dupliquez-le pour repartir de lui.'
        using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;

  -- Ancrage légal BCEAO : ni saisi, ni demandé à une API de marché.
  if new.devise = 'EUR' then new.taux_change := 655.957;
  elsif new.devise in ('XOF', 'XAF') then new.taux_change := 1;
  elsif tg_op = 'UPDATE' and new.devise <> old.devise and new.taux_change is not distinct from old.taux_change then
    -- Garder le taux de l'ancienne devise serait un taux faux.
    new.taux_change := null;
  end if;

  if tg_op = 'UPDATE' and new.liquidation is not null
     and (new.devise, new.taux_change, new.fret_total, new.assurance_total, new.regime, new.poids_brut_total)
         is distinct from
         (old.devise, old.taux_change, old.fret_total, old.assurance_total, old.regime, old.poids_brut_total) then
    new.liquidation := null; new.caf_total := null; new.total_general := null; new.liquide_le := null;
  end if;
  return new;
end $$;
create trigger codage_dossier_avant before insert or update on app_e08c374bc4_codage_dossiers
  for each row execute function app_e08c374bc4_codage_dossier_avant();

create function app_e08c374bc4_codage_ligne_avant()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_statut   text;
  v_chiffres text;
  v_tec      app_e08c374bc4_tec_dd_reference;
begin
  -- Verrou pris d'emblée au niveau de la mise à jour : trois classements
  -- simultanés qui prendraient d'abord un verrou partagé s'interbloqueraient.
  select statut into v_statut from app_e08c374bc4_codage_dossiers
   where id = coalesce(new.dossier_id, old.dossier_id) for no key update;
  if v_statut = 'valide' then
    raise exception 'Ce dossier est validé : ses lignes ne se modifient plus.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;

  v_chiffres := regexp_replace(coalesce(new.hs_code, ''), '[^0-9]', '', 'g');
  if length(v_chiffres) = 10 then
    new.hs_code := substr(v_chiffres,1,4)||'.'||substr(v_chiffres,5,2)||'.'||substr(v_chiffres,7,2)||'.'||substr(v_chiffres,9,2);
  else
    -- Un code incomplet reste tel que saisi : on ne redresse pas un code bancal.
    new.hs_code := nullif(btrim(new.hs_code), '');
  end if;

  select * into v_tec from app_e08c374bc4_tec_dd_reference where code_hs = new.hs_code;
  new.code_en_base := v_tec.code_hs is not null;
  new.libelle_sh   := v_tec.designation;
  new.taux_dd      := v_tec.taux_dd;
  new.statut_tec   := v_tec.statut;

  -- Confirmer, c'est confirmer CE code pour CET article. Que l'un change et la
  -- confirmation tombe, même si la même requête prétend la poser.
  if tg_op = 'INSERT' then
    new.hs_code_valide_par_humain := false;
  elsif (new.hs_code, new.designation) is distinct from (old.hs_code, old.designation) then
    new.hs_code_valide_par_humain := false;
  end if;

  if new.hs_code_valide_par_humain and not new.code_en_base then
    raise exception 'Ligne % : le code % est absent de la base TEC, il ne peut pas être confirmé.',
      new.numero_ligne, coalesce(new.hs_code, '(vide)') using errcode = '22023';
  end if;
  new.valide_le := case
    when not new.hs_code_valide_par_humain then null
    when tg_op = 'UPDATE' and old.hs_code_valide_par_humain then old.valide_le
    else now() end;
  return new;
end $$;
create trigger codage_ligne_avant before insert or update or delete on app_e08c374bc4_codage_lignes
  for each row execute function app_e08c374bc4_codage_ligne_avant();

-- Une liquidation affichée doit correspondre aux lignes affichées.
create function app_e08c374bc4_codage_ligne_apres()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_dossier uuid := coalesce(new.dossier_id, old.dossier_id);
begin
  if tg_op = 'UPDATE'
     and (new.hs_code, new.taux_dd, new.valeur_fob, new.poids_brut, new.numero_ligne)
         is not distinct from
         (old.hs_code, old.taux_dd, old.valeur_fob, old.poids_brut, old.numero_ligne) then
    return null;
  end if;
  update app_e08c374bc4_codage_dossiers
     set liquidation = null, caf_total = null, total_general = null, liquide_le = null
   where id = v_dossier and liquidation is not null;
  return null;
end $$;
create trigger codage_ligne_apres after insert or update or delete on app_e08c374bc4_codage_lignes
  for each row execute function app_e08c374bc4_codage_ligne_apres();

-- Le détail par ligne suit le sort du résultat qu'il détaille.
create function app_e08c374bc4_codage_dossier_apres()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from app_e08c374bc4_codage_liquidations where dossier_id = new.id;
  return null;
end $$;
create trigger codage_dossier_apres after update on app_e08c374bc4_codage_dossiers
  for each row when (old.liquidation is not null and new.liquidation is null)
  execute function app_e08c374bc4_codage_dossier_apres();

create function app_e08c374bc4_codage_document_avant()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_d app_e08c374bc4_codage_dossiers;
  v_chemin text;
begin
  select * into v_d from app_e08c374bc4_codage_dossiers where id = coalesce(new.dossier_id, old.dossier_id);
  if v_d.statut = 'valide' and (tg_op = 'DELETE' or new.type_document <> 'fiche') then
    raise exception 'Ce dossier est validé : ses pièces ne se modifient plus.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;

  -- La fonction serveur lit ces chemins avec la clé de service, qui voit tout :
  -- un chemin hors du dossier de l'auteur lui ferait lire la pièce d'un autre.
  foreach v_chemin in array array_append(new.pages, new.storage_path) loop
    if v_chemin is null or v_chemin like '%..%'
       or not starts_with(v_chemin, v_d.user_id::text || '/' || v_d.id::text || '/') then
      raise exception 'Chemin de fichier refusé.' using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;
create trigger codage_document_avant before insert or delete on app_e08c374bc4_codage_documents
  for each row execute function app_e08c374bc4_codage_document_avant();

-- ---------------------------------------------------------------------------
-- Liquider
-- ---------------------------------------------------------------------------
create function app_e08c374bc4_codage_liquider(p_dossier uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_d       app_e08c374bc4_codage_dossiers;
  v_lignes  jsonb;
  v_ids     uuid[];
  v_fautes  text;
  v_poids   numeric;
  v_res     jsonb;
begin
  select * into v_d from app_e08c374bc4_codage_dossiers
   where id = p_dossier and user_id = auth.uid() for update;
  if v_d.id is null then raise exception 'Dossier introuvable.' using errcode = '42501'; end if;
  if v_d.statut = 'valide' then return v_d.liquidation; end if;

  -- Le noyau appelé plus bas ne fait pas ce contrôle : sans lui, un régime que
  -- l'outil ne sait pas liquider rendrait un total de zéro, qui a l'air juste.
  if not coalesce((select liquidation_supportee from app_e08c374bc4_regimes_douaniers where code = v_d.regime), false) then
    raise exception 'Le régime % ne se liquide pas avec cet outil.', v_d.regime using errcode = '22023';
  end if;

  -- Une donnée absente se demande. La remplacer par zéro donnerait un total
  -- faux qui a l'air juste.
  if v_d.taux_change is null then
    raise exception 'Renseignez le taux de change de la devise %.', v_d.devise using errcode = '22023';
  end if;
  if v_d.fret_total is null then
    raise exception 'Renseignez le fret total (0 s''il est nul).' using errcode = '22023';
  end if;
  if v_d.assurance_total is null then
    raise exception 'Renseignez l''assurance totale en XOF (0 si elle est nulle).' using errcode = '22023';
  end if;

  -- Relit le TEC : un taux corrigé depuis la saisie doit s'appliquer.
  update app_e08c374bc4_codage_lignes set hs_code = hs_code where dossier_id = p_dossier;

  select string_agg(n::text, ', ' order by n) into v_fautes from (
    select row_number() over (order by numero_ligne, created_at, id) n, code_en_base ok
    from app_e08c374bc4_codage_lignes where dossier_id = p_dossier) q where not ok;
  if v_fautes is not null then
    raise exception 'Code SH manquant ou absent de la base TEC — article(s) %.', v_fautes using errcode = '22023';
  end if;

  select string_agg(n::text, ', ' order by n) into v_fautes from (
    select row_number() over (order by numero_ligne, created_at, id) n,
           valeur_fob is not null and coalesce(poids_brut, 0) > 0 ok
    from app_e08c374bc4_codage_lignes where dossier_id = p_dossier) q where not ok;
  if v_fautes is not null then
    raise exception 'Valeur FOB ou poids brut manquant — article(s) %. Le poids se lit sur la packing list, il ne se répartit pas.', v_fautes
      using errcode = '22023';
  end if;

  -- LA CONVERSION : chaque FOB est converti puis TRONQUÉ au franc, et le fret
  -- total de même. C'est la convention qui explique les totaux du dossier de
  -- référence : 21 086 EUR × 655,957 vaut 13 831 509 d'un bloc, la déclaration
  -- porte 13 831 504 — l'écart de treize troncatures. Le fret, 1 147 268,8, y
  -- figure pour 1 147 268.
  select jsonb_agg(jsonb_build_object('numero', n, 'designation', designation, 'position', hs_code,
                                      'fob', trunc(valeur_fob * v_d.taux_change), 'poids_brut', poids_brut) order by n),
         array_agg(id order by n), sum(poids_brut)
    into v_lignes, v_ids, v_poids
  from (select l.*, row_number() over (order by numero_ligne, created_at, id) n
        from app_e08c374bc4_codage_lignes l where dossier_id = p_dossier) q;
  if v_lignes is null then raise exception 'Aucune ligne de marchandise à liquider.' using errcode = '22023'; end if;

  -- Le dénominateur du fret est la somme des lignes : c'est la seule façon que
  -- le fret réparti retombe sur le fret total. L'écart avec l'en-tête est rendu
  -- à l'écran, et bloque la validation.
  v_res := app_e08c374bc4_liquider_declaration_noyau(
    v_lignes, trunc(v_d.fret_total * v_d.taux_change), v_d.assurance_total, v_poids, v_d.regime);

  v_res := v_res || jsonb_build_object('conversion', jsonb_build_object(
    'devise', v_d.devise, 'taux', v_d.taux_change, 'fret_devise', v_d.fret_total,
    'fob_devise', (select sum(valeur_fob) from app_e08c374bc4_codage_lignes where dossier_id = p_dossier),
    'poids_entete_kg', v_d.poids_brut_total, 'poids_lignes_kg', v_poids));

  delete from app_e08c374bc4_codage_liquidations where dossier_id = p_dossier;
  insert into app_e08c374bc4_codage_liquidations
    (dossier_id, ligne_id, fob, fret, assurance, caf, dd, rst, pcs, pua, pcc, tva, total_ligne)
  select p_dossier, v_ids[(l->>'numero')::int],
         (l->>'fob_fcfa')::numeric, (l->>'fret_fcfa')::numeric, (l->>'assurance_fcfa')::numeric, (l->>'caf_fcfa')::numeric,
         coalesce((t->>'DD')::numeric,0), coalesce((t->>'RST')::numeric,0), coalesce((t->>'PCS')::numeric,0),
         coalesce((t->>'PUA')::numeric,0), coalesce((t->>'PCC')::numeric,0), coalesce((t->>'TVA')::numeric,0),
         (select coalesce(sum(value::numeric),0) from jsonb_each_text(t))
  from jsonb_array_elements(v_res->'lignes') l
  cross join lateral (select jsonb_object_agg(x->>'code', x->'montant_fcfa') t from jsonb_array_elements(l->'taxes') x) y;

  update app_e08c374bc4_codage_dossiers
     set liquidation = v_res, liquide_le = now(),
         caf_total = (v_res#>>'{globaux,caf_total_fcfa}')::numeric,
         total_general = (v_res->>'total_a_payer_fcfa')::numeric
   where id = p_dossier;
  return v_res;
end $$;

-- ---------------------------------------------------------------------------
-- Valider, dupliquer
-- ---------------------------------------------------------------------------
create function app_e08c374bc4_codage_valider(p_dossier uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_d app_e08c374bc4_codage_dossiers;
  v_restantes integer;
  v_ecart numeric;
begin
  select * into v_d from app_e08c374bc4_codage_dossiers
   where id = p_dossier and user_id = auth.uid() for update;
  if v_d.id is null then raise exception 'Dossier introuvable.' using errcode = '42501'; end if;
  if v_d.statut = 'valide' then return; end if;
  if nullif(btrim(v_d.reference), '') is null then
    raise exception 'Donnez une référence au dossier avant de le valider.' using errcode = '22023';
  end if;
  select count(*) into v_restantes from app_e08c374bc4_codage_lignes
   where dossier_id = p_dossier and not (hs_code_valide_par_humain and code_en_base);
  if v_restantes > 0 then
    raise exception 'Il reste % ligne(s) à confirmer.', v_restantes using errcode = '22023';
  end if;
  if v_d.liquidation is null then
    raise exception 'Liquidez le dossier avant de le valider.' using errcode = '22023';
  end if;
  v_ecart := v_d.poids_brut_total - (v_d.liquidation#>>'{conversion,poids_lignes_kg}')::numeric;
  if abs(v_ecart) > 1 then
    raise exception 'Le poids brut de l''en-tête et la somme des lignes diffèrent de % kg. Corrigez l''un ou l''autre.', abs(v_ecart)
      using errcode = '22023';
  end if;
  update app_e08c374bc4_codage_dossiers set statut = 'valide', valide_le = now() where id = p_dossier;
end $$;

-- La copie reprend la saisie, jamais les confirmations : un nouveau dossier se
-- relit comme un nouveau dossier.
create function app_e08c374bc4_codage_dupliquer(p_dossier uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  insert into app_e08c374bc4_codage_dossiers
    (user_id, reference, expediteur, destinataire, poids_brut_total, nombre_colis, devise, taux_change,
     fret_total, assurance_total, regime, entete, copie_de)
  select user_id, btrim(coalesce(reference, '') || ' (copie)'), expediteur, destinataire, poids_brut_total,
         nombre_colis, devise, taux_change, fret_total, assurance_total, regime, entete, id
  from app_e08c374bc4_codage_dossiers where id = p_dossier and user_id = auth.uid()
  returning id into v_id;
  if v_id is null then raise exception 'Dossier introuvable.' using errcode = '42501'; end if;

  insert into app_e08c374bc4_codage_lignes
    (dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, hs_code,
     confiance, justification, justification_detaillee, proposition_ia)
  select v_id, row_number() over (order by numero_ligne, created_at, id), designation, quantite, valeur_fob,
         poids_brut, poids_net, origine, hs_code, confiance, justification, justification_detaillee, proposition_ia
  from app_e08c374bc4_codage_lignes where dossier_id = p_dossier;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Réservé à la fonction serveur
-- ---------------------------------------------------------------------------
-- Réserve avant d'appeler, sous verrou : trois lignes classées en parallèle qui
-- compteraient chacune de leur côté passeraient toutes sous le plafond.
create function app_e08c374bc4_codage_reserver(p_user uuid, p_dossier uuid, p_action text)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_p app_e08c374bc4_parametres_classification;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('codage:' || p_user::text, 0));
  select * into v_p from app_e08c374bc4_parametres_classification limit 1;
  if (select count(*) from app_e08c374bc4_codage_usage
       where user_id = p_user and action = p_action and aboutie and cree_le >= date_trunc('day', now()))
     >= (case p_action when 'extraire' then v_p.codage_extractions_par_jour else v_p.codage_lignes_par_jour end) then
    return null;
  end if;
  insert into app_e08c374bc4_codage_usage (user_id, dossier_id, action, modele)
  values (p_user, p_dossier, p_action, v_p.modele_codage) returning id into v_id;
  return v_id;
end $$;

-- L'extraction remplace les lignes d'un seul tenant : jamais un dossier à demi
-- écrit. Un champ que les documents ne donnent pas ne vide pas ce qui est saisi.
create function app_e08c374bc4_codage_inscrire(p_dossier uuid, p_entete jsonb, p_lignes jsonb, p_alertes jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer;
begin
  update app_e08c374bc4_codage_dossiers set
    reference        = coalesce(p_entete->>'reference', reference),
    expediteur       = coalesce(p_entete->>'expediteur', expediteur),
    destinataire     = coalesce(p_entete->>'destinataire', destinataire),
    poids_brut_total = coalesce((p_entete->>'poids_brut_total')::numeric, poids_brut_total),
    nombre_colis     = coalesce((p_entete->>'nombre_colis')::integer, nombre_colis),
    devise           = coalesce(p_entete->>'devise', devise),
    fret_total       = coalesce((p_entete->>'fret_total')::numeric, fret_total),
    assurance_total  = coalesce((p_entete->>'assurance_total')::numeric, assurance_total),
    alertes          = p_alertes
  where id = p_dossier;
  delete from app_e08c374bc4_codage_lignes where dossier_id = p_dossier;
  insert into app_e08c374bc4_codage_lignes
    (dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine)
  select p_dossier, n, l->>'designation', (l->>'quantite')::numeric, (l->>'valeur_fob')::numeric,
         (l->>'poids_brut')::numeric, (l->>'poids_net')::numeric, l->>'origine'
  from jsonb_array_elements(p_lignes) with ordinality as t(l, n);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------------
alter table app_e08c374bc4_codage_dossiers     enable row level security;
alter table app_e08c374bc4_codage_lignes       enable row level security;
alter table app_e08c374bc4_codage_documents    enable row level security;
alter table app_e08c374bc4_codage_liquidations enable row level security;
alter table app_e08c374bc4_codage_usage        enable row level security;

create policy codage_dossiers_lecture on app_e08c374bc4_codage_dossiers for select to authenticated
  using (user_id = (select auth.uid()) or (select app_e08c374bc4_is_admin()));
create policy codage_dossiers_ajout on app_e08c374bc4_codage_dossiers for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy codage_dossiers_modif on app_e08c374bc4_codage_dossiers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy codage_dossiers_retrait on app_e08c374bc4_codage_dossiers for delete to authenticated
  using (user_id = (select auth.uid()));

create policy codage_lignes_lecture on app_e08c374bc4_codage_lignes for select to authenticated
  using (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id));
create policy codage_lignes_ajout on app_e08c374bc4_codage_lignes for insert to authenticated
  with check (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id and d.user_id = (select auth.uid())));
create policy codage_lignes_modif on app_e08c374bc4_codage_lignes for update to authenticated
  using (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id and d.user_id = (select auth.uid())));
create policy codage_lignes_retrait on app_e08c374bc4_codage_lignes for delete to authenticated
  using (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id and d.user_id = (select auth.uid())));

create policy codage_documents_lecture on app_e08c374bc4_codage_documents for select to authenticated
  using (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id));
create policy codage_documents_ajout on app_e08c374bc4_codage_documents for insert to authenticated
  with check (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id and d.user_id = (select auth.uid())));
create policy codage_documents_retrait on app_e08c374bc4_codage_documents for delete to authenticated
  using (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id and d.user_id = (select auth.uid())));

create policy codage_liquidations_lecture on app_e08c374bc4_codage_liquidations for select to authenticated
  using (exists (select 1 from app_e08c374bc4_codage_dossiers d where d.id = dossier_id));
create policy codage_usage_lecture on app_e08c374bc4_codage_usage for select to authenticated
  using (user_id = (select auth.uid()) or (select app_e08c374bc4_is_admin()));

-- Colonne par colonne : ce qui n'est pas nommé ici ne s'écrit pas depuis un
-- navigateur — statut, liquidation, taux DD, libellé, proposition de l'IA.
revoke all on app_e08c374bc4_codage_dossiers, app_e08c374bc4_codage_lignes, app_e08c374bc4_codage_documents,
  app_e08c374bc4_codage_liquidations, app_e08c374bc4_codage_usage from anon, authenticated;
grant select on app_e08c374bc4_codage_dossiers, app_e08c374bc4_codage_lignes, app_e08c374bc4_codage_documents,
  app_e08c374bc4_codage_liquidations, app_e08c374bc4_codage_usage to authenticated;
grant delete on app_e08c374bc4_codage_dossiers, app_e08c374bc4_codage_lignes, app_e08c374bc4_codage_documents to authenticated;
grant insert (reference, expediteur, destinataire, poids_brut_total, nombre_colis, devise, taux_change, fret_total, assurance_total, regime, entete),
      update (reference, expediteur, destinataire, poids_brut_total, nombre_colis, devise, taux_change, fret_total, assurance_total, regime, entete)
  on app_e08c374bc4_codage_dossiers to authenticated;
grant insert (dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, hs_code, justification, justification_detaillee),
      update (numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, hs_code, justification, justification_detaillee, hs_code_valide_par_humain)
  on app_e08c374bc4_codage_lignes to authenticated;
grant insert (dossier_id, nom_fichier, storage_path, pages, type_document) on app_e08c374bc4_codage_documents to authenticated;
grant all on app_e08c374bc4_codage_dossiers, app_e08c374bc4_codage_lignes, app_e08c374bc4_codage_documents,
  app_e08c374bc4_codage_liquidations, app_e08c374bc4_codage_usage to service_role;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'app\_e08c374bc4\_codage\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
grant execute on function app_e08c374bc4_codage_liquider(uuid), app_e08c374bc4_codage_valider(uuid),
  app_e08c374bc4_codage_dupliquer(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Stockage : {utilisateur}/{dossier}/…
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app_e08c374bc4_codage_documents', 'app_e08c374bc4_codage_documents', false, 20971520,
        array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy codage_fichiers_lecture on storage.objects for select to authenticated
  using (bucket_id = 'app_e08c374bc4_codage_documents'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select app_e08c374bc4_is_admin())));
create policy codage_fichiers_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'app_e08c374bc4_codage_documents'
              and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Les pièces d'un dossier validé restent : elles sont la preuve du dossier.
create policy codage_fichiers_retrait on storage.objects for delete to authenticated
  using (bucket_id = 'app_e08c374bc4_codage_documents'
         and (storage.foldername(name))[1] = (select auth.uid())::text
         and not exists (select 1 from app_e08c374bc4_codage_dossiers d
                          where d.id::text = (storage.foldername(name))[2] and d.statut = 'valide'));

-- ---------------------------------------------------------------------------
-- Le droit d'accès à ses données (loi 2013-450) couvre aussi ces dossiers
-- ---------------------------------------------------------------------------
-- La fonction existante est enveloppée plutôt que recopiée : une copie
-- perdrait en silence la prochaine rubrique ajoutée à l'originale.
alter function app_e08c374bc4_exporter_mes_donnees() rename to app_e08c374bc4_exporter_mes_donnees_socle;
revoke all on function app_e08c374bc4_exporter_mes_donnees_socle() from public, anon, authenticated;
create function app_e08c374bc4_exporter_mes_donnees()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select app_e08c374bc4_exporter_mes_donnees_socle() || jsonb_build_object('etats_de_codage', coalesce((
    select jsonb_agg(to_jsonb(d) || jsonb_build_object(
      'lignes', (select coalesce(jsonb_agg(to_jsonb(l) order by l.numero_ligne), '[]') from app_e08c374bc4_codage_lignes l where l.dossier_id = d.id),
      'documents', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from app_e08c374bc4_codage_documents p where p.dossier_id = d.id)
    ) order by d.created_at)
    from app_e08c374bc4_codage_dossiers d where d.user_id = auth.uid()), '[]'::jsonb));
$$;
revoke all on function app_e08c374bc4_exporter_mes_donnees() from public, anon;
grant execute on function app_e08c374bc4_exporter_mes_donnees() to authenticated, service_role;
