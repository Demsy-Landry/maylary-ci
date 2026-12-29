import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronUp, Copy, Download, FileText, Loader2, Lock, Plus, Printer, Search,
  Sparkles, Trash2, Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import NavDeclarant from '@/components/NavDeclarant';
import SiteFooter from '@/components/SiteFooter';
import FeuillesCodage from '@/components/FeuillesCodage';
import ChoixListe from '@/components/ChoixListe';
import { LienDocumentPrive } from '@/components/FichiersPrives';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { libellesPourDocument, useReferentiels } from '@/hooks/useReferentiels';
import { useReferencement } from '@/hooks/useReferencement';
import { tauxTva, taxesHorsTotal, taxesOrdonnees, taxesSpeciales } from '@/lib/declaration';
import { TEC_TABLE, supabase, type PositionTec } from '@/lib/supabase';
import {
  CODAGE_BUCKET, CODAGE_DOCUMENTS, CODAGE_DOSSIERS, CODAGE_LIGNES, COLONNES_LIGNES, DOCUMENTS_IMPRIMABLES, EXEMPTIONS_RPI, MENTION_CODAGE, TAXES_SPECIALES,
  PanneCodage, REPERAGE_MAX, RUBRIQUES_FORMULAIRE, appelerCodage, codeCorrige, designationGroupe, ecartsRfcv, estExw, estProvisoire, formerLots, grouper, lireNombre, manquesAuCalcul, repartirPoids, urgence, valeursRfcv,
  type DocumentCodage, type DocumentImprimable, type DossierCodage, type GroupeCodage, type LigneCodage, type Repere, type TaxeSpeciale,
} from '@/lib/codage';

const fcfa = (n: number) => Math.round(n).toLocaleString('fr-FR');
const nombre = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));
const TAILLE_MAX = 20 * 1024 * 1024;
const TYPES_ACCEPTES = ['application/pdf', 'image/jpeg', 'image/png'];
/** Trois lots à la fois : au-delà, le service de classement refuse. */
const EN_PARALLELE = 3;
const PAUSE_SATURATION = 20_000;
const ESSAIS_SATURATION = 6;
const LIMITE_TEC = 40;

/**
 * Un champ qui enregistre quand on le quitte.
 *
 * Il garde sa saisie tant qu'on y est, et reprend la valeur de la base sinon :
 * le classement qui se termine sur une ligne ne doit pas effacer ce que
 * quelqu'un est en train de taper sur une autre.
 */
