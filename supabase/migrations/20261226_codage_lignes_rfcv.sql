-- État de codage : les lignes de la déclaration, et la mémoire des articles.
--
-- LA RÈGLE DU MÉTIER (dictée par le fondateur)
--
-- La ligne du RFCV commande. Deux lignes du RFCV restent deux lignes, même si
-- elles finissent sous un seul code. À l'intérieur d'une ligne, les articles de
-- même code et de même origine se regroupent ; un code ou une origine qui
-- diffère ÉCLATE la ligne : 1 devient 1.1, 1.2… et chaque sous-ligne se calcule
-- comme une ligne à part entière, avec ses propres valeurs.
--
-- Les lignes du RFCV sont celles de son RÉSUMÉ au SYDAM : le document liste les
-- articles un par un, le SYDAM réunit ceux de même code attesté, dans l'ordre
-- où les codes apparaissent. La fonction de lecture refait ce résumé.
--
-- Sans RFCV, les articles de même code et de même origine font une ligne.
--
-- Les articles restent dans `codage_lignes`, un par ligne de facture. Les
-- lignes de déclaration n'ont pas de table : elles se déduisent, donc changer
-- un code suffit à éclater ou à réunir. `src/lib/codage.ts` (grouper) applique
-- la même règle pour l'écran ; les deux doivent rester d'accord.
--
-- LA VALEUR DU RFCV EST DÉFINITIVE
--
-- Le RFCV est délivré par la DARRV, organe de la douane, qui peut redresser une
-- facture jugée trop basse. Le FOB d'une ligne est donc celui du RFCV, jamais
-- celui de la facture. Si la ligne est éclatée, chaque sous-ligne reprend la
-- valeur attestée de ses articles ; à défaut, les proportions de la facture. La
-- somme retombe exactement sur la valeur du RFCV.
--
-- Sans RFCV (faisabilité), le FOB vient de la facture. Seul l'EXW demande une
-- mise à FOB : les frais jusqu'à bord s'ajoutent à la valeur de chaque ligne.
-- La DARRV l'a souvent déjà faite : rien ne s'ajoute à une valeur du RFCV.
--
-- Le fret et l'assurance ATTESTÉS au RFCV sont définitifs eux aussi. Avant lui,
-- LE PLUS ÉLEVÉ L'EMPORTE : fret aérien de la facture ou de la LTA ; assurance
-- du fournisseur ou assurance locale.
--
-- LE POIDS NE SE RÉPARTIT JAMAIS DE LUI-MÊME. Celui d'une ligne est, dans l'ordre :
-- la somme de ses articles si tous en portent un ; celui saisi pour la ligne ;
-- celui du RFCV si la ligne n'est pas éclatée. Sinon il manque.

alter table app_e08c374bc4_codage_lignes
  add column ligne_rfcv integer check (ligne_rfcv > 0),
  -- La valeur attestée de l'article, quand le RFCV la donne.
  add column fob_rfcv numeric check (fob_rfcv >= 0);
alter table app_e08c374bc4_codage_dossiers
  -- Ce que le RFCV écrit, ligne par ligne : numero, hs_code, origine, valeur_fob…
  add column rfcv_lignes jsonb not null default '[]'::jsonb check (jsonb_typeof(rfcv_lignes) = 'array'),
  -- « rfcv|code|origine|articles » → { brut, net }, saisi par le déclarant. Un
  -- poids vaut pour les articles pesés : qu'un seul entre ou sorte, il se redemande.
  add column poids_lignes jsonb not null default '{}'::jsonb check (jsonb_typeof(poids_lignes) = 'object'),
  -- Ce que chaque pièce écrit. Dès qu'une source est connue, fret_total et
  -- assurance_total sont les montants RETENUS et ne se saisissent plus.
  -- En devise du dossier, sauf l'assurance locale, en XOF.
  add column frais_fob          numeric check (frais_fob >= 0),
  add column fret_facture       numeric check (fret_facture >= 0),
  add column fret_transport     numeric check (fret_transport >= 0),
  add column fret_rfcv          numeric check (fret_rfcv >= 0),
  add column assurance_facture  numeric check (assurance_facture >= 0),
  add column assurance_locale   numeric check (assurance_locale >= 0),
  add column assurance_rfcv     numeric check (assurance_rfcv >= 0);
