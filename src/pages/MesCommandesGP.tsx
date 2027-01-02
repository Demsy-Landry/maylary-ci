import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import SiteFooter from '@/components/SiteFooter';
import { useAuth } from '@/hooks/useAuth';
import {
  supabase,
  COMMANDES_GP_TABLE,
  LIGNES_COMMANDE_GP_TABLE,
  COLONNES_COMMANDE_GP_CLIENT,
  COLONNES_LIGNE_COMMANDE_GP_CLIENT,
  HISTORIQUE_COMMANDE_GP_TABLE,
  STATUT_COMMANDE_GP_LABELS,
  STATUT_COMMANDE_GP_MESSAGES,
  MODE_PAIEMENT_LABELS,
  type CommandeGPClient,
  type LigneCommandeGP,
  type HistoriqueStatutCommandeGP,
  type StatutCommandeGP,
} from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, Eye, Package, Truck, ExternalLink } from 'lucide-react';
import BoutonFacture from '@/components/BoutonFacture';
import AvisCommande from '@/components/AvisCommande';
import ConfirmerReception from '@/components/ConfirmerReception';
import DeclarerPaiement from '@/components/DeclarerPaiement';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';

/** Statuts à partir desquels la facture définitive est émise (paiement acquis). */
const FACTURE_DISPONIBLE: StatutCommandeGP[] = [
  'paiement_confirme',
  'en_preparation',
  'expediee',
  'livree',
];

const STATUT_BADGE_VARIANT: Record<StatutCommandeGP, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  en_attente_cotation_fret: 'outline',
  en_attente_paiement: 'secondary',
  paiement_recu_verification: 'outline',
  paiement_confirme: 'default',
  en_preparation: 'secondary',
  expediee: 'secondary',
  livree: 'default',
  annulee: 'destructive',
};

interface CommandeAvecDetail extends CommandeGPClient {
  lignes: LigneCommandeGP[];
  historique: HistoriqueStatutCommandeGP[];
}