function Champ({
  valeur, onValider, etiquette, numerique = false, long = false, lecture = false, className, placeholder,
}: {
  valeur: string | number | null;
  onValider: (v: string | number | null) => Promise<boolean>;
  etiquette: string;
  numerique?: boolean;
  long?: boolean;
  lecture?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const affichee = typeof valeur === 'number' ? nombre(valeur) : (valeur ?? '');
  const [saisie, setSaisie] = useState<string | null>(null);

  const quitter = async () => {
    if (saisie === null) return;
    if (saisie.trim() === affichee) return setSaisie(null);
    const v = numerique ? lireNombre(saisie) : saisie.trim() || null;
    if (v === undefined) return void toast.error(`${etiquette} : ce n’est pas un nombre valable.`);
    // En cas d'échec, la saisie reste à l'écran : la perdre serait pire.
    if (await onValider(v)) setSaisie(null);
  };

  const communs = {
    value: saisie ?? affichee,
    onBlur: quitter,
    readOnly: lecture,
    placeholder,
    'aria-label': etiquette,
    className: `${saisie !== null && numerique && lireNombre(saisie) === undefined ? 'border-destructive ' : ''}${className ?? ''}`,
  };
  return long ? (
    <Textarea {...communs} onChange={(e) => setSaisie(e.target.value)} rows={3} />
  ) : (
    <Input {...communs} onChange={(e) => setSaisie(e.target.value)} inputMode={numerique ? 'decimal' : undefined} />
  );
}

function Etiquette({ titre, children, className }: { titre: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{titre}</span>
      {children}
    </div>
  );
}

const enumerer = (numeros: string[], total: number, quoi: 'article' | 'ligne' = 'article') =>
  numeros.length === total
    ? quoi === 'ligne' ? 'toutes les lignes' : 'tous les articles'
    : numeros.length > 12 ? `${numeros.length} ${quoi}s` : `${quoi}(s) ${numeros.join(', ')}`;

function BadgeConfiance({ ligne }: { ligne: LigneCodage }) {
  if (!ligne.proposition_ia) return <Badge variant="outline">{ligne.hs_code ? 'Saisie manuelle' : 'Pas encore classé'}</Badge>;
  if (codeCorrige(ligne)) return <Badge variant="outline">Code modifié</Badge>;
  const c = ligne.confiance;
  return (
    <Badge
      variant="outline"
      className={
        c === 'haute' ? '' : c === 'moyenne' ? 'border-amber-500 bg-amber-500/15' : 'border-destructive bg-destructive/10 text-destructive'
      }
    >
      Confiance {c ?? 'inconnue'}
    </Badge>
  );
}

/** Chercher un code dans le tarif, par libellé ou par chiffres. */
function RechercheTec({ ligne, onChoisir, onFermer }: { ligne: LigneCodage; onChoisir: (code: string) => void; onFermer: () => void }) {
  const [q, setQ] = useState('');
  const [resultats, setResultats] = useState<PositionTec[] | null>(null);
  useEffect(() => {
    const net = q.trim().replace(/[%_\\]/g, ' ').trim();
    if (net.length < 2) return setResultats(null);
    let perime = false;
    const t = setTimeout(async () => {
      const parCode = /^[\d.\s]+$/.test(net);
      const chiffres = net.replace(/\D/g, '');
      const motif = [chiffres.slice(0, 4), chiffres.slice(4, 6), chiffres.slice(6, 8), chiffres.slice(8, 10)].filter(Boolean).join('.');
      // La recherche par mots est celle du Déclarant : accents, synonymes, tri.
      const { data, error } = parCode
        ? await supabase.from(TEC_TABLE).select('code_hs, designation, unite_us, taux_dd, categorie, statut')
            .like('code_hs', `${motif}%`).order('code_hs').limit(LIMITE_TEC)
        : await supabase.rpc('app_e08c374bc4_tec_chercher', { p_texte: net, p_limite: LIMITE_TEC });
      if (perime) return;
      if (error) toast.error('Le tarif n’a pas pu être consulté.');
      setResultats((data as PositionTec[]) ?? []);
    }, 300);
    return () => {
      perime = true;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Chercher au tarif</DialogTitle>
          <DialogDescription>{ligne.designation}</DialogDescription>
        </DialogHeader>
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mot du libellé, ou début du code" aria-label="Recherche au tarif" />
        {resultats?.length === 0 && <p className="text-sm text-muted-foreground">Aucune position ne correspond.</p>}
        <ul className="divide-y">
          {resultats?.map((p) => (
            <li key={p.code_hs}>
              <button type="button" onClick={() => onChoisir(p.code_hs)} className="flex w-full gap-3 px-1 py-2 text-left text-sm hover:bg-muted">
                <span className="shrink-0 font-semibold tabular-nums">{p.code_hs}</span>
                <span className="min-w-0 flex-1">{p.designation}</span>
                <span className="shrink-0 tabular-nums">{p.taux_dd} %</span>
              </button>
            </li>
          ))}
        </ul>
        {resultats?.length === LIMITE_TEC && <p className="text-xs text-muted-foreground">Les {LIMITE_TEC} premières positions : précisez la recherche.</p>}
      </DialogContent>
    </Dialog>
  );
}

const TITRES_MANQUES = {
  taux_change: (devise: string) => `Taux douanier : 1 ${devise} en XOF`,
  frais_fob: (devise: string) => `Frais de mise à FOB (${devise})`,
  fret_total: (devise: string) => `Fret total (${devise})`,
  assurance_total: () => 'Assurance totale (XOF)',
};

export default function DeclarantCodageDossier() {
  const { id = '' } = useParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const ref = useReferentiels();
  useReferencement({ titre: 'Dossier de codage', description: 'Votre dossier de codage.', horsIndex: true });

  const [d, setD] = useState<DossierCodage | null>(null);
  const [introuvable, setIntrouvable] = useState(false);
  const [lignes, setLignes] = useState<LigneCodage[]>([]);
  const [docs, setDocs] = useState<DocumentCodage[]>([]);
  const [choix, setChoix] = useState<Set<DocumentImprimable>>(new Set(['etat']));
  const [refus, setRefus] = useState<{ pour: string; message: string } | null>(null);
  const [arret, setArret] = useState<string | null>(null);
  const [survol, setSurvol] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [enClassement, setEnClassement] = useState<Set<string>>(new Set());
  const [echecs, setEchecs] = useState<Record<string, string>>({});
  const [ouvertes, setOuvertes] = useState<Set<string>>(new Set());
  const [prioritaires, setPrioritaires] = useState(false);
  const [recherche, setRecherche] = useState<LigneCodage | null>(null);
  const fichiers = useRef<HTMLInputElement>(null);
  const casesLues = useRef<Record<string, string>>({});
  const rfcvLu = useRef<DossierCodage['rfcv_lignes']>([]);
  const poidsLus = useRef<DossierCodage['poids_lignes']>({});
  const fileCases = useRef<Promise<unknown>>(Promise.resolve());
  const [taxes, setTaxes] = useState<TaxeSpeciale[]>([]);
  useEffect(() => {
    void supabase.from(TAXES_SPECIALES).select('code, libelle, mode, note').then(({ data }) => setTaxes((data ?? []) as TaxeSpeciale[]));
  }, []);
  const moi = user?.id;

  const charger = useCallback(async () => {
    if (!moi) return null;
    const [a, b, c] = await Promise.all([
      supabase.from(CODAGE_DOSSIERS).select('*').eq('id', id).eq('user_id', moi).maybeSingle(),
      supabase.from(CODAGE_LIGNES).select(COLONNES_LIGNES).eq('dossier_id', id)
        .order('numero_ligne').order('created_at').order('id'),
      supabase.from(CODAGE_DOCUMENTS).select('id, nom_fichier, storage_path, pages, type_document').eq('dossier_id', id).order('created_at'),
    ]);
    if (a.error || b.error || c.error) {
      toast.error('Le dossier n’a pas pu être chargé. Vérifiez votre connexion.');
      return null;
    }
    if (!a.data) {
      setIntrouvable(true);
      return null;
    }
    const lues = b.data as unknown as LigneCodage[];
    setD(a.data as DossierCodage);
    casesLues.current = (a.data as DossierCodage).entete ?? {};
    poidsLus.current = (a.data as DossierCodage).poids_lignes ?? {};
    rfcvLu.current = (a.data as DossierCodage).rfcv_lignes ?? [];
    setLignes(lues);
    setDocs(c.data as DocumentCodage[]);
    return { dossier: a.data as DossierCodage, lignes: lues };
  }, [id, moi]);

  useEffect(() => {
    void charger();
  }, [charger]);

  // Fermer l'onglet au milieu d'un classement laisse des articles sans code.
  useEffect(() => {
    if (!occupe) return;
    const retenir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', retenir);
    return () => window.removeEventListener('beforeunload', retenir);
  }, [occupe]);

  const lecture = d?.statut === 'valide';

  /**
   * Le calcul suit les données, sans bouton : dès que rien ne manque, et de
   * nouveau après chaque correction. Un refus de la base ne se retente que si
   * une donnée change ou si on le demande.
   */
  const groupes = useMemo(() => (d ? grouper(d, lignes) : []), [d, lignes]);
  const manques = useMemo(() => (d ? manquesAuCalcul(d, lignes) : null), [d, lignes]);
  const complet = !!manques && lignes.length > 0 && !manques.champs.length && !manques.codes.length && !manques.valeurs.length && !manques.rfcv.length && !manques.poids.length && !manques.nets.length && !manques.rattachements.length;
  const donnees = useMemo(
    () => JSON.stringify([
      d?.devise, d?.taux_change, d?.fret_total, d?.assurance_total, d?.regime, d?.poids_brut_total, d?.poids_lignes, d?.rfcv_lignes,
      d?.frais_fob, d?.entete?.nature_contrat,
      d?.rpi_exemption, lignes.map((l) => [l.id, l.numero_ligne, l.hs_code, l.valeur_fob, l.poids_brut, l.poids_net, l.origine, l.ligne_rfcv, l.taxes_tec, l.taux_speciaux]),
    ]),
    [d, lignes],
  );
  const aCalculer = complet && !lecture && !d?.liquidation && !occupe && refus?.pour !== donnees;
  useEffect(() => {
    if (!aCalculer) return;
    let perime = false;
    const t = setTimeout(async () => {
      const { error } = await supabase.rpc('app_e08c374bc4_codage_liquider', { p_dossier: id });
      const { data } = error
        ? { data: null }
        : await supabase.from(CODAGE_DOSSIERS).select('liquidation, caf_total, total_general').eq('id', id).single();
      // Une donnée a changé entre-temps : ce résultat n'est plus le bon.
      if (perime) return;
      if (data?.liquidation) setD((x) => x && { ...x, ...(data as Pick<DossierCodage, 'liquidation' | 'caf_total' | 'total_general'>) });
      else setRefus({ pour: donnees, message: error?.message || 'Le calcul n’a pas abouti.' });
    }, 400);
    return () => {
      perime = true;
      clearTimeout(t);
    };
  }, [aCalculer, donnees, id]);

  const enregistrerDossier = async (champs: Partial<DossierCodage>) => {
    const { data, error } = await supabase.from(CODAGE_DOSSIERS).update(champs).eq('id', id).select('*').single();
    if (error) {
      toast.error(error.message || 'L’enregistrement a échoué.');
      return false;
    }
    setD(data as DossierCodage);
    poidsLus.current = (data as DossierCodage).poids_lignes ?? {};
    rfcvLu.current = (data as DossierCodage).rfcv_lignes ?? [];
    return true;
  };

  /**
   * Toutes les cases du formulaire vivent dans une seule colonne : envoyées de
   * front, deux saisies rapides s'effaceraient l'une l'autre. Elles se suivent.
   */
  const enregistrerCase = (cle: string, valeur: string) => {
    const suite = fileCases.current.then(async () => {
      const entete = { ...casesLues.current, [cle]: valeur };
      const ok = await enregistrerDossier({ entete });
      if (ok) casesLues.current = entete;
      return ok;
    });
    fileCases.current = suite.catch(() => false);
    return suite;
  };

  const enregistrerLigne = async (ligne: LigneCodage, champs: Partial<LigneCodage>) => {
    const { data, error } = await supabase.from(CODAGE_LIGNES).update(champs).eq('id', ligne.id).select(COLONNES_LIGNES).single();
    if (error) {
      toast.error(error.message || 'L’enregistrement a échoué.');
      return false;
    }
    const apres = data as unknown as LigneCodage;
    setLignes((l) => l.map((x) => (x.id === ligne.id ? apres : x)));
    // La base annule la liquidation quand une donnée qui y entre change.
    if (['hs_code', 'valeur_fob', 'poids_brut', 'poids_net', 'origine', 'ligne_rfcv', 'taux_speciaux'].some((c) => c in champs)) {
      setD((x) => x && { ...x, liquidation: null, caf_total: null, total_general: null });
    }
    return true;
  };

  /** Le poids d'une ligne entière, quand la packing list ne le donne pas par article. */
  const enregistrerPoids = (g: GroupeCodage, quoi: 'brut' | 'net', v: number | null) => {
    const suite = fileCases.current.then(() => {
      const poids = { ...poidsLus.current, [g.cle]: { ...poidsLus.current[g.cle], [quoi]: v, ...(quoi === 'brut' && { reparti: false }) } };
      return enregistrerDossier({ poids_lignes: poids });
    });
    fileCases.current = suite.catch(() => false);
    return suite;
  };

  /** Le taux d'une taxe spéciale, pour toute la ligne. Vidé : celui du tarif revient. */
  const enregistrerSpeciale = async (g: GroupeCodage, code: string, v: number | null) => {
    for (const l of g.articles) {
      const { [code]: _, ...autres } = l.taux_speciaux ?? {};
      if (!(await enregistrerLigne(l, { taux_speciaux: v === null ? autres : { ...autres, [code]: v } }))) return false;
    }
    return true;
  };

  /** Seulement à la demande : les pièces ne donnent que le poids total. */
  const repartirLePoids = (poids: DossierCodage['poids_lignes']) => {
    const suite = fileCases.current.then(() => enregistrerDossier({ poids_lignes: { ...poidsLus.current, ...poids } }));
    fileCases.current = suite.catch(() => false);
    return suite;
  };

  /** La valeur du RFCV, saisie ou corrigée : elle est alors dans la devise du dossier. */
  const enregistrerValeurRfcv = (numero: number, valeur_fob: number | null, devise: string) => {
    const suite = fileCases.current.then(() => {
      const vide = { numero, hs_code: null, origine: null, poids_brut: null, poids_net: null };
      const ancienne = rfcvLu.current.find((r) => r.numero === numero);
      return enregistrerDossier({
        rfcv_lignes: [...rfcvLu.current.filter((r) => r.numero !== numero), { ...vide, ...ancienne, valeur_fob, devise }].sort((a, b) => a.numero - b.numero),
      });
    });
    fileCases.current = suite.catch(() => false);
    return suite;
  };

  /** Confirmer une ligne, c'est confirmer le code de chacun de ses articles. */
  const confirmerGroupe = async (g: GroupeCodage) => {
    const restants = g.articles.filter((l) => !l.hs_code_valide_par_humain);
    if (restants.length > 1 && !window.confirm(`Confirmer le code ${g.hs_code} pour ces ${restants.length} articles ?\n\n${restants.slice(0, 15).map((l) => `• ${l.designation}`).join('\n')}${restants.length > 15 ? `\n… et ${restants.length - 15} autres` : ''}`)) return;
    const { data, error } = await supabase
      .from(CODAGE_LIGNES)
      .update({ hs_code_valide_par_humain: true })
      .in('id', restants.map((l) => l.id))
      // Un code changé entre-temps ailleurs n'est pas celui qu'on confirme.
      .eq('hs_code', g.hs_code!)
      .select(COLONNES_LIGNES);
    if (error) return void toast.error(error.message || 'La confirmation a échoué.');
    const lues = new Map((data as unknown as LigneCodage[]).map((l) => [l.id, l]));
    setLignes((x) => x.map((y) => lues.get(y.id) ?? y));
  };

  // ---------- Pièces ----------
  /** Déposer suffit : la lecture, le classement et le calcul s'enchaînent. */
  const deposer = async (liste: FileList | null) => {
    if (!liste?.length || !moi || occupe) return;
    const { PAGES_MAX, enImages } = await import('@/lib/pdf-en-images').catch(() => ({ PAGES_MAX: 0, enImages: null }));
    if (!enImages) return void toast.error('Le lecteur de documents n’a pas pu se charger. Rechargez la page.');
    let recus = 0;
    for (const f of Array.from(liste)) {
      setOccupe(`Dépôt de ${f.name}…`);
      const deposes: string[] = [];
      try {
        if (!TYPES_ACCEPTES.includes(f.type)) throw new Error(`« ${f.name} » : seuls les PDF, JPEG et PNG sont acceptés.`);
        if (f.size > TAILLE_MAX) throw new Error(`« ${f.name} » dépasse 20 Mo.`);
        const images = await enImages(f);
        const racine = `${moi}/${id}/${crypto.randomUUID()}`;
        const envoyer = async (chemin: string, corps: Blob, type: string) => {
          const { error } = await supabase.storage.from(CODAGE_BUCKET).upload(chemin, corps, { contentType: type });
          if (error) throw new Error(`« ${f.name} » n’a pas pu être envoyé.`);
          deposes.push(chemin);
          return chemin;
        };
        const extension = f.type === 'application/pdf' ? 'pdf' : f.type === 'image/png' ? 'png' : 'jpg';
        const source = await envoyer(`${racine}/original.${extension}`, f, f.type);
        const pages: string[] = [];
        for (const [i, image] of images.entries()) pages.push(await envoyer(`${racine}/page-${i + 1}.jpg`, image, 'image/jpeg'));
        const { error } = await supabase
          .from(CODAGE_DOCUMENTS)
          .insert({ dossier_id: id, nom_fichier: f.name, storage_path: source, pages, type_document: 'autre' });
        if (error) throw new Error(`« ${f.name} » n’a pas pu être rattaché au dossier.`);
        recus += 1;
      } catch (e) {
        if (deposes.length) await supabase.storage.from(CODAGE_BUCKET).remove(deposes);
        toast.error((e as Error).message || `« ${f.name} » n’a pas pu être lu (${PAGES_MAX} pages au plus).`);
      }
    }
    setOccupe(null);
    if (fichiers.current) fichiers.current.value = '';
    await charger();
    // Une pièce refusée fausserait la lecture : on laisse la redéposer d'abord.
    if (recus === liste.length || (recus > 0 && window.confirm('Un fichier n’a pas pu être déposé. Lire le dossier sans lui ?'))) await traiter();
  };

  const retirer = async (doc: DocumentCodage) => {
    if (!window.confirm(`Retirer « ${doc.nom_fichier} » du dossier ?`)) return;
    const { error } = await supabase.from(CODAGE_DOCUMENTS).delete().eq('id', doc.id);
    if (error) return void toast.error('La pièce n’a pas pu être retirée.');
    setDocs((l) => l.filter((x) => x.id !== doc.id));
    await supabase.storage.from(CODAGE_BUCKET).remove([...new Set([doc.storage_path, ...doc.pages])]);
  };

  // ---------- Lecture et classement ----------
  /**
   * `seul` : on demande un nouvel avis sur CET article. Sinon les codes déjà
   * trouvés sont repris d'abord, et l'IA ne reçoit qu'un article par famille.
   */
  const classer = async (aClasser: LigneCodage[], tout = false, seul = false) => {
    const etape = tout ? 'Étape 2 sur 2. ' : '';
    let ids = aClasser.map((l) => l.id);
    let repris = 0;
    const reprendre = async () => {
      const { data, error } = await supabase.rpc('app_e08c374bc4_codage_reprendre', { p_dossier: id });
      if (error) return null;
      repris += (data as { repris: number }).repris;
      return (data as { a_classer: string[] }).a_classer;
    };
    if (!seul) {
      setOccupe(`${etape}Recherche des articles déjà codés…`);
      // Sans la mémoire, on classe tout : plus cher, mais jamais bloquant.
      const restants = await reprendre();
      if (restants) ids = ids.filter((x) => restants.includes(x));
      if (repris) await charger();
    }
    let faits = 0;
    let stop = false;
    setArret(null);
    setEchecs((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !ids.includes(k))));

    const echouer = (cibles: string[], e: unknown) => {
      if (e instanceof PanneCodage && e.arret) {
        stop = true;
        setArret(e.message);
      } else setEchecs((x) => ({ ...x, ...Object.fromEntries(cibles.map((c) => [c, (e as Error).message])) }));
    };
    const enCours = (cibles: string[], oui: boolean) =>
      setEnClassement((s) => new Set(oui ? [...s, ...cibles] : [...s].filter((x) => !cibles.includes(x))));
    const relire = async (cibles: string[]) => {
      const { data } = await supabase.from(CODAGE_LIGNES).select(COLONNES_LIGNES).in('id', cibles);
      const lues = new Map(((data ?? []) as unknown as LigneCodage[]).map((l) => [l.id, l]));
      setLignes((x) => x.map((y) => lues.get(y.id) ?? y));
    };

    // Service saturé : on patiente et on reprend, au lieu de perdre le lot.
    const patiemment = async <T,>(corps: Parameters<typeof appelerCodage>[0]): Promise<T> => {
      for (let essai = 1; ; essai += 1) {
        try {
          return await appelerCodage<T>(corps);
        } catch (e) {
          if (!(e instanceof PanneCodage && e.attendre) || stop) throw e;
          if (essai === ESSAIS_SATURATION) throw new PanneCodage(e.message, true, false);
          setOccupe(`${etape}Service saturé, reprise automatique dans quelques secondes…`);
          await new Promise((r) => setTimeout(r, PAUSE_SATURATION));
        }
      }
    };

    if (ids.length === 1) {
      setOccupe('Classement de l’article…');
      enCours(ids, true);
      await appelerCodage({ action: 'classer', ligne_id: ids[0] }).catch((e) => echouer(ids, e));
      enCours(ids, false);
    } else if (ids.length) {
      // D'abord où chercher dans le tarif, puis les articles voisins ensemble.
      const reperes: Repere[] = [];
      for (let i = 0; i < ids.length && !stop; i += REPERAGE_MAX) {
        const tranche = ids.slice(i, i + REPERAGE_MAX);
        setOccupe(`${etape}Repérage au tarif : ${i} article(s) sur ${ids.length}…`);
        try {
          const rendu = await patiemment<{ reperes: Repere[] }>({ action: 'reperer', dossier_id: id, lignes: tranche });
          reperes.push(...rendu.reperes);
          const oublies = tranche.filter((x) => !rendu.reperes.some((y) => y.id === x));
          if (oublies.length) echouer(oublies, new Error('Aucune position repérée. Précisez la désignation, puis relancez.'));
        } catch (e) {
          echouer(tranche, e);
        }
      }
      const file = formerLots(reperes);
      const suivre = () => setOccupe(`${etape}Classement : ${faits} article(s) sur ${reperes.length}…`);
      if (file.length && !stop) suivre();
      const ouvrier = async () => {
        for (let lot = file.shift(); lot && !stop; lot = file.shift()) {
          const cibles = lot.map((l) => l.id);
          enCours(cibles, true);
          try {
            const { classees } = await patiemment<{ classees: string[] }>({ action: 'classer_lot', dossier_id: id, lignes: lot });
            const oublies = cibles.filter((x) => !classees.includes(x));
            if (oublies.length) echouer(oublies, new Error('Cet article n’a pas été classé. Relancez-le.'));
            await relire(cibles);
            faits += lot.length;
          } catch (e) {
            // Trop long pour une réponse : le même lot en deux moitiés passe.
            if (lot.length > 4 && !(e instanceof PanneCodage && e.arret)) {
              const milieu = Math.ceil(lot.length / 2);
              file.push(lot.slice(0, milieu), lot.slice(milieu));
            } else echouer(cibles, e);
          }
          enCours(cibles, false);
          if (!stop) suivre();
        }
      };
      await Promise.all(Array.from({ length: EN_PARALLELE }, ouvrier));
    }
    // Les semblables de ce qui vient d'être classé suivent, sans nouvel appel.
    if (!seul && ids.length) await reprendre();
    await charger();
    setOccupe(null);
    if (repris) toast.success(`${repris} article(s) codé(s) sans appeler l’IA, d’après des articles déjà trouvés.`);
  };

  const traiter = async () => {
    if (lignes.length && !window.confirm('Relire tous les documents ? Les codes déjà trouvés sont gardés pour les mêmes articles ; vos autres corrections seront remplacées.')) return;
    setOccupe('Étape 1 sur 2. Lecture des documents… une à deux minutes.');
    try {
      await appelerCodage({ action: 'extraire', dossier_id: id });
    } catch (e) {
      toast.error((e as Error).message);
      setOccupe(null);
      await charger();
      return;
    }
    const apres = await charger();
    if (!apres?.lignes.length) return setOccupe(null);
    const restants = apres.lignes.filter((l) => !l.code_en_base);
    if (restants.length) await classer(restants, true);
    else setOccupe(null);
  };

  const ajouter = async () => {
    const { data, error } = await supabase
      .from(CODAGE_LIGNES)
      .insert({ dossier_id: id, numero_ligne: Math.max(0, ...lignes.map((l) => l.numero_ligne)) + 1, designation: 'Nouvel article' })
      .select('id')
      .single();
    if (error) return void toast.error('La ligne n’a pas pu être ajoutée.');
    setOuvertes((s) => new Set(s).add(data.id));
    await charger();
  };

  const supprimerLigne = async (l: LigneCodage) => {
    if (!window.confirm(`Supprimer l’article « ${l.designation} » ?`)) return;
    const { error } = await supabase.from(CODAGE_LIGNES).delete().eq('id', l.id);
    if (error) return void toast.error('La ligne n’a pas pu être supprimée.');
    await charger();
  };

  // ---------- Liquidation, validation, fiche ----------
  const construire = async (dossier: DossierCodage, articles: LigneCodage[], documents: ReadonlySet<DocumentImprimable>) => {
    const { construireImpression, nomImpression } = await import('@/lib/codage-pdf');
    return {
      pdf: construireImpression(dossier, articles, documents, libellesPourDocument(ref)),
      nom: nomImpression(dossier.reference, documents),
    };
  };

  const telecharger = async () => {
    if (!d) return;
    try {
      const { pdf, nom } = await construire(d, lignes, aImprimer);
      pdf.save(nom);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const imprimer = async () => {
    if (!d) return;
    const onglet = window.open('', '_blank');
    try {
      const { envoyerImpression } = await import('@/lib/codage-pdf');
      const { pdf, nom } = await construire(d, lignes, aImprimer);
      envoyerImpression(onglet, pdf, nom);
    } catch (e) {
      onglet?.close();
      toast.error((e as Error).message);
    }
  };

  const archiverFiche = async (dossier: DossierCodage, articles: LigneCodage[]) => {
    try {
      const { pdf, nom } = await construire(dossier, articles, new Set(['etat', 'droits', 'justifications']));
      const chemin = `${moi}/${id}/${crypto.randomUUID()}/fiche.pdf`;
      const envoi = await supabase.storage.from(CODAGE_BUCKET).upload(chemin, pdf.output('blob'), { contentType: 'application/pdf' });
      if (envoi.error) throw envoi.error;
      const { error } = await supabase
        .from(CODAGE_DOCUMENTS)
        .insert({ dossier_id: id, nom_fichier: nom, storage_path: chemin, pages: [], type_document: 'fiche' });
      if (error) throw error;
      await charger();
    } catch {
      toast.error('Le dossier est validé, mais la fiche n’a pas pu être archivée. Réessayez avec « Archiver la fiche ».');
    }
  };

  const valider = async () => {
    if (!window.confirm('Valider fige le dossier : il ne se modifiera plus. Vous confirmez avoir contrôlé chaque code ?')) return;
    setOccupe('Validation…');
    const { error } = await supabase.rpc('app_e08c374bc4_codage_valider', { p_dossier: id });
    const apres = await charger();
    setOccupe(null);
    if (error) return void toast.error(error.message);
    if (!apres) return;
    toast.success('Dossier validé.');
    await archiverFiche(apres.dossier, apres.lignes);
  };

  const dupliquer = async () => {
    const { data, error } = await supabase.rpc('app_e08c374bc4_codage_dupliquer', { p_dossier: id });
    if (error) return void toast.error('La copie a échoué.');
    toast.success('Dossier dupliqué. Chaque code est à confirmer de nouveau.');
    navigate(`/declarant/codage/${data}`);
  };

  const affichees = useMemo(() => {
    const numerotees = lignes.map((ligne, i) => ({ ligne, n: i + 1 }));
    return prioritaires ? numerotees.sort((a, b) => urgence(a.ligne) - urgence(b.ligne) || a.n - b.n) : numerotees;
  }, [lignes, prioritaires]);

  const cadre = (contenu: React.ReactNode) => (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <NavDeclarant />
      <main className="entree-page mx-auto max-w-screen-xl px-4 py-8 sm:px-6">{contenu}</main>
      <SiteFooter />
    </div>
  );

  if (loading) return cadre(<Skeleton className="h-60 w-full" />);
  if (!user)
    return cadre(
      <div className="rounded-xl border border-dashed p-10 text-center">
        <Lock className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="mt-3 text-sm text-muted-foreground">Connectez-vous pour ouvrir ce dossier.</p>
        <Button asChild className="bouton-anime mt-5">
          <Link to={`/boutique/compte?retour=/declarant/codage/${id}`}>Se connecter</Link>
        </Button>
      </div>,
    );
  if (introuvable)
    return cadre(
      <p className="text-sm text-muted-foreground">
        Ce dossier n’existe pas ou ne vous appartient pas.{' '}
        <Link to="/declarant/codage" className="underline">Retour à vos dossiers</Link>
      </p>,
    );
  if (!d) return cadre(<Skeleton className="h-60 w-full" />);

  const poidsLignes = groupes.reduce((s, g) => s + (g.poids_brut ?? 0), 0);
  const numeroDe = new Map(groupes.flatMap((g) => g.articles.map((l) => [l.id, g.numero])));
  const ecarts = ecartsRfcv(d, groupes);
  const valeurs = valeursRfcv(d, groupes);
  const provisoire = estProvisoire(groupes);
  const poidsRepartis = repartirPoids(d, groupes);
  const parAvion = !['1', '2', '3', '5'].includes(d.entete?.transport_mode ?? '');
  const sourcesFret = [d.fret_facture, d.fret_transport, d.fret_rfcv].filter((v) => v !== null).length;
  const sourcesAssurance = [d.assurance_facture, d.assurance_locale, d.assurance_rfcv].filter((v) => v !== null).length;
  const incoterm = (d.entete?.nature_contrat ?? '').trim().toUpperCase();
  const retenu = (cle: 'fret_total' | 'assurance_total', titre: string, calcule: boolean) =>
    calcule ? (
      <Etiquette titre={titre}>
        <Input readOnly value={nombre(d[cle])} aria-label={titre} className="bg-muted font-semibold" />
      </Etiquette>
    ) : champDossier(cle, titre, true);
  const ecartPoids = d.poids_brut_total !== null && lignes.length > 0 ? d.poids_brut_total - poidsLignes : 0;
  const aConfirmer = lignes.filter((l) => !l.hs_code_valide_par_humain).length;
  const sansCode = lignes.filter((l) => !l.code_en_base);
  const liq = d.liquidation;
  const avecSpeciales = !!liq?.lignes.some((l) => taxesSpeciales(l));
  const horsTotal = liq ? taxesHorsTotal(liq.lignes) : [];
  const sources = docs.filter((x) => x.type_document !== 'fiche');
  const fige = lecture || !!occupe;
  const aImprimer = new Set(DOCUMENTS_IMPRIMABLES.map((x) => x.code).filter((c) => choix.has(c) && (c === 'etat' || !!liq)));
  const toutCoche = DOCUMENTS_IMPRIMABLES.every((x) => choix.has(x.code));

  const champDossier = (cle: keyof DossierCodage, titre: string, numerique = false, className?: string) => (
    <Etiquette titre={titre} className={className}>
      <Champ
        key={cle}
        valeur={d[cle] as string | number | null}
        etiquette={titre}
        numerique={numerique}
        lecture={fige}
        onValider={(v) => {
          if (cle === 'nombre_colis' && typeof v === 'number' && !Number.isInteger(v)) {
            toast.error('Le nombre de colis est un nombre entier.');
            return Promise.resolve(false);
          }
          return enregistrerDossier({ [cle]: v });
        }}
      />
    </Etiquette>
  );

  return cadre(
    <>
      <Link to="/declarant/codage" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Tous les dossiers
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="trait-anime font-display text-2xl font-extrabold text-foreground">{d.reference ?? 'Nouveau dossier'}</h1>
        <Badge variant={lecture ? 'default' : 'outline'}>{lecture ? 'Validé — lecture seule' : 'Brouillon'}</Badge>
        <span className="flex-1" />
        <Button variant="outline" size="sm" onClick={dupliquer} disabled={!!occupe}>
          <Copy className="mr-1.5 h-4 w-4" /> Dupliquer
        </Button>
      </div>
      <p role="note" className="mt-4 flex gap-2 rounded-lg border border-amber-500 bg-amber-500/10 p-3 text-sm font-medium">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {MENTION_CODAGE}
      </p>
      {occupe && (
        <p role="status" className="sticky top-40 z-20 mt-4 lg:top-28 flex items-center gap-2 rounded-lg border bg-card p-3 text-sm shadow-md">
          <Loader2 className="h-4 w-4 animate-spin" /> {occupe} Gardez cette page ouverte.
        </p>
      )}

      {/* ---------- Pièces ---------- */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold">Documents</h2>
        {!lecture && (
          <div
            onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
            onDragLeave={() => setSurvol(false)}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); void deposer(e.dataTransfer.files); }}
            className={`mt-3 rounded-xl border-2 border-dashed p-6 text-center ${survol ? 'border-primary bg-muted' : ''}`}
          >
            <p className="text-sm">Déposez ensemble la facture, le RFCV, la packing list et la LTA ou le BL : tout le dossier est traité à la suite.</p>
            <input ref={fichiers} type="file" multiple accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => deposer(e.target.files)} data-testid="fichiers" />
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Button className="bouton-anime" onClick={() => fichiers.current?.click()} disabled={!!occupe}>
                <Upload className="mr-1.5 h-4 w-4" /> Déposer des fichiers
              </Button>
              {sources.length > 0 && (
                <Button variant="outline" onClick={traiter} disabled={!!occupe}>
                  <Sparkles className="mr-1.5 h-4 w-4" /> {lignes.length ? 'Relire le dossier' : 'Relancer la lecture'}
                </Button>
              )}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">PDF, JPEG ou PNG, 20 Mo et 15 pages par fichier.</p>
          </div>
        )}
        {docs.length > 0 && (
          <ul className="mt-3 divide-y rounded-lg border bg-card">
            {docs.map((x) => (
              <li key={x.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <LienDocumentPrive bucket={CODAGE_BUCKET} valeur={x.storage_path} className="min-w-0 flex-1 truncate text-left hover:underline">
                  {x.nom_fichier}
                </LienDocumentPrive>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {x.type_document === 'fiche' ? 'Fiche archivée' : `${x.pages.length} p.`}
                </span>
                {!lecture && (
                  <Button size="sm" variant="ghost" onClick={() => retirer(x)} disabled={!!occupe} aria-label={`Retirer ${x.nom_fichier}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {d.alertes?.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-500 bg-amber-500/10 p-3 text-sm">
            <p className="font-semibold">Relevé à la lecture des documents — à contrôler</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">{d.alertes.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
      </section>

      {/* ---------- Impression ---------- */}
      {lignes.length > 0 && !occupe && (
        <section className="mt-8 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-display text-lg font-bold">Que voulez-vous imprimer ?</h2>
            {liq && <p className="text-sm">À payer : <strong className="text-lg tabular-nums">{fcfa(liq.total_a_payer_fcfa)} XOF</strong></p>}
          </div>
          {!liq && !lecture && (
            <div role="status" className="mt-3 rounded-lg border border-amber-500 bg-amber-500/10 p-3 text-sm">
              {aCalculer ? 'Calcul des droits en cours…' : complet ? (
                <>
                  <p>{refus?.message}</p>
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => setRefus(null)}>Recalculer</Button>
                </>
              ) : (
                <>
                  <p className="font-semibold">Pour calculer les droits, il manque :</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    {manques!.codes.length > 0 && <li>un code SH du tarif : {enumerer(manques!.codes, lignes.length)}</li>}
                    {manques!.valeurs.length > 0 && <li>la valeur FOB : {enumerer(manques!.valeurs, lignes.length)}</li>}
                    {manques!.rfcv.length > 0 && <li>la valeur du RFCV en {d.devise} : {enumerer(manques!.rfcv, groupes.length, 'ligne')}</li>}
                    {manques!.rattachements.length > 0 && <li>la ligne du RFCV : {enumerer(manques!.rattachements, lignes.length)}</li>}
                    {manques!.poids.length > 0 && <li>le poids brut : {enumerer(manques!.poids, groupes.length, 'ligne')}. Il se lit sur la packing list ; déposez-la, ou saisissez-le dans « Lignes de la déclaration ».</li>}
                    {manques!.nets.length > 0 && <li>le poids net : {enumerer(manques!.nets, groupes.length, 'ligne')}. Une taxe de ce code se calcule au kilo net.</li>}
                    {manques!.champs.length > 0 && <li>ce que les documents n’indiquent pas (mettez 0 si c’est nul) :</li>}
                  </ul>
                  {manques!.poids.length > 0 && poidsRepartis && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Button size="sm" variant="outline" disabled={!!occupe} onClick={() => void repartirLePoids(poidsRepartis)}>
                        Répartir le poids total selon le FOB
                      </Button>
                      <span className="text-muted-foreground">
                        {nombre(d.poids_brut_total)} kg en tout. À n’utiliser que si aucun document ne donne le poids par ligne.
                      </span>
                    </div>
                  )}
                  {manques!.champs.length > 0 && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-3" data-testid="manques">
                      {manques!.champs.map((c) => <div key={c}>{champDossier(c, TITRES_MANQUES[c](d.devise), true)}</div>)}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          {!lecture && (arret || sansCode.length > 0) && (
            <div role={arret ? 'alert' : undefined} className={`mt-3 rounded-lg border p-3 text-sm ${arret ? 'border-destructive bg-destructive/10' : ''}`}>
              {arret && <p className="font-semibold">{arret}</p>}
              {sansCode.length > 0 && (
                <Button size="sm" className={arret ? 'mt-2' : ''} onClick={() => classer(sansCode)}>
                  <Sparkles className="mr-1.5 h-4 w-4" /> Classer les {sansCode.length} article(s) restant(s)
                </Button>
              )}
            </div>
          )}
          <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
            <legend className="sr-only">Documents à imprimer</legend>
            {DOCUMENTS_IMPRIMABLES.map((x) => {
              const ferme = x.code !== 'etat' && !liq;
              return (
                <label key={x.code} className={`flex gap-3 rounded-lg border p-3 text-sm ${ferme ? 'opacity-60' : 'cursor-pointer hover:bg-muted'}`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4"
                    disabled={ferme}
                    checked={aImprimer.has(x.code)}
                    onChange={() => setChoix((c) => {
                      const suite = new Set(c);
                      if (!suite.delete(x.code)) suite.add(x.code);
                      return suite;
                    })}
                  />
                  <span><span className="block font-semibold">{x.titre}</span><span className="text-muted-foreground">{x.aide}</span></span>
                </label>
              );
            })}
          </fieldset>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button className="bouton-anime" onClick={imprimer} disabled={aImprimer.size === 0}>
              <Printer className="mr-1.5 h-4 w-4" /> Imprimer
            </Button>
            <Button variant="outline" onClick={telecharger} disabled={aImprimer.size === 0}>
              <Download className="mr-1.5 h-4 w-4" /> Télécharger le PDF
            </Button>
            {liq && (
              <Button variant="ghost" onClick={() => setChoix(new Set(toutCoche ? [] : DOCUMENTS_IMPRIMABLES.map((x) => x.code)))}>
                {toutCoche ? 'Tout décocher' : 'Tout cocher'}
              </Button>
            )}
          </div>
          {!lecture && <p className="mt-3 text-xs text-muted-foreground">« BROUILLON » s’imprime en bas de page tant que le dossier n’est pas validé.</p>}
        </section>
      )}

      {/* ---------- En-tête ---------- */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold">En-tête du dossier</h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {champDossier('reference', 'Référence')}
          {champDossier('expediteur', "Fournisseur à l'étranger (expéditeur)", false, 'lg:col-span-1')}
          {champDossier('destinataire', 'Importateur (destinataire)', false, 'sm:col-span-2')}
          {champDossier('poids_brut_total', 'Poids brut total (kg)', true)}
          {champDossier('nombre_colis', 'Nombre de colis', true)}
          <Etiquette titre="Devise de la facture">
            {fige ? <Input readOnly value={d.devise} aria-label="Devise" /> : (
              <ChoixListe options={ref.monnaies} valeur={d.devise} onChange={(v) => v && void enregistrerDossier({ devise: v })} />
            )}
          </Etiquette>
          {['EUR', 'XOF', 'XAF'].includes(d.devise) ? (
            <Etiquette titre="Taux de change (parité fixe)">
              <Input readOnly value={nombre(d.taux_change)} aria-label="Taux de change" className="bg-muted" />
            </Etiquette>
          ) : champDossier('taux_change', `Taux douanier : 1 ${d.devise} en XOF`, true)}
          <Etiquette titre="Incoterm de la facture">
            {fige ? <Input readOnly value={incoterm} aria-label="Incoterm" /> : (
              <ChoixListe options={ref.incoterms} valeur={incoterm} onChange={(v) => void enregistrerCase('nature_contrat', v ?? '')} />
            )}
          </Etiquette>
          <Etiquette titre="Régime statistique" className="sm:col-span-2">
            {fige ? <Input readOnly value={d.regime} aria-label="Régime" /> : (
              <ChoixListe options={ref.regimes} valeur={d.regime} onChange={(v) => v && void enregistrerDossier({ regime: v })} />
            )}
          </Etiquette>
          <Etiquette titre="Dispense de RPI" className="sm:col-span-2">
            {fige ? <Input readOnly value={d.rpi_exemption ?? 'Aucune'} aria-label="Dispense de RPI" /> : (
              <ChoixListe
                options={['Aucune', ...EXEMPTIONS_RPI].map((x) => ({ valeur: x, libelle: x }))}
                valeur={d.rpi_exemption ?? 'Aucune'} onChange={(v) => void enregistrerDossier({ rpi_exemption: !v || v === 'Aucune' ? null : v })}
              />
            )}
          </Etiquette>
        </div>
        {estExw(d) && (
          <div className="mt-4 rounded-lg border p-3">
            <h3 className="text-sm font-semibold">Mise à FOB (facture en EXW)</h3>
            {provisoire || !lignes.length ? (
              <div className="mt-2 grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {champDossier('frais_fob', `Frais de mise à FOB (${d.devise})`, true)}
                <p className="text-sm text-muted-foreground sm:col-span-1 lg:col-span-3">
                  Enlèvement, douane export et manutention jusqu’au chargement. Ils s’ajoutent à chaque ligne selon sa valeur.
                </p>
              </div>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">La valeur du RFCV est déjà en FOB : rien ne s’y ajoute.</p>
            )}
          </div>
        )}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border p-3">
            <h3 className="text-sm font-semibold">Fret</h3>
            <p className="text-sm text-muted-foreground">
              {d.fret_rfcv !== null ? 'Le fret attesté au RFCV est définitif.' : parAvion ? 'Fret aérien : le montant le plus élevé est retenu.' : 'Celui payé au fournisseur, à défaut celui du transporteur.'}
            </p>
            <div className="mt-2 grid items-end gap-4 sm:grid-cols-2">
              {champDossier('fret_facture', `Fret de la facture (${d.devise})`, true)}
              {champDossier('fret_transport', `Fret ${parAvion ? 'de la LTA' : 'du BL'} (${d.devise})`, true)}
              {champDossier('fret_rfcv', `Fret du RFCV (${d.devise})`, true)}
              {retenu('fret_total', `Fret retenu (${d.devise})`, sourcesFret > 0)}
            </div>
          </div>
          <div className="rounded-lg border p-3">
            <h3 className="text-sm font-semibold">Assurance</h3>
            <p className="text-sm text-muted-foreground">
              {d.assurance_rfcv !== null ? 'L’assurance attestée au RFCV est définitive.' : 'Le montant le plus élevé est retenu.'}
            </p>
            <div className="mt-2 grid items-end gap-4 sm:grid-cols-2">
              {champDossier('assurance_facture', `Assurance du fournisseur (${d.devise})`, true)}
              {champDossier('assurance_locale', 'Assurance locale (XOF)', true)}
              {champDossier('assurance_rfcv', `Assurance du RFCV (${d.devise})`, true)}
              {retenu('assurance_total', 'Assurance retenue (XOF)', sourcesAssurance > 0)}
            </div>
            {!lecture && d.assurance_locale === null && (d.assurance_facture ?? d.assurance_rfcv) !== null && (
              <p className="mt-2 text-sm font-medium">Assurance locale à fournir : elle est exigée même si le fournisseur a déjà assuré la marchandise.</p>
            )}
          </div>
        </div>
        <details className="mt-4 rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Autres cases du formulaire SYDAM</summary>
          {RUBRIQUES_FORMULAIRE.map((r) => (
            <fieldset key={r.titre} className="mt-4">
              <legend className="text-sm font-semibold">{r.titre}</legend>
              <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {r.cases.map((c) => (
                  <Etiquette key={c.cle} titre={c.libelle}>
                    <Champ
                      valeur={d.entete?.[c.cle] ?? null}
                      etiquette={`${r.titre} — ${c.libelle}`}
                      lecture={fige}
                      onValider={(v) => enregistrerCase(c.cle, String(v ?? ''))}
                    />
                  </Etiquette>
                ))}
              </div>
            </fieldset>
          ))}
        </details>
      </section>

      {/* ---------- Lignes de la déclaration ---------- */}
      {lignes.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-lg font-bold">Lignes de la déclaration</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {lignes.length} article(s), {groupes.length} ligne(s).{' '}
            {d.rfcv_lignes.length > 0 || lignes.some((l) => l.ligne_rfcv !== null)
              ? 'Les articles de même code au RFCV font une ligne, comme au SYDAM. Elle s’éclate (1.1, 1.2…) si ses articles n’ont pas le même code ou la même origine.'
              : 'Même code et même origine : une seule ligne. Avec le RFCV, ce sont ses lignes qui comptent.'}
          </p>
          {provisoire && !lecture && (
            <p className="mt-3 rounded-lg border border-amber-500 bg-amber-500/10 p-3 text-sm">
              <strong>Valeurs provisoires.</strong> Elles viennent de la facture. Le RFCV fixera la valeur définitive.
            </p>
          )}
          {valeurs.length > 0 && (
            <div className="mt-3 rounded-lg border p-3">
              <h3 className="text-sm font-semibold">Valeurs FOB du RFCV</h3>
              <p className="text-sm text-muted-foreground">Elles sont définitives et remplacent celles de la facture.</p>
              <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {valeurs.map((v) => (
                  <Etiquette key={v.numero} titre={`Ligne ${v.numero} (${d.devise})`}>
                    <Champ
                      numerique valeur={v.valeur} etiquette={`Valeur du RFCV, ligne ${v.numero}`} lecture={fige}
                      onValider={(x) => enregistrerValeurRfcv(v.numero, x as number | null, d.devise)}
                    />
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {v.autre ? `Lu : ${v.autre}. À saisir en ${d.devise}.`
                        : v.facture === null ? 'Facture : —'
                          : `Facture : ${nombre(v.facture)}${v.valeur !== null && Math.abs(v.valeur - v.facture) > 0.01 ? ` (écart ${v.valeur > v.facture ? '+' : '−'}${nombre(Math.round(Math.abs(v.valeur - v.facture) * 100) / 100)})` : ''}`}
                    </span>
                  </Etiquette>
                ))}
              </div>
            </div>
          )}
          {ecarts.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-500 bg-amber-500/10 p-3 text-sm">
              <p className="font-semibold">Écarts avec le RFCV — à contrôler</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">{ecarts.map((e) => <li key={e}>{e}</li>)}</ul>
            </div>
          )}
          <div className="mt-3 overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label="Lignes de la déclaration">
            <table className="w-full text-sm tabular-nums">
              <thead className="whitespace-nowrap bg-muted text-left text-xs">
                <tr>
                  {['Ligne', 'Code SH', 'Origine', 'Articles', `FOB (${d.devise})`, 'Poids brut (kg)', 'Poids net (kg)', 'DD', ''].map((t, i) => (
                    <th key={i} className="px-3 py-2 font-semibold">{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {groupes.map((g) => {
                  const restants = g.articles.filter((l) => !l.hs_code_valide_par_humain).length;
                  return (
                    <tr key={g.articles[0].id} data-testid="ligne">
                      <td className="px-3 py-2 font-bold">{g.numero}</td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold">{g.hs_code ?? '—'}</td>
                      <td className="px-3 py-2">{g.origine ?? '—'}</td>
                      <td className="min-w-56 px-3 py-2">{designationGroupe(g)}</td>
                      <td className="whitespace-nowrap px-3 py-2">{nombre(g.valeur_fob) || '—'}</td>
                      {(['brut', 'net'] as const).map((quoi) => {
                        const valeur = quoi === 'brut' ? g.poids_brut : g.poids_net;
                        const parArticle = g.articles.every((l) => (quoi === 'brut' ? l.poids_brut : l.poids_net) !== null);
                        return (
                          <td key={quoi} className="px-3 py-2">
                            {parArticle || !g.code_en_base ? nombre(valeur) || '—' : (
                              <Champ
                                numerique valeur={valeur} etiquette={`Poids ${quoi}, ligne ${g.numero}`} lecture={fige} className="w-28"
                                onValider={(v) => enregistrerPoids(g, quoi, v as number | null)}
                              />
                            )}
                            {quoi === 'brut' && g.poids_reparti && <span className="mt-1 block text-xs text-muted-foreground">Réparti selon le FOB</span>}
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap px-3 py-2">{g.taux_dd === null ? '—' : `${nombre(g.taux_dd)} %`}</td>
                      <td className="px-3 py-2">
                        {restants === 0 ? <Badge className="bg-emerald-600 text-white">Confirmée</Badge> : !lecture && (
                          <Button size="sm" variant="outline" disabled={!!occupe || !g.code_en_base} onClick={() => confirmerGroupe(g)}>
                            <Check className="mr-1.5 h-4 w-4" /> Confirmer
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {groupes.some((g) => g.speciales.length > 0) && (
            <div className="mt-3 rounded-lg border p-3" data-testid="speciales">
              <h3 className="text-sm font-semibold">Taxes spéciales du tarif</h3>
              <p className="text-sm text-muted-foreground">
                Corrigez le taux si un code additionnel s’applique, mettez 0 si la taxe ne concerne pas l’article. Vide, le taux du tarif revient.
              </p>
              <ul className="mt-2 divide-y">
                {groupes.flatMap((g) => g.speciales.map((t) => {
                  const taxe = taxes.find((x) => x.code === t.code);
                  const unite = taxe?.mode === 'poids_net' ? 'F par kg net' : '%';
                  return (
                    <li key={`${g.articles[0].id}-${t.code}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                      <span className="font-bold">Ligne {g.numero}</span>
                      <span className="tabular-nums">{g.hs_code}</span>
                      <span className="min-w-48 flex-1">
                        {t.code} — {taxe?.libelle}
                        {taxe?.note && <span className="block text-xs text-muted-foreground">{taxe.note}</span>}
                      </span>
                      {taxe?.mode === 'manuel' ? <span className="font-semibold">À calculer à la main</span> : (
                        <span className="flex items-center gap-2">
                          <Champ
                            numerique valeur={t.retenu} etiquette={`${t.code}, ligne ${g.numero}`} lecture={fige} className="w-20"
                            onValider={(v) => enregistrerSpeciale(g, t.code, v as number | null)}
                          />
                          {unite}
                        </span>
                      )}
                      {t.retenu !== t.tarif && <span className="text-xs text-muted-foreground">Tarif : {nombre(t.tarif)}</span>}
                    </li>
                  );
                }))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* ---------- Articles ---------- */}
      <section className="mt-8">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-lg font-bold">Articles</h2>
          {lignes.length > 0 && !lecture && (
            <span className="text-sm text-muted-foreground">
              {aConfirmer === 0 ? 'Tous les codes sont confirmés.' : `${aConfirmer} code(s) à confirmer sur ${lignes.length}.`}
            </span>
          )}
          <span className="flex-1" />
          {lignes.length > 1 && !lecture && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={prioritaires} onChange={(e) => setPrioritaires(e.target.checked)} />
              À vérifier d’abord
            </label>
          )}
          {!lecture && sansCode.length > 0 && (
            <Button size="sm" variant="outline" disabled={!!occupe} onClick={() => classer(sansCode)}>
              <Sparkles className="mr-1.5 h-4 w-4" /> Classer les {sansCode.length} sans code valable
            </Button>
          )}
          {!lecture && (
            <Button size="sm" variant="outline" onClick={ajouter} disabled={!!occupe}>
              <Plus className="mr-1.5 h-4 w-4" /> Ajouter un article
            </Button>
          )}
        </div>
        {Math.abs(ecartPoids) > 1 && (
          <p className="mt-3 rounded-lg border border-amber-500 bg-amber-500/10 p-3 text-sm">
            Le poids brut de l’en-tête ({nombre(d.poids_brut_total)} kg) et la somme des lignes ({nombre(Number(poidsLignes.toFixed(3)))} kg) diffèrent.
            Contrôlez la packing list : la validation est bloquée tant que l’écart subsiste.
          </p>
        )}
        {lignes.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            Déposez vos documents, ou ajoutez les articles à la main.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {affichees.map(({ ligne: l, n }) => {
              const u = urgence(l);
              const ouverte = ouvertes.has(l.id);
              const classement = enClassement.has(l.id);
              const maj = (champ: keyof LigneCodage) => (v: string | number | null) => enregistrerLigne(l, { [champ]: v });
              return (
                <li
                  key={l.id}
                  data-testid="article"
                  className={`rounded-xl border border-l-4 bg-card p-4 ${
                    u === 0 ? 'border-l-destructive' : u <= 2 ? 'border-l-amber-500' : u === 4 ? 'border-l-emerald-600' : 'border-l-border'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold">Article {n}</span>
                    <Badge variant="secondary">Ligne {numeroDe.get(l.id)}</Badge>
                    <BadgeConfiance ligne={l} />
                    {l.hs_code_valide_par_humain && <Badge className="bg-emerald-600 text-white">Confirmé par vous</Badge>}
                    {classement && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> classement…</span>}
                    <span className="flex-1" />
                    {!lecture && !l.hs_code_valide_par_humain && (
                      <Button size="sm" disabled={!!occupe || !l.code_en_base} onClick={() => enregistrerLigne(l, { hs_code_valide_par_humain: true })}>
                        <Check className="mr-1.5 h-4 w-4" /> Confirmer ce code
                      </Button>
                    )}
                    {!lecture && l.hs_code_valide_par_humain && (
                      <Button size="sm" variant="ghost" disabled={!!occupe} onClick={() => enregistrerLigne(l, { hs_code_valide_par_humain: false })}>
                        Annuler la confirmation
                      </Button>
                    )}
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
                    <Etiquette titre="Désignation" className="sm:col-span-2 lg:col-span-6">
                      <Champ
                        valeur={l.designation} etiquette={`Désignation, article ${n}`} lecture={fige}
                        onValider={(v) => {
                          if (v) return enregistrerLigne(l, { designation: String(v) });
                          toast.error('La désignation ne peut pas être vide.');
                          return Promise.resolve(false);
                        }}
                      />
                    </Etiquette>
                    <Etiquette titre="Code SH" className="lg:col-span-4">
                      <div className="flex gap-1">
                        <Champ valeur={l.hs_code} etiquette={`Code SH, article ${n}`} lecture={fige} onValider={maj('hs_code')} placeholder="0000.00.00.00" className="font-semibold tabular-nums" />
                        {!lecture && (
                          <Button variant="outline" size="icon" disabled={!!occupe} onClick={() => setRecherche(l)} aria-label={`Chercher au tarif, article ${n}`}>
                            <Search className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </Etiquette>
                    <Etiquette titre="Taux DD (tarif)" className="lg:col-span-2">
                      <p className="flex h-9 items-center text-sm font-bold tabular-nums">{l.taux_dd === null ? 'Non confirmé' : `${nombre(l.taux_dd)} %`}</p>
                    </Etiquette>
                    <p className="text-sm sm:col-span-2 lg:col-span-12">
                      {l.code_en_base ? (
                        <><span className="text-muted-foreground">Libellé au tarif : </span>{l.libelle_sh}</>
                      ) : (
                        <span className="font-semibold text-destructive">
                          {l.hs_code
                            ? `Le code ${l.hs_code} est absent de la base TEC : taux non confirmé. Choisissez un code du tarif.`
                            : 'Aucun code. Lancez le classement ou choisissez-en un au tarif.'}
                        </span>
                      )}
                      {l.code_en_base && l.statut_tec !== 'actif' && (
                        <span className="mt-1 block font-medium text-amber-700 dark:text-amber-400">
                          Cette ligne du tarif est signalée « à vérifier » dans la base : contrôlez le taux sur le tarif officiel.
                        </span>
                      )}
                    </p>
                    <Etiquette titre={`Facture (${d.devise})`} className="lg:col-span-2"><Champ numerique valeur={l.valeur_fob} etiquette={`FOB, article ${n}`} lecture={fige} onValider={maj('valeur_fob')} /></Etiquette>
                    <Etiquette titre="Poids brut (kg)" className="lg:col-span-2"><Champ numerique valeur={l.poids_brut} etiquette={`Poids brut, article ${n}`} lecture={fige} onValider={maj('poids_brut')} /></Etiquette>
                    <Etiquette titre="Poids net (kg)" className="lg:col-span-2"><Champ numerique valeur={l.poids_net} etiquette={`Poids net, article ${n}`} lecture={fige} onValider={maj('poids_net')} /></Etiquette>
                    <Etiquette titre="Quantité" className="lg:col-span-2"><Champ numerique valeur={l.quantite} etiquette={`Quantité, article ${n}`} lecture={fige} onValider={maj('quantite')} /></Etiquette>
                    <Etiquette titre="Origine" className="lg:col-span-2"><Champ valeur={l.origine} etiquette={`Origine, article ${n}`} lecture={fige} onValider={maj('origine')} /></Etiquette>
                    <Etiquette titre="Ligne du RFCV" className="lg:col-span-2">
                      <Champ
                        numerique valeur={l.ligne_rfcv} etiquette={`Ligne du RFCV, article ${n}`} lecture={fige}
                        onValider={(v) => {
                          if (v === null || (Number.isInteger(v) && Number(v) > 0)) return enregistrerLigne(l, { ligne_rfcv: v as number | null });
                          toast.error('La ligne du RFCV est un numéro entier, à partir de 1.');
                          return Promise.resolve(false);
                        }}
                      />
                    </Etiquette>
                  </div>

                  {echecs[l.id] && <p className="mt-3 text-sm text-destructive">{echecs[l.id]}</p>}
                  {l.justification && !ouverte && <p className="mt-3 text-sm text-muted-foreground">{l.justification}</p>}
                  <button
                    type="button"
                    aria-expanded={ouverte}
                    onClick={() => setOuvertes((s) => {
                      const suite = new Set(s);
                      if (!suite.delete(l.id)) suite.add(l.id);
                      return suite;
                    })}
                    className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
                  >
                    {ouverte ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} Justification du classement
                  </button>
                  {ouverte && (
                    <div className="mt-3 space-y-3">
                      {codeCorrige(l) && (
                        <p className="text-sm font-medium">
                          Code choisi par vous ; l’IA proposait {l.proposition_ia?.code_hs || 'aucun code'}. Adaptez la justification si elle porte sur cette proposition.
                        </p>
                      )}
                      <Etiquette titre="Justification courte">
                        <Champ long valeur={l.justification} etiquette={`Justification courte, article ${n}`} lecture={fige} onValider={maj('justification')} />
                      </Etiquette>
                      <Etiquette titre="Justification détaillée (textes cités par l’IA : à confronter au tarif)">
                        <Champ long valeur={l.justification_detaillee} etiquette={`Justification détaillée, article ${n}`} lecture={fige} onValider={maj('justification_detaillee')} className="min-h-64" />
                      </Etiquette>
                      {!lecture && (
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="outline" disabled={!!occupe} onClick={() => {
                            if (!l.hs_code || window.confirm('Reclasser remplace le code et la justification de cet article. Continuer ?')) void classer([l], false, true);
                          }}>
                            <Sparkles className="mr-1.5 h-4 w-4" /> {l.hs_code ? 'Reclasser' : 'Classer'} cet article
                          </Button>
                          <Button size="sm" variant="ghost" disabled={!!occupe} onClick={() => supprimerLigne(l)}>
                            <Trash2 className="mr-1.5 h-4 w-4" /> Supprimer l’article
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ---------- État de codage ---------- */}
      {lignes.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-lg font-bold">État de codage</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ces feuilles s’impriment telles quelles.{!liq && ' Les notes en FCFA se rempliront avec le calcul des droits.'}
          </p>
          <FeuillesCodage dossier={d} lignes={lignes} />
        </section>
      )}

      {/* ---------- Liquidation ---------- */}
      {lignes.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-lg font-bold">Liquidation</h2>
          {!liq ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Fret réparti au poids brut, assurance répartie à la valeur FOB, droits au taux du tarif. Le calcul se fait seul dès que rien ne manque, et se refait après chaque correction.
            </p>
          ) : (
            <>
              {horsTotal.length > 0 && (
                <div role="alert" className="mt-3 rounded-lg border border-destructive bg-destructive/10 p-3 text-sm">
                  <p className="font-semibold">À calculer à la main — le total ne contient pas :</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5">{horsTotal.map((t) => <li key={t}>{t}</li>)}</ul>
                </div>
              )}
              <div className="mt-3 overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label="Liquidation par ligne">
                <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
                  <thead className="bg-muted text-xs">
                    <tr>
                      {['Ligne', 'Code SH', 'FOB', 'Fret', 'Assurance', 'CAF', 'DD', 'RST', 'PCS', 'PUA', 'PCC', ...(avecSpeciales ? ['Taxes spéciales'] : []), 'Taux TVA', 'TVA', 'Total'].map((t) => (
                        <th key={t} className="px-3 py-2 font-semibold">{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {liq.lignes.map((x, i) => {
                      const m = Object.fromEntries(x.taxes.map((t) => [t.code, t.montant_fcfa]));
                      return (
                        <tr key={x.numero ?? i}>
                          <td className="px-3 py-2">{x.numero ?? i + 1}</td>
                          <td className="px-3 py-2">{x.position}</td>
                          {[x.fob_fcfa, x.fret_fcfa, x.assurance_fcfa, x.caf_fcfa, m.DD, m.RST, m.PCS, m.PUA, m.PCC].map((v, k) => (
                            <td key={k} className="px-3 py-2">{fcfa(v ?? 0)}</td>
                          ))}
                          {avecSpeciales && <td className="px-3 py-2">{taxesSpeciales(x) || '—'}</td>}
                          <td className="px-3 py-2">{tauxTva(x)} %</td>
                          <td className="px-3 py-2">{fcfa(m.TVA ?? 0)}</td>
                          <td className="px-3 py-2 font-semibold">{fcfa(x.taxes.reduce((s, t) => s + t.montant_fcfa, 0))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <dl className="rounded-lg border p-4 text-sm">
                  {([['FOB', liq.globaux.fob_total_fcfa], ['Fret', liq.globaux.fret_total_fcfa], ['Assurance', liq.globaux.assurance_total_fcfa]] as const).map(([t, v]) => (
                    <div key={t} className="flex justify-between py-1"><dt>{t}</dt><dd className="tabular-nums">{fcfa(v)} XOF</dd></div>
                  ))}
                  <div className="mt-1 flex justify-between border-t pt-2 font-bold"><dt>CAF totale</dt><dd className="tabular-nums">{fcfa(liq.globaux.caf_total_fcfa)} XOF</dd></div>
                </dl>
                <dl className="rounded-lg border p-4 text-sm">
                  {taxesOrdonnees(liq.totaux_taxes).map(([t, v]) => (
                    <div key={t} className="flex justify-between py-1"><dt>{t}</dt><dd className="tabular-nums">{fcfa(v)} XOF</dd></div>
                  ))}
                  <div className="mt-1 flex justify-between border-t pt-2 text-base font-extrabold"><dt>Total général</dt><dd className="tabular-nums">{fcfa(liq.total_a_payer_fcfa)} XOF</dd></div>
                </dl>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {!lecture && (
                  <Button onClick={valider} disabled={!!occupe || aConfirmer > 0}>
                    <Check className="mr-1.5 h-4 w-4" /> Valider le dossier
                  </Button>
                )}
                {!lecture && aConfirmer > 0 && (
                  <span className="text-sm text-muted-foreground">Confirmez d’abord les {aConfirmer} code(s) restants.</span>
                )}
                {lecture && !docs.some((x) => x.type_document === 'fiche') && (
                  <Button variant="outline" onClick={() => archiverFiche(d, lignes)}>Archiver la fiche</Button>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {recherche && (
        <RechercheTec
          ligne={recherche}
          onFermer={() => setRecherche(null)}
          onChoisir={async (code) => {
            if (await enregistrerLigne(recherche, { hs_code: code })) setRecherche(null);
          }}
        />
      )}
    </>,
  );
}
