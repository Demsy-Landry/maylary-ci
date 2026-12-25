import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, FileStack, Lock, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import NavDeclarant from '@/components/NavDeclarant';
import SiteFooter from '@/components/SiteFooter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';
import { supabase } from '@/lib/supabase';
import { CODAGE_BUCKET, CODAGE_DOCUMENTS, CODAGE_DOSSIERS, MENTION_CODAGE, type DossierCodage } from '@/lib/codage';

type Resume = Pick<
  DossierCodage,
  'id' | 'reference' | 'expediteur' | 'destinataire' | 'statut' | 'caf_total' | 'total_general' | 'created_at'
>;

const PAR_PAGE = 50;
const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;

/** L'historique des états de codage : chercher, rouvrir, dupliquer. */
export default function DeclarantCodage() {
  useReferencement(PAGES['/declarant/codage']);
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [dossiers, setDossiers] = useState<Resume[] | null>(null);
  const [suite, setSuite] = useState(false);
  const [filtre, setFiltre] = useState('');
  const [du, setDu] = useState('');
  const [au, setAu] = useState('');
  const [occupe, setOccupe] = useState(false);
  const moi = user?.id;

  const charger = useCallback(
    async (depuis: number) => {
      if (!moi) return;
      // Un administrateur a le droit de lire tous les dossiers ; cet écran
      // reste l'espace de chacun.
      let demande = supabase
        .from(CODAGE_DOSSIERS)
        .select('id, reference, expediteur, destinataire, statut, caf_total, total_general, created_at')
        .eq('user_id', moi)
        .order('created_at', { ascending: false })
        .range(depuis, depuis + PAR_PAGE);
      // Ces signes ont un sens dans la syntaxe du filtre.
      const cherche = filtre.trim().replace(/[%_,()"\\*]/g, ' ').trim();
      if (cherche) demande = demande.or(`reference.ilike.%${cherche}%,destinataire.ilike.%${cherche}%`);
      if (du) demande = demande.gte('created_at', new Date(`${du}T00:00:00`).toISOString());
      if (au) demande = demande.lte('created_at', new Date(`${au}T23:59:59.999`).toISOString());
      return demande;
    },
    [moi, filtre, du, au],
  );

  useEffect(() => {
    let perime = false;
    // On attend la fin de la frappe avant d'interroger la base.
    const minuteur = setTimeout(async () => {
      const r = await charger(0);
      if (perime || !r) return;
      if (r.error) toast.error('Vos dossiers n’ont pas pu être chargés.');
      const lus = (r.data as Resume[]) ?? [];
      setDossiers(lus.slice(0, PAR_PAGE));
      setSuite(lus.length > PAR_PAGE);
    }, 250);
    return () => {
      perime = true;
      clearTimeout(minuteur);
    };
  }, [charger]);

  const voirPlus = async () => {
    const r = await charger(dossiers?.length ?? 0);
    if (!r || r.error) return void toast.error('La suite n’a pas pu être chargée.');
    const lus = r.data as Resume[];
    setDossiers((d) => [...(d ?? []), ...lus.slice(0, PAR_PAGE)]);
    setSuite(lus.length > PAR_PAGE);
  };

  const creer = async () => {
    setOccupe(true);
    const { data, error } = await supabase.from(CODAGE_DOSSIERS).insert({ devise: 'EUR' }).select('id').single();
    setOccupe(false);
    if (error) return void toast.error('Le dossier n’a pas pu être ouvert.');
    navigate(`/declarant/codage/${data.id}`);
  };

  const dupliquer = async (id: string) => {
    setOccupe(true);
    const { data, error } = await supabase.rpc('app_e08c374bc4_codage_dupliquer', { p_dossier: id });
    setOccupe(false);
    if (error) return void toast.error('La copie a échoué.');
    toast.success('Dossier dupliqué. Chaque code est à confirmer de nouveau.');
    navigate(`/declarant/codage/${data}`);
  };

  const supprimer = async (d: Resume) => {
    if (!window.confirm(`Supprimer définitivement le brouillon « ${d.reference ?? 'sans référence'} » et ses pièces ?`)) return;
    setOccupe(true);
    // Les fichiers d'abord : une fois le dossier parti, plus rien ne dirait où ils sont.
    const { data: pieces } = await supabase.from(CODAGE_DOCUMENTS).select('storage_path, pages').eq('dossier_id', d.id);
    const chemins = [...new Set((pieces ?? []).flatMap((p) => [p.storage_path as string, ...(p.pages as string[])]))];
    const retrait = chemins.length ? await supabase.storage.from(CODAGE_BUCKET).remove(chemins) : { error: null };
    const { error } = retrait.error ? retrait : await supabase.from(CODAGE_DOSSIERS).delete().eq('id', d.id);
    setOccupe(false);
    if (error) return void toast.error('La suppression a échoué.');
    setDossiers((liste) => (liste ?? []).filter((x) => x.id !== d.id));
  };

  const imprimerModele = async () => {
    const onglet = window.open('', '_blank');
    try {
      const { construireModeleVierge, envoyerImpression } = await import('@/lib/codage-pdf');
      envoyerImpression(onglet, construireModeleVierge(), 'etat-de-codage-vierge.pdf');
    } catch {
      onglet?.close();
      toast.error('Le modèle n’a pas pu être préparé. Rechargez la page.');
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <NavDeclarant />
      <main className="entree-page mx-auto max-w-screen-xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="trait-anime font-display text-2xl font-extrabold text-foreground">État de codage</h1>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Déposez facture, packing list et LTA ou BL : les articles sont relevés, un classement est proposé et
              vérifié au tarif, puis la liquidation est calculée. {MENTION_CODAGE}
            </p>
          </div>
          <Button variant="outline" onClick={imprimerModele}>
            <Printer className="mr-1.5 h-4 w-4" />
            Imprimer un modèle vierge
          </Button>
          {user && (
            <Button className="bouton-anime" onClick={creer} disabled={occupe}>
              <Plus className="mr-1.5 h-4 w-4" />
              Nouveau dossier
            </Button>
          )}
        </div>

        {loading ? (
          <Skeleton className="mt-8 h-40 w-full" />
        ) : !user ? (
          <div className="mt-8 rounded-xl border border-dashed p-10 text-center">
            <Lock className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">
              Vos dossiers n’appartiennent qu’à vous. Connectez-vous pour en ouvrir un.
            </p>
            <Button asChild className="bouton-anime mt-5">
              <Link to="/boutique/compte?retour=/declarant/codage">Se connecter</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-end gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={filtre}
                  onChange={(e) => setFiltre(e.target.value)}
                  placeholder="Référence ou importateur"
                  aria-label="Référence ou importateur"
                  className="pl-8"
                />
              </div>
              <label className="text-xs text-muted-foreground">
                Du
                <Input type="date" value={du} onChange={(e) => setDu(e.target.value)} className="mt-1 w-40" />
              </label>
              <label className="text-xs text-muted-foreground">
                Au
                <Input type="date" value={au} onChange={(e) => setAu(e.target.value)} className="mt-1 w-40" />
              </label>
            </div>

            {dossiers === null ? (
              <Skeleton className="mt-6 h-40 w-full" />
            ) : dossiers.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed p-10 text-center">
                <FileStack className="mx-auto h-6 w-6 text-muted-foreground" />
                <p className="mt-3 text-sm text-muted-foreground">
                  {filtre || du || au ? 'Aucun dossier ne correspond à cette recherche.' : 'Aucun dossier pour l’instant.'}
                </p>
              </div>
            ) : (
              <ul className="mt-6 space-y-3">
                {dossiers.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
                    <Link to={`/declarant/codage/${d.id}`} className="min-w-0 flex-1 hover:underline">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold">{d.reference ?? 'Sans référence'}</span>
                        <Badge variant={d.statut === 'valide' ? 'default' : 'outline'}>
                          {d.statut === 'valide' ? 'Validé' : 'Brouillon'}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(d.created_at).toLocaleDateString('fr-FR')}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-sm text-muted-foreground">
                        {d.destinataire ?? 'Importateur non renseigné'}
                      </span>
                    </Link>
                    <span className="text-right">
                      <span className="block text-xs text-muted-foreground">Total général</span>
                      <span className="font-display text-base font-extrabold tabular-nums">
                        {d.total_general === null ? '—' : fcfa(d.total_general)}
                      </span>
                    </span>
                    <Button size="sm" variant="outline" disabled={occupe} onClick={() => dupliquer(d.id)}>
                      <Copy className="mr-1.5 h-4 w-4" />
                      Dupliquer
                    </Button>
                    {d.statut === 'brouillon' && (
                      <Button size="sm" variant="ghost" disabled={occupe} onClick={() => supprimer(d)} aria-label="Supprimer le brouillon">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {suite && (
              <Button variant="outline" className="mt-4" onClick={voirPlus}>
                Voir plus
              </Button>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