export default function MesCommandesGP() {
  useReferencement(PAGES["/boutique/mes-commandes"]);

  const { user, loading: authLoading, profilEnCours, isAdmin } = useAuth();
  const [searchParams] = useSearchParams();

  const [commandes, setCommandes] = useState<CommandeGPClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<CommandeAvecDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadCommandes = async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await supabase
      .from(COMMANDES_GP_TABLE)
      .select(COLONNES_COMMANDE_GP_CLIENT)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    setCommandes((data as CommandeGPClient[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    loadCommandes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const openDetail = async (commande: CommandeGPClient) => {
    setDetailLoading(true);
    const [lignesRes, historiqueRes] = await Promise.all([
      supabase
        .from(LIGNES_COMMANDE_GP_TABLE)
        .select(COLONNES_LIGNE_COMMANDE_GP_CLIENT)
        .eq('commande_id', commande.id),
      supabase
        .from(HISTORIQUE_COMMANDE_GP_TABLE)
        .select('*')
        .eq('commande_id', commande.id)
        .order('horodatage', { ascending: false }),
    ]);
    setDetail({
      ...commande,
      lignes: (lignesRes.data as LigneCommandeGP[]) ?? [],
      historique: (historiqueRes.data as HistoriqueStatutCommandeGP[]) ?? [],
    });
    setDetailLoading(false);
  };

  // Ouvre automatiquement le détail si on arrive via un lien "Mon compte"
  // pointant vers une référence précise (ex: /boutique/mes-commandes?ref=CMD-...).
  useEffect(() => {
    const ref = searchParams.get('ref');
    if (!ref || commandes.length === 0) return;
    const match = commandes.find((c) => c.reference_publique === ref);
    if (match) openDetail(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commandes, searchParams]);

  // Les redirections viennent après tous les hooks : un `return` anticipé
  // placé au-dessus changerait le nombre de hooks entre deux rendus et ferait
  // planter React au moment où l'authentification finit de charger.
  if (authLoading || (user && profilEnCours)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user || isAdmin) {
    return <Navigate to="/boutique/compte" replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <main className="entree-page mx-auto max-w-screen-xl px-4 py-8 sm:px-6">
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">Mes commandes</h1>
        <p className="text-sm text-muted-foreground">Suivi de vos achats sur la boutique MayLary Group</p>

        {loading ? (
          <div className="mt-6 space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : commandes.length === 0 ? (
          <div className="mt-6 rounded-md border border-dashed p-10 text-center">
            <Package className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">
              Vous n'avez pas encore passé de commande.
            </p>
            <Button asChild className="mt-4">
              <Link to="/boutique">Voir la boutique</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-6 grid gap-3">
            {commandes.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4">
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold text-foreground">{c.reference_publique}</p>
                  {/*
                    * TANT QUE LE TRANSPORT N'EST PAS CHIFFRÉ, ON N'ANNONCE PAS DE TOTAL.
                    *
                    * Le montant en base ne porte alors que les articles. L'afficher
                    * reviendrait à annoncer un prix qui va augmenter — exactement ce
                    * qu'on s'interdit. Le client lira son total une seule fois, complet,
                    * et c'est celui-là qu'il paiera.
                    */}
                  <p className="text-xs text-muted-foreground">
                    {new Date(c.created_at).toLocaleDateString('fr-FR')} ·{' '}
                    {c.statut === 'en_attente_cotation_fret'
                      ? 'Total en attente du prix du transport'
                      : `${c.montant_total_fcfa.toLocaleString('fr-FR')} FCFA`}{' '}
                    · {MODE_PAIEMENT_LABELS[c.mode_paiement]}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={STATUT_BADGE_VARIANT[c.statut]}>
                    {STATUT_COMMANDE_GP_LABELS[c.statut]}
                  </Badge>
                  {c.statut === 'en_attente_paiement' && user && (
                    <DeclarerPaiement commande={c} userId={user.id} onDeclare={loadCommandes} />
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11"
                    aria-label={`Détail de la commande ${c.reference_publique}`}
                    onClick={() => openDetail(c)}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <Dialog
        open={!!detail || detailLoading}
        onOpenChange={(open) => {
          if (!open) {
            setDetail(null);
            setDetailLoading(false);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Commande {detail?.reference_publique}</DialogTitle>
          </DialogHeader>
          {detailLoading || !detail ? (
            <div className="space-y-2 py-4">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                <p className="font-medium text-foreground">{STATUT_COMMANDE_GP_LABELS[detail.statut]}</p>
                <p className="mt-1 text-muted-foreground">{STATUT_COMMANDE_GP_MESSAGES[detail.statut]}</p>
                {detail.statut === 'en_attente_paiement' && user && (
                  <div className="mt-3">
                    <DeclarerPaiement
                      commande={detail}
                      userId={user.id}
                      onDeclare={() => {
                        loadCommandes();
                        setDetail(null);
                      }}
                    />
                  </div>
                )}
              </div>

              {detail.numero_suivi && (
                <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                  <p className="flex items-center gap-1.5 font-medium text-foreground">
                    <Truck className="h-4 w-4" />
                    Colis en route
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {detail.transporteur_suivi ? `${detail.transporteur_suivi} — ` : ''}
                    <span className="font-medium text-foreground">{detail.numero_suivi}</span>
                  </p>
                  {detail.url_suivi && (
                    <a
                      href={detail.url_suivi}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="mt-1 inline-flex items-center gap-1 text-xs text-primary-emphasis underline"
                    >
                      Suivre mon colis
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}

              <div className="rounded-md border p-3 text-sm">
                <p className="font-medium text-foreground">{detail.nom_destinataire}</p>
                <p className="text-muted-foreground">{detail.telephone_destinataire}</p>
                <p className="text-muted-foreground">
                  {detail.adresse_livraison}, {detail.ville_livraison}
                </p>
              </div>

              <div>
                <p className="text-sm font-medium text-foreground">Produits</p>
                <div className="mt-2 divide-y rounded-md border">
                  {detail.lignes.map((l) => (
                    <div key={l.id} className="flex items-center justify-between p-2 text-sm">
                      <span>{l.nom_produit} × {l.quantite}</span>
                      <span className="font-medium">{l.sous_total.toLocaleString('fr-FR')} FCFA</span>
                    </div>
                  ))}
                </div>
                {detail.statut === 'en_attente_cotation_fret' ? (
                  <p className="mt-2 text-right text-sm text-muted-foreground">
                    Sous-total articles :{' '}
                    <span className="font-semibold text-foreground">
                      {detail.montant_total_fcfa.toLocaleString('fr-FR')} FCFA
                    </span>
                    <br />
                    Le transport s'ajoutera dès que le transporteur nous aura répondu, sous
                    72 heures.
                  </p>
                ) : (
                  <p className="mt-2 text-right text-sm font-semibold">
                    Total : {detail.montant_total_fcfa.toLocaleString('fr-FR')} FCFA
                    {detail.fret_groupage_fcfa != null && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        dont {detail.fret_groupage_fcfa.toLocaleString('fr-FR')} FCFA de
                        transport maritime
                      </span>
                    )}
                  </p>
                )}
              </div>

              {/* La garantie passe avant la notation : on demande d'abord si le
                  colis est bien arrivé — c'est ce qui débloque le règlement du
                  vendeur — et seulement ensuite ce qu'on en pense. */}
              {detail.statut === 'livree' && (
                <ConfirmerReception
                  commandeId={detail.id}
                  livreeLe={detail.livree_le}
                  receptionConfirmeeLe={detail.reception_confirmee_le}
                  onConfirme={(horodatage) =>
                    setDetail((d) =>
                      d ? { ...d, reception_confirmee_le: horodatage, reception_confirmee_par: 'client' } : d,
                    )
                  }
                />
              )}

              {/* La notation n'apparaît qu'une fois le colis reçu : c'est la
                  livraison qui donne le droit d'en parler, et la base applique
                  la même règle de son côté. */}
              {detail.statut === 'livree' && user && (
                <AvisCommande commandeId={detail.id} userId={user.id} lignes={detail.lignes} />
              )}

              <div className="rounded-md border p-3">
                <p className="text-sm font-medium text-foreground">Documents comptables</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {FACTURE_DISPONIBLE.includes(detail.statut)
                    ? 'Votre facture définitive est disponible au téléchargement (PDF).'
                    : 'La facture définitive sera disponible dès la confirmation de votre paiement. En attendant, vous pouvez télécharger une proforma.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <BoutonFacture sourceType="commande_gp" sourceId={detail.id} typeDocument="proforma" />
                  {FACTURE_DISPONIBLE.includes(detail.statut) && (
                    <BoutonFacture
                      sourceType="commande_gp"
                      sourceId={detail.id}
                      typeDocument="facture"
                      variant="default"
                    />
                  )}
                </div>
              </div>

              {detail.historique.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-foreground">Suivi de la commande</p>
                  <div className="mt-2 space-y-2">
                    {detail.historique.map((h) => (
                      <div key={h.id} className="rounded-md border p-2 text-xs">
                        <p className="font-medium">
                          {STATUT_COMMANDE_GP_LABELS[h.statut]} — {new Date(h.horodatage).toLocaleString('fr-FR')}
                        </p>
                        {h.commentaire_admin && (
                          <p className="mt-1 text-muted-foreground">{h.commentaire_admin}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
      <SiteFooter />
    </div>
  );
}