-- Une rangée par ligne de déclaration ; ligne_id désigne son premier article.
alter table app_e08c374bc4_codage_liquidations add column numero text;

grant insert (ligne_rfcv), update (ligne_rfcv) on app_e08c374bc4_codage_lignes to authenticated;
grant insert (poids_lignes, rfcv_lignes, frais_fob, fret_facture, fret_transport, fret_rfcv, assurance_facture, assurance_locale, assurance_rfcv),
      update (poids_lignes, rfcv_lignes, frais_fob, fret_facture, fret_transport, fret_rfcv, assurance_facture, assurance_locale, assurance_rfcv)
  on app_e08c374bc4_codage_dossiers to authenticated;

-- ---------------------------------------------------------------------------
-- Les lignes de la déclaration
-- ---------------------------------------------------------------------------
create function app_e08c374bc4_codage_grouper(p_dossier uuid)
returns table (rang bigint, numero text, cle text, ligne_rfcv integer, hs_code text, origine text, designation text,
               articles uuid[], valeur_fob numeric, poids_brut numeric, poids_net numeric,
               fob_facture numeric, source_fob text)
language sql stable security definer set search_path = public, pg_temp as $$
  with a as (
    select l.*, upper(btrim(coalesce(l.origine, ''))) orig,
           row_number() over (order by l.numero_ligne, l.created_at, l.id) n
    from app_e08c374bc4_codage_lignes l where l.dossier_id = p_dossier
  ), g as (
    select a.ligne_rfcv rfcv, a.hs_code code, a.orig, min(a.n) premier, array_agg(a.id order by a.n) ids,
           (array_agg(a.designation order by a.n))[1] || case when count(*) > 1 then ' (+ ' || count(*) - 1 || ' article(s))' else '' end nom,
           case when bool_and(a.valeur_fob is not null) then sum(a.valeur_fob) end fob,
           case when bool_and(a.fob_rfcv is not null) then sum(a.fob_rfcv) end atteste,
           case when bool_and(a.poids_brut is not null) then sum(a.poids_brut) end brut,
           case when bool_and(a.poids_net is not null) then sum(a.poids_net) end net,
           coalesce(a.ligne_rfcv::text, '') || '|' || coalesce(a.hs_code, '') || '|' || a.orig
             || '|' || string_agg(a.numero_ligne::text, ',' order by a.numero_ligne, a.n) cle
    from a
    -- Un article sans code n'est encore le semblable de personne.
    group by a.ligne_rfcv, a.hs_code, a.orig, case when a.hs_code is null then a.id end
  ), r as (
    select g.*, count(*) over (partition by rfcv) soeurs,
           row_number() over (partition by rfcv order by premier) sous,
           row_number() over (order by rfcv nulls last, premier) rang
    from g
  ), p as (
    -- Ce qui partage la valeur d'une ligne éclatée.
    select r.*, case when bool_and(atteste is not null) over (partition by rfcv) then atteste else fob end part from r
  ), c as (
    -- Cumuls dans la ligne du RFCV et dans tout le dossier : arrondir le cumul
    -- plutôt que chaque part fait retomber la somme sur le total, au centime.
    select p.*,
           case when bool_and(part is not null) over (partition by rfcv) then sum(part) over (partition by rfcv) end total_ligne,
           sum(part) over (partition by rfcv order by rang) cumul_ligne,
           case when bool_and(fob is not null) over () then sum(fob) over () end total,
           sum(fob) over (order by rang) cumul
    from p
  )
  select r.rang,
         case when r.rfcv is null then r.rang::text when r.soeurs = 1 then r.rfcv::text else r.rfcv || '.' || r.sous end,
         r.cle, r.rfcv, r.code, nullif(r.orig, ''), r.nom, r.ids,
         case f.source
           when 'rfcv' then case
             -- Dans une autre devise, la valeur ne se compare ni ne se convertit ici.
             when x.l->>'devise' is distinct from d.devise then null
             when r.soeurs = 1 then f.rfcv
             when r.total_ligne = f.rfcv then r.part
             when r.total_ligne > 0 then round(f.rfcv * r.cumul_ligne / r.total_ligne, 2) - round(f.rfcv * (r.cumul_ligne - r.part) / r.total_ligne, 2) end
           when 'mise_a_fob' then case
             when d.frais_fob = 0 then r.fob
             when r.total > 0 then round((r.total + d.frais_fob) * r.cumul / r.total, 2) - round((r.total + d.frais_fob) * (r.cumul - r.fob) / r.total, 2) end
           else r.fob end,
         coalesce(r.brut, (d.poids_lignes#>>array[r.cle, 'brut'])::numeric,
                  case when r.rfcv is not null and r.soeurs = 1 then (x.l->>'poids_brut')::numeric end),
         coalesce(r.net, (d.poids_lignes#>>array[r.cle, 'net'])::numeric,
                  case when r.rfcv is not null and r.soeurs = 1 then (x.l->>'poids_net')::numeric end),
         r.fob, f.source
  from c r
  join app_e08c374bc4_codage_dossiers d on d.id = p_dossier
  left join lateral (select l from jsonb_array_elements(d.rfcv_lignes) l where l->>'numero' = r.rfcv::text limit 1) x on true
  cross join lateral (select (x.l->>'valeur_fob')::numeric rfcv,
    case when x.l->>'valeur_fob' is not null then 'rfcv' when upper(btrim(d.entete->>'nature_contrat')) = 'EXW' then 'mise_a_fob' else 'facture' end source) f
  order by r.rang
$$;

-- ---------------------------------------------------------------------------
-- Ce qui périme un calcul
-- ---------------------------------------------------------------------------
create or replace function app_e08c374bc4_codage_dossier_avant()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if old.statut = 'valide' then
      raise exception 'Ce dossier est validé : il se consulte, il ne se modifie plus. Dupliquez-le pour repartir de lui.'
        using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;

  -- Un poids saisi est un nombre positif, ou rien.
  if exists (select 1 from jsonb_each(new.poids_lignes) p, lateral jsonb_each(p.value) v
              -- « reparti » : calculé selon le FOB, à la demande du déclarant.
              where (v.key = 'reparti' and jsonb_typeof(v.value) <> 'boolean')
                 or v.key not in ('brut', 'net', 'reparti') or (v.key <> 'reparti' and jsonb_typeof(v.value) not in ('number', 'null'))
                 or (jsonb_typeof(v.value) = 'number' and v.value::text::numeric < 0)) then
    raise exception 'Poids de ligne illisible.' using errcode = '22023';
  end if;

  -- Ancrage légal BCEAO : ni saisi, ni demandé à une API de marché.
  if new.devise = 'EUR' then new.taux_change := 655.957;
  elsif new.devise in ('XOF', 'XAF') then new.taux_change := 1;
  elsif tg_op = 'UPDATE' and new.devise <> old.devise and new.taux_change is not distinct from old.taux_change then
    -- Garder le taux de l'ancienne devise serait un taux faux.
    new.taux_change := null;
  end if;

  -- Le RFCV se corrige à la main : une valeur mal lue ne doit pas rester définitive.
  if exists (select 1 from jsonb_array_elements(new.rfcv_lignes) l
              where jsonb_typeof(l) <> 'object' or coalesce(l->>'numero', '') !~ '^[1-9]\d{0,8}$'
                 or exists (select 1 from unnest(array['valeur_fob', 'poids_brut', 'poids_net']) k
                             where l ? k and jsonb_typeof(l->k) <> 'null' and (jsonb_typeof(l->k) <> 'number' or (l->>k)::numeric < 0)))
     or (select count(*) <> count(distinct l->>'numero') from jsonb_array_elements(new.rfcv_lignes) l) then
    raise exception 'Lignes du RFCV illisibles.' using errcode = '22023';
  end if;

  -- Le fret attesté au RFCV est définitif. Avant lui : par avion, le plus élevé de la facture et de la LTA. Autrement,
  -- celui payé au fournisseur, à défaut celui du transporteur. Un mode encore
  -- inconnu se traite comme l'avion : mieux vaut provisionner trop que trop peu.
  if num_nonnulls(new.fret_facture, new.fret_transport, new.fret_rfcv) > 0 then
    new.fret_total := coalesce(new.fret_rfcv,
      case when new.entete->>'transport_mode' in ('1', '2', '3', '5') then coalesce(new.fret_facture, new.fret_transport)
           else greatest(new.fret_facture, new.fret_transport) end);
  elsif tg_op = 'UPDATE' and num_nonnulls(old.fret_facture, old.fret_transport, old.fret_rfcv) > 0 then
    new.fret_total := null;
  end if;
  -- L'assurance locale est exigée même en CIF : la plus élevée l'emporte. Celle
  -- d'une facture se convertit pour être comparée ; sans taux, pas de réponse.
  if num_nonnulls(new.assurance_facture, new.assurance_locale, new.assurance_rfcv) > 0 then
    new.assurance_total := case
      when new.assurance_rfcv is not null then trunc(new.assurance_rfcv * new.taux_change)
      when new.taux_change is null and new.assurance_facture is not null then null
      else greatest(trunc(new.assurance_facture * new.taux_change), trunc(new.assurance_locale)) end;
  elsif tg_op = 'UPDATE' and num_nonnulls(old.assurance_facture, old.assurance_locale, old.assurance_rfcv) > 0 then
    new.assurance_total := null;
  end if;

  if tg_op = 'UPDATE' and new.liquidation is not null
     and (new.devise, new.taux_change, new.fret_total, new.assurance_total, new.regime, new.poids_brut_total, new.rfcv_lignes, new.poids_lignes,
          new.frais_fob, new.entete->>'nature_contrat')
         is distinct from
         (old.devise, old.taux_change, old.fret_total, old.assurance_total, old.regime, old.poids_brut_total, old.rfcv_lignes, old.poids_lignes,
          old.frais_fob, old.entete->>'nature_contrat') then
    new.liquidation := null; new.caf_total := null; new.total_general := null; new.liquide_le := null;
  end if;
  return new;
end $$;

create or replace function app_e08c374bc4_codage_ligne_apres()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_dossier uuid := coalesce(new.dossier_id, old.dossier_id);
begin
  if tg_op = 'UPDATE'
     and (new.hs_code, new.taux_dd, new.valeur_fob, new.poids_brut, new.numero_ligne, new.origine, new.ligne_rfcv)
         is not distinct from
         (old.hs_code, old.taux_dd, old.valeur_fob, old.poids_brut, old.numero_ligne, old.origine, old.ligne_rfcv) then
    return null;
  end if;
  update app_e08c374bc4_codage_dossiers
     set liquidation = null, caf_total = null, total_general = null, liquide_le = null
   where id = v_dossier and liquidation is not null;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Liquider : mêmes formules, une fois par ligne de déclaration
-- ---------------------------------------------------------------------------
create or replace function app_e08c374bc4_codage_liquider(p_dossier uuid)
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

  select string_agg(n::text, ', ' order by n) filter (where not code_en_base) into v_fautes from (
    select row_number() over (order by numero_ligne, created_at, id) n, code_en_base
    from app_e08c374bc4_codage_lignes where dossier_id = p_dossier) q;
  if v_fautes is not null then
    raise exception 'Code SH manquant ou absent de la base TEC — article(s) %.', v_fautes using errcode = '22023';
  end if;

  -- Dès qu'un RFCV fixe les lignes, un article sans ligne n'a pas de place.
  select string_agg(n::text, ', ' order by n) filter (where ligne_rfcv is null) into v_fautes from (
    select row_number() over (order by numero_ligne, created_at, id) n, ligne_rfcv
    from app_e08c374bc4_codage_lignes where dossier_id = p_dossier) q
  having count(ligne_rfcv) > 0;
  if v_fautes is not null then
    raise exception 'Indiquez la ligne du RFCV — article(s) %.', v_fautes using errcode = '22023';
  end if;

  if v_d.frais_fob is null and exists (select 1 from app_e08c374bc4_codage_grouper(p_dossier) where source_fob = 'mise_a_fob') then
    raise exception 'Facture en EXW : renseignez les frais de mise à FOB (0 s''ils sont nuls), ou déposez le RFCV.' using errcode = '22023';
  end if;

  select string_agg(numero, ', ' order by rang) into v_fautes
  from app_e08c374bc4_codage_grouper(p_dossier) where source_fob = 'rfcv' and valeur_fob is null;
  if v_fautes is not null then
    raise exception 'Valeur du RFCV à saisir en % — ligne(s) %.', v_d.devise, v_fautes using errcode = '22023';
  end if;

  select string_agg(numero, ', ' order by rang) into v_fautes
  from app_e08c374bc4_codage_grouper(p_dossier) where valeur_fob is null or coalesce(poids_brut, 0) <= 0;
  if v_fautes is not null then
    raise exception 'Valeur FOB ou poids brut manquant — ligne(s) %. Le poids se lit sur la packing list, il ne se répartit pas.', v_fautes
      using errcode = '22023';
  end if;

  -- LA CONVERSION : chaque FOB est converti puis TRONQUÉ au franc, et le fret
  -- total de même. C'est la convention qui explique les totaux du dossier de
  -- référence : 21 086 EUR × 655,957 vaut 13 831 509 d'un bloc, la déclaration
  -- porte 13 831 504 — l'écart de treize troncatures. Le fret, 1 147 268,8, y
  -- figure pour 1 147 268.
  select jsonb_agg(jsonb_build_object('numero', numero, 'designation', designation, 'position', hs_code,
                                      'fob', trunc(valeur_fob * v_d.taux_change), 'poids_brut', poids_brut) order by rang),
         array_agg(articles[1] order by rang), sum(poids_brut)
    into v_lignes, v_ids, v_poids
  from app_e08c374bc4_codage_grouper(p_dossier);
  if v_lignes is null then raise exception 'Aucune ligne de marchandise à liquider.' using errcode = '22023'; end if;

  -- Le dénominateur du fret est la somme des lignes : c'est la seule façon que
  -- le fret réparti retombe sur le fret total. L'écart avec l'en-tête est rendu
  -- à l'écran, et bloque la validation.
  v_res := app_e08c374bc4_liquider_declaration_noyau(
    v_lignes, trunc(v_d.fret_total * v_d.taux_change), v_d.assurance_total, v_poids, v_d.regime);

  v_res := v_res || jsonb_build_object('conversion', jsonb_build_object(
    'devise', v_d.devise, 'taux', v_d.taux_change, 'fret_devise', v_d.fret_total,
    'fob_devise', (select sum(valeur_fob) from app_e08c374bc4_codage_grouper(p_dossier)),
    'fob_facture', (select sum(valeur_fob) from app_e08c374bc4_codage_lignes where dossier_id = p_dossier),
    'poids_entete_kg', v_d.poids_brut_total, 'poids_lignes_kg', v_poids));

  delete from app_e08c374bc4_codage_liquidations where dossier_id = p_dossier;
  insert into app_e08c374bc4_codage_liquidations
    (dossier_id, ligne_id, numero, fob, fret, assurance, caf, dd, rst, pcs, pua, pcc, tva, total_ligne)
  select p_dossier, v_ids[rang], l->>'numero',
         (l->>'fob_fcfa')::numeric, (l->>'fret_fcfa')::numeric, (l->>'assurance_fcfa')::numeric, (l->>'caf_fcfa')::numeric,
         coalesce((t->>'DD')::numeric,0), coalesce((t->>'RST')::numeric,0), coalesce((t->>'PCS')::numeric,0),
         coalesce((t->>'PUA')::numeric,0), coalesce((t->>'PCC')::numeric,0), coalesce((t->>'TVA')::numeric,0),
         (select coalesce(sum(value::numeric),0) from jsonb_each_text(t))
  from jsonb_array_elements(v_res->'lignes') with ordinality z(l, rang)
  cross join lateral (select jsonb_object_agg(x->>'code', x->'montant_fcfa') t from jsonb_array_elements(l->'taxes') x) y;

  update app_e08c374bc4_codage_dossiers
     set liquidation = v_res, liquide_le = now(),
         caf_total = (v_res#>>'{globaux,caf_total_fcfa}')::numeric,
         total_general = (v_res->>'total_a_payer_fcfa')::numeric
   where id = p_dossier;
  return v_res;
end $$;

-- ---------------------------------------------------------------------------
-- Dupliquer et inscrire portent les nouvelles colonnes
-- ---------------------------------------------------------------------------
create or replace function app_e08c374bc4_codage_dupliquer(p_dossier uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  insert into app_e08c374bc4_codage_dossiers
    (user_id, reference, expediteur, destinataire, poids_brut_total, nombre_colis, devise, taux_change,
     fret_total, assurance_total, regime, entete, rfcv_lignes, poids_lignes,
     frais_fob, fret_facture, fret_transport, fret_rfcv, assurance_facture, assurance_locale, assurance_rfcv, copie_de)
  select user_id, btrim(coalesce(reference, '') || ' (copie)'), expediteur, destinataire, poids_brut_total,
         nombre_colis, devise, taux_change, fret_total, assurance_total, regime, entete, rfcv_lignes, poids_lignes,
         frais_fob, fret_facture, fret_transport, fret_rfcv, assurance_facture, assurance_locale, assurance_rfcv, id
  from app_e08c374bc4_codage_dossiers where id = p_dossier and user_id = auth.uid()
  returning id into v_id;
  if v_id is null then raise exception 'Dossier introuvable.' using errcode = '42501'; end if;

  insert into app_e08c374bc4_codage_lignes
    (dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, hs_code, ligne_rfcv, fob_rfcv,
     confiance, justification, justification_detaillee, proposition_ia)
  select v_id, row_number() over (order by numero_ligne, created_at, id), designation, quantite, valeur_fob,
         poids_brut, poids_net, origine, hs_code, ligne_rfcv, fob_rfcv, confiance, justification, justification_detaillee, proposition_ia
  from app_e08c374bc4_codage_lignes where dossier_id = p_dossier;
  return v_id;
end $$;

create or replace function app_e08c374bc4_codage_inscrire(p_dossier uuid, p_entete jsonb, p_lignes jsonb, p_alertes jsonb)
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
    -- Le taux lu au RFCV remplit un vide ; il ne remplace pas une saisie.
    taux_change      = case when p_entete->>'devise' is distinct from devise and p_entete->>'devise' is not null
                            then (p_entete->>'taux_change')::numeric else coalesce(taux_change, (p_entete->>'taux_change')::numeric) end,
    fret_total       = coalesce((p_entete->>'fret_total')::numeric, fret_total),
    assurance_total  = coalesce((p_entete->>'assurance_total')::numeric, assurance_total),
    -- Un RFCV retiré du dossier ne doit pas continuer à fixer ses lignes.
    rfcv_lignes      = coalesce(p_entete->'rfcv_lignes', rfcv_lignes),
    fret_rfcv        = case when p_entete ? 'rfcv_lignes' then (p_entete->>'fret_rfcv')::numeric else fret_rfcv end,
    assurance_rfcv   = case when p_entete ? 'rfcv_lignes' then (p_entete->>'assurance_rfcv')::numeric else assurance_rfcv end,
    -- Ce que les pièces ne disent pas a pu être saisi à la main : cela reste.
    frais_fob         = coalesce((p_entete->>'frais_fob')::numeric, frais_fob),
    fret_facture      = coalesce((p_entete->>'fret_facture')::numeric, fret_facture),
    fret_transport    = coalesce((p_entete->>'fret_transport')::numeric, fret_transport),
    assurance_facture = coalesce((p_entete->>'assurance_facture')::numeric, assurance_facture),
    assurance_locale  = coalesce((p_entete->>'assurance_locale')::numeric, assurance_locale),
    alertes          = p_alertes
  where id = p_dossier;
  delete from app_e08c374bc4_codage_lignes where dossier_id = p_dossier;
  insert into app_e08c374bc4_codage_lignes
    (dossier_id, numero_ligne, designation, quantite, valeur_fob, poids_brut, poids_net, origine, ligne_rfcv, fob_rfcv)
  select p_dossier, n, l->>'designation', (l->>'quantite')::numeric, (l->>'valeur_fob')::numeric,
         (l->>'poids_brut')::numeric, (l->>'poids_net')::numeric, l->>'origine', (l->>'ligne_rfcv')::integer, (l->>'fob_rfcv')::numeric
  from jsonb_array_elements(p_lignes) with ordinality as t(l, n);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- La mémoire des articles
-- ---------------------------------------------------------------------------
-- Trois façons de reconnaître un article, de la plus sûre à la moins sûre :
-- la même désignation, la même référence, la même désignation aux dimensions
-- près. Seules les LONGUEURS s'effacent : une puissance, une contenance ou un
-- grammage changent souvent le code.
create function app_e08c374bc4_codage_cles(p_designation text)
returns table (exacte text, reference text, voisine text)
language sql immutable set search_path = public, pg_temp as $$
  with m as (select btrim(regexp_replace(p_designation, '\s+', ' ', 'g')) t),
  r as (
    select t, case when length(split_part(t, ' ', 1)) >= 5 and split_part(t, ' ', 1) ~ '\d'
                    and split_part(t, ' ', 1) !~* '^\d+([.,]\d+)?((mm|cm|dm|m)?[x×*]\d+([.,]\d+)?)*(mm|cm|dm|m)?[,;.]?$'
                   then upper(rtrim(split_part(t, ' ', 1), ',;.:')) end ref from m
    -- Un nombre seul de sept chiffres ou plus est une référence, pas une cote.
  ), f as (
    select t, coalesce(ref, case when split_part(t, ' ', 1) ~ '^\d{7,}$' then split_part(t, ' ', 1) end) ref from r
  ), c as (
    select btrim(regexp_replace(lower(t), '[^[:alnum:]²³]+', ' ', 'g')) exacte, ref,
           btrim(regexp_replace(regexp_replace(
             lower(case when ref is null then t else substr(t, length(split_part(t, ' ', 1)) + 1) end),
             '(\m\d+([.,]\d+)?\s*(mm|cm|dm|m|pouces?)?\s*[x×*]\s*)+\d+([.,]\d+)?\s*((mm|cm|dm|m|pouces?)(?![[:alnum:]²³]))?|\m\d+([.,]\d+)?\s*(mm|cm|dm|m|pouces?)(?![[:alnum:]²³])', ' ', 'g'),
             '[^[:alnum:]²³]+', ' ', 'g')) voisine from f
  )
  select nullif(exacte, ''), ref, case when length(voisine) >= 6 and voisine ~ '[[:alpha:]]{3}' then voisine end from c
$$;

-- Reprend les codes déjà trouvés, sans appeler l'IA, et rend les articles qui
-- restent à classer : un seul par famille, les autres suivront au passage
-- suivant. Rien n'est jamais confirmé ici.
create function app_e08c374bc4_codage_reprendre(p_dossier uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer; v_reste jsonb;
begin
  if not exists (select 1 from app_e08c374bc4_codage_dossiers where id = p_dossier and user_id = auth.uid() and statut = 'brouillon') then
    raise exception 'Dossier introuvable ou déjà validé.' using errcode = '42501';
  end if;

  with cible as (
    select l.id, k.* from app_e08c374bc4_codage_lignes l, app_e08c374bc4_codage_cles(l.designation) k
    where l.dossier_id = p_dossier and not l.code_en_base
  ), source as (
    -- Ailleurs, seul un code CONFIRMÉ fait foi ; dans ce dossier, tout code du
    -- tarif sert à ses semblables.
    select l.id, l.hs_code, l.confiance, l.justification, l.justification_detaillee, l.proposition_ia, l.designation,
           l.hs_code_valide_par_humain sur, l.valide_le, d.reference dossier, l.dossier_id = p_dossier ici, k.exacte, k.reference, k.voisine
    from app_e08c374bc4_codage_dossiers d
    join app_e08c374bc4_codage_lignes l on l.dossier_id = d.id
    join app_e08c374bc4_tec_dd_reference t on t.code_hs = l.hs_code,
    app_e08c374bc4_codage_cles(l.designation) k
    where d.user_id = auth.uid() and l.code_en_base and (l.hs_code_valide_par_humain or l.dossier_id = p_dossier)
  ), candidat as (
    select c.id cible, s.*,
           case when s.exacte = c.exacte then 0 when s.reference = c.reference then 1 else 2 end + case when s.sur then 0 else 3 end niveau
    from cible c join source s on s.exacte = c.exacte or s.reference = c.reference or s.voisine = c.voisine
  ), retenu as (
    select distinct on (cible) * from (
      select *, min(niveau) over (partition by cible) meilleur from candidat) q
    where niveau = meilleur
    order by cible, valide_le desc nulls last, id
  ), unanime as (
    -- Un même article classé de deux façons ne dit pas laquelle reprendre.
    select r.* from retenu r
    where not exists (select 1 from candidat c where c.cible = r.cible and c.niveau = r.niveau and c.hs_code <> r.hs_code)
  )
  update app_e08c374bc4_codage_lignes l set
    hs_code = u.hs_code,
    confiance = case when u.niveau = 0 then 'haute'
                     when u.niveau = 3 then coalesce(u.confiance, 'moyenne')
                     when u.confiance = 'basse' and not u.sur then 'basse' else 'moyenne' end,
    justification = left(case when u.sur then 'Code déjà confirmé par vous' || coalesce(' (dossier ' || nullif(u.dossier, '') || ')', '')
                              else 'Même code qu''un article semblable de ce dossier' end
      || case u.niveau % 3 when 0 then '.' when 1 then ' pour la même référence : vérifiez que l''article n''a pas changé.'
              else ' pour « ' || left(u.designation, 80) || ' » : dimensions ou référence différentes, à vérifier.' end, 400),
    -- La justification d'un code que l'humain a corrigé porte sur l'autre code.
    justification_detaillee = case when u.proposition_ia is null or u.proposition_ia->>'code_hs' = u.hs_code then u.justification_detaillee end,
    proposition_ia = jsonb_build_object('code_hs', u.hs_code, 'modele', 'reprise', 'repris_de', u.id, 'propose_le', now())
  from unanime u where l.id = u.cible;
  get diagnostics v_n = row_count;

  select coalesce(jsonb_agg(id), '[]') into v_reste from (
    select distinct on (coalesce(k.voisine, k.exacte, l.id::text)) l.id
    from app_e08c374bc4_codage_lignes l, app_e08c374bc4_codage_cles(l.designation) k
    where l.dossier_id = p_dossier and not l.code_en_base
    order by coalesce(k.voisine, k.exacte, l.id::text), l.numero_ligne, l.id) q;
  return jsonb_build_object('repris', v_n, 'a_classer', v_reste);
end $$;

revoke all on function app_e08c374bc4_codage_grouper(uuid), app_e08c374bc4_codage_cles(text),
  app_e08c374bc4_codage_reprendre(uuid) from public, anon, authenticated;
grant execute on function app_e08c374bc4_codage_grouper(uuid), app_e08c374bc4_codage_cles(text),
  app_e08c374bc4_codage_reprendre(uuid) to service_role;
grant execute on function app_e08c374bc4_codage_reprendre(uuid) to authenticated;
