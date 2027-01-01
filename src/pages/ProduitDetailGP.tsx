import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import SiteFooter from '@/components/SiteFooter';
import FretApresVerification from '@/components/FretApresVerification';
import FicheTechnique from '@/components/FicheTechnique';
import VideoProduit from '@/components/VideoProduit';
import ArticlesSimilaires from '@/components/ArticlesSimilaires';
import AvisProduit from '@/components/AvisProduit';
import {
  supabase,
  CATEGORIES_GP_TABLE,
  PRODUITS_PUBLIC_VIEW,
  PRODUITS_FAVORIS_TABLE,
  ORIGINE_PRODUIT_DESCRIPTIONS,
  type CategorieGP,
  type Produit,
} from '@/lib/supabase';
import { GrilleDeGros } from '@/components/GrilleDeGros';
import { usePaliers } from '@/hooks/usePaliers';
import { prixPourQuantite } from '@/lib/cout-import';
import OrigineProduitBadge from '@/components/OrigineProduitBadge';
import { useAuth } from '@/hooks/useAuth';
import { useCartGP } from '@/hooks/useCartGP';
import ChoixDeclinaison, { type Declinaison } from '@/components/ChoixDeclinaison';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { ImageOff, Heart, ShoppingCart, Minus, Plus } from 'lucide-react';
import { useReferencement } from '@/hooks/useReferencement';
import { referencementProduit } from '@/lib/referencement-produit';
import { matiereLisible } from '@/lib/matiere';
import { photo, LARGEUR } from '@/lib/photo';
import { apercuDe, envolerVersPanier, NOM_PHOTO_ARTICLE } from '@/lib/envol';

const STOCK_LABELS: Record<string, string> = {
  en_stock: 'En stock',
  sur_commande: 'Sur commande',
  rupture: 'Rupture de stock',
};

export default function ProduitDetailGP() {
  const { produitId } = useParams<{ produitId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addItem } = useCartGP();

  const [produit, setProduit] = useState<Produit | null>(null);
  const [categorie, setCategorie] = useState<CategorieGP | null>(null);
  const [loading, setLoading] = useState(true);
  const photoPrincipale = useRef<HTMLImageElement>(null);
  const apercu = apercuDe(produitId);
  const [activePhoto, setActivePhoto] = useState(0);
  const [brokenPhotos, setBrokenPhotos] = useState<Set<string>>(new Set());
  const [quantite, setQuantite] = useState(1);
  const grilles = usePaliers(produitId ? [produitId] : []);
  const paliers = (produitId && grilles[produitId]) || [];
  /*
   * LE CHOIX DE TAILLE ET DE COULEUR
   *
   * `nbDeclinaisons` vient du sélecteur lui-même : la page ne sait pas d'avance
   * combien il y en a, et une requête de plus ici ferait clignoter l'écran.
   * Tant qu'il vaut 0 ou 1, il n'y a rien à choisir et l'achat reste ouvert.
   */
  const [declinaison, setDeclinaison] = useState<Declinaison | null>(null);
  const [nbDeclinaisons, setNbDeclinaisons] = useState(0);
  const [isFavori, setIsFavori] = useState(false);
  const [favoriBusy, setFavoriBusy] = useState(false);

  /*
   * Ce que cette page dit d'elle-même aux moteurs.
   *
   * Trois états, trois réponses différentes, et la troisième est celle qui
   * compte : une référence retirée du catalogue garde son adresse, et son
   * adresse reste dans le sitemap jusqu'à la construction suivante. Sans
   * `horsIndex`, Google indexerait une page qui ne montre aucun produit — et
   * une poignée de pages vides suffit à faire douter un moteur de la qualité
   * de tout le site.
   */
  useReferencement(
    produit
      ? referencementProduit(produit, 'boutique')
      : {
          titre: loading ? 'Article' : 'Article introuvable',
          description: loading
            ? 'Chargement de la fiche article.'
            : "Cette référence n'est plus proposée à la vente.",
          horsIndex: !loading,
        },
  );

  useEffect(() => {
    if (!produitId) return;
    const load = async () => {
      setLoading(true);
      const { data: produitData } = await supabase
        .from(PRODUITS_PUBLIC_VIEW)
        .select('*')
        .eq('id', produitId)
        .maybeSingle();
      if (produitData) {
        setProduit(produitData as Produit);
        // La quantité de départ ne peut pas être inférieure au minimum de vente.
        setQuantite(Math.max(1, (produitData as Produit).quantite_minimum ?? 1));
        const catId = (produitData as Produit).categorie_gp_id;
        if (catId) {
          const { data: categorieData } = await supabase
            .from(CATEGORIES_GP_TABLE)
            .select('*')
            .eq('id', catId)
            .maybeSingle();
          setCategorie((categorieData as CategorieGP) ?? null);
        }
      }
      if (user) {
        const { data: favoriData } = await supabase
          .from(PRODUITS_FAVORIS_TABLE)
          .select('id')
          .eq('user_id', user.id)
          .eq('produit_id', produitId)
          .maybeSingle();
        setIsFavori(!!favoriData);
      }
      setLoading(false);
    };
    load();
  }, [produitId, user]);

  const handleToggleFavori = async () => {
    if (!user) {
      toast.info('Connectez-vous pour ajouter ce produit à vos favoris.');
      navigate('/boutique/compte');
      return;
    }
    if (!produit) return;
    setFavoriBusy(true);
    if (isFavori) {
      await supabase
        .from(PRODUITS_FAVORIS_TABLE)
        .delete()
        .eq('user_id', user.id)
        .eq('produit_id', produit.id);
      setIsFavori(false);
      toast.success('Retiré des favoris.');
    } else {
      await supabase.from(PRODUITS_FAVORIS_TABLE).insert({ user_id: user.id, produit_id: produit.id });
      setIsFavori(true);
      toast.success('Ajouté aux favoris.');
    }
    setFavoriBusy(false);
  };

  /**
   * Vrai quand l'article a plusieurs déclinaisons et qu'aucune n'est encore
   * retenue. On bloque alors l'achat : envoyer au fournisseur une commande sans
   * taille reviendrait à choisir à la place du client.
   */
  const choixIncomplet = nbDeclinaisons > 1 && !declinaison;

  const handleAddToCart = () => {
    if (!produit) return;
    if (choixIncomplet) {
      toast.error('Choisissez d’abord la taille et la couleur.');
      return;
    }
    addItem(
      {
        produit_id: produit.id,
        nom: produit.nom,
        prix_unitaire_fcfa: produit.prix_unitaire_fcfa,
        // La photo de la déclinaison montre la couleur réellement commandée ;
        // celle de l'article ne montre qu'une des variantes.
        photo: declinaison?.photo_url ?? produit.photos?.[0] ?? null,
        quantite_minimum: produit.quantite_minimum ?? 1,
        paliers,
        mode_acheminement: produit.mode_acheminement,
        declinaison_id: declinaison?.id ?? null,
        declinaison_libelle: declinaison?.libelle ?? null,
      },
      quantite,
    );
    envolerVersPanier(photoPrincipale.current);
    toast.success('Ajouté à votre panier.');
  };

  const handleBuyNow = () => {
    if (choixIncomplet) {
      toast.error('Choisissez d’abord la taille et la couleur.');
      return;
    }
    handleAddToCart();
    navigate('/boutique/panier');
  };

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <main className="entree-page mx-auto max-w-screen-xl px-4 pb-10 pt-4 sm:px-6 sm:pt-8">
        {loading ? (
          /* La photo touchée dans la grille est déjà chargée : on la montre
             tout de suite, à sa place définitive, pendant que la fiche se lit
             en base. C'est elle qui s'envole de la carte jusqu'ici. */
          <div className="grid gap-6 sm:grid-cols-2 sm:gap-10">
            {apercu ? (
              <img
                src={apercu}
                alt=""
                style={{ viewTransitionName: NOM_PHOTO_ARTICLE }}
                className="aspect-square w-full rounded-xl bg-white object-contain p-3"
              />
            ) : (
              <Skeleton className="aspect-square w-full rounded-xl" />
            )}
            <div className="space-y-4">
              <Skeleton className="h-9 w-4/5" />
              <Skeleton className="h-10 w-1/3" />
              <Skeleton className="h-28 w-full" />
            </div>
          </div>
        ) : !produit ? (
          <p className="text-sm text-muted-foreground">Produit introuvable.</p>
        ) : (
          <>
          <div className="grid gap-6 sm:grid-cols-2 sm:gap-10">
            {/* `min-w-0` sur les deux colonnes : un élément de grille a
                `min-width: auto`, donc la colonne se dimensionne sur le mot le
                plus long de la fiche. Une référence sans espace — et les noms
                venus du fournisseur en contiennent — faisait défiler la page
                entière horizontalement. */}
            <div className="min-w-0 sm:sticky sm:top-36 sm:self-start">
              {produit.photos?.length > 0 && !brokenPhotos.has(produit.photos[activePhoto]) ? (
                <>
                  <img
                    ref={photoPrincipale}
                    data-photo-article
                    style={{
                      viewTransitionName: NOM_PHOTO_ARTICLE,
                      // La photo déjà connue reste derrière, le temps que la
                      // grande arrive : aucun passage par le blanc.
                      backgroundImage:
                        activePhoto === 0 && apercu ? `url("${apercu}")` : undefined,
                    }}
                    src={photo(produit.photos[activePhoto], LARGEUR.grande)}
                    alt={produit.nom}
                    onError={() =>
                      setBrokenPhotos((prev) => new Set(prev).add(produit.photos[activePhoto]))
                    }
                    className="aspect-square w-full rounded-xl bg-white bg-contain bg-center bg-no-repeat object-contain p-3 [background-clip:content-box] [background-origin:content-box]"
                  />
                  {produit.photos.length > 1 && (
                    <div className="rail mt-3 gap-2 p-0.5">
                      {produit.photos.map((url, idx) => (
                        <button
                          key={url}
                          onClick={() => setActivePhoto(idx)}
                          aria-label={`Photo ${idx + 1}`}
                          aria-pressed={idx === activePhoto}
                          className={`h-16 w-16 overflow-hidden rounded-md bg-white ${
                            idx === activePhoto ? 'ring-2 ring-primary' : 'opacity-75 hover:opacity-100'
                          }`}
                        >
                          {/* Vignette de galerie : la photo principale, elle,
                              reste chargée immédiatement. */}
                          <img
                            src={photo(url, LARGEUR.vignette)}
                            alt=""
                            className="h-full w-full object-contain p-1"
                            loading="lazy"
                            decoding="async"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="flex aspect-square w-full items-center justify-center rounded-lg border bg-muted">
                  <ImageOff className="h-8 w-8 text-muted-foreground" />
                </div>
              )}
            </div>

            <div className="min-w-0">
              {categorie && (
                <Link
                  to={`/boutique/categorie/${categorie.id}`}
                  className="text-sm text-primary-emphasis hover:underline"
                >
                  {categorie.nom}
                </Link>
              )}
              <h1 className="mt-1 break-words text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">{produit.nom}</h1>
              <p className="mt-3 font-display text-3xl font-extrabold tabular-nums leading-none text-foreground sm:text-4xl">
                {prixPourQuantite(paliers, produit.prix_unitaire_fcfa, quantite).toLocaleString(
                  'fr-FR',
                )}{' '}
                FCFA
                <span className="ml-1 font-sans text-sm font-normal text-muted-foreground">par pièce</span>
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                <Badge variant={produit.stock_disponible === 'rupture' ? 'destructive' : 'secondary'}>
                  {STOCK_LABELS[produit.stock_disponible]}
                </Badge>
                {produit.categorie && <Badge variant="outline">{produit.categorie}</Badge>}
                {produit.origine && <OrigineProduitBadge origine={produit.origine} />}
              </div>

              {produit.origine && (
                <p className="mt-3 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
                  {ORIGINE_PRODUIT_DESCRIPTIONS[produit.origine]}
                </p>
              )}

              {produit.description && (
                <p className="mt-4 whitespace-pre-line break-words text-sm text-foreground">
                  {produit.description}
                </p>
              )}

              {/* Même règle qu'ailleurs : on ne montre pas un chiffre qu'on ne
                  peut pas tenir. Le fret de groupage se dit, il ne s'estime pas. */}
              {produit.mode_acheminement === 'groupage' && <FretApresVerification />}

              {/* La fiche technique relevée chez le fournisseur. Elle est
                  courte et factuelle — matière, emballage, poids — donc elle
                  passe en pastilles plutôt qu'en paragraphe : c'est ce qu'un
                  acheteur cherche du regard avant de lire quoi que ce soit. */}
              {(matiereLisible(produit.matiere) || produit.emballage || produit.poids_produit_g) && (
                <dl className="mt-4 flex flex-wrap gap-2">
                  {matiereLisible(produit.matiere) && (
                    <div className="rounded-md border bg-muted/40 px-2.5 py-1.5">
                      <dt className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        Matière
                      </dt>
                      <dd className="text-sm text-foreground">{matiereLisible(produit.matiere)}</dd>
                    </div>
                  )}
                  {produit.emballage && (
                    <div className="rounded-md border bg-muted/40 px-2.5 py-1.5">
                      <dt className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        Emballage
                      </dt>
                      <dd className="text-sm text-foreground">{produit.emballage}</dd>
                    </div>
                  )}
                  {produit.poids_produit_g ? (
                    <div className="rounded-md border bg-muted/40 px-2.5 py-1.5">
                      <dt className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        Poids
                      </dt>
                      <dd className="text-sm tabular-nums text-foreground">
                        {produit.poids_produit_g >= 1000
                          ? `${(produit.poids_produit_g / 1000).toFixed(2)} kg`
                          : `${Math.round(produit.poids_produit_g)} g`}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              )}

              {/* Les caractéristiques chiffrées — poids, encombrement, commande
                  minimum, acheminement, provenance. Elles n'étaient que sur la
                  fiche Pro, alors qu'un particulier en a autant besoin : il veut
                  savoir ce qu'il reçoit, quand, et combien ça pèse.

                  Ce bloc reprend le délai de livraison, qui s'affichait avant en
                  ligne isolée au-dessus. Le laisser aux deux endroits aurait
                  donné deux fois la même information à deux endroits différents. */}
              <VideoProduit url={produit.video_url} affiche={produit.photos?.[0]} />

              <FicheTechnique
                poids_unitaire_g={produit.poids_unitaire_g}
                volume_unitaire_cm3={produit.volume_unitaire_cm3}
                unite_vente={produit.unite_vente}
                quantite_minimum={produit.quantite_minimum}
                mode_acheminement={produit.mode_acheminement}
                delai_livraison_estime={produit.delai_livraison_estime}
                origine={produit.origine}
              />

              {produit.quantite_minimum > 1 && (
                <p className="mt-4 rounded-md border border-primary/30 bg-primary/5 p-3 text-xs text-foreground">
                  Vendu par lot de <strong>{produit.quantite_minimum}</strong> minimum. Grouper les
                  pièces dans un même envoi divise les frais de transport et d'assurance : c'est ce
                  qui rend ce prix unitaire possible.
                </p>
              )}

              {paliers.length > 1 && (
                <div className="mt-4">
                  <GrilleDeGros paliers={paliers} quantiteChoisie={quantite} />
                </div>
              )}

              <div className="mt-6">
                <ChoixDeclinaison
                  produitId={produit.id}
                  onChoix={setDeclinaison}
                  onNombre={setNbDeclinaisons}
                />
              </div>

              <div className="mt-6 flex items-center gap-3">
                <div className="flex items-center rounded-md border">
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={quantite <= produit.quantite_minimum}
                    onClick={() => setQuantite((q) => Math.max(produit.quantite_minimum, q - 1))}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <span className="w-10 text-center text-sm font-medium">{quantite}</span>
                  <Button variant="ghost" size="icon" onClick={() => setQuantite((q) => q + 1)}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                <Button variant="outline" size="icon" onClick={handleToggleFavori} disabled={favoriBusy}>
                  <Heart className={`h-4 w-4 ${isFavori ? 'fill-primary text-primary-emphasis' : ''}`} />
                </Button>
              </div>

              {/* SOUS LE POUCE, TOUJOURS.
                  Sur téléphone, il fallait dérouler la description entière pour
                  atteindre « Acheter ». La barre colle au bas de l'écran tant que
                  sa vraie place n'est pas atteinte, puis s'y pose. */}
              <div className="sticky bottom-[calc(var(--hauteur-barre,0px)+env(safe-area-inset-bottom))] z-20 -mx-4 mt-3 grid grid-cols-2 gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 px-3"
                  onClick={handleAddToCart}
                  disabled={produit.stock_disponible === 'rupture' || choixIncomplet}
                >
                  <ShoppingCart className="mr-2 h-4 w-4" />
                  Ajouter
                  <span className="max-sm:sr-only">au panier</span>
                </Button>
                <Button
                  size="lg"
                  className="h-12 px-3"
                  onClick={handleBuyNow}
                  disabled={produit.stock_disponible === 'rupture' || choixIncomplet}
                >
                  Acheter maintenant
                </Button>
              </div>

              <AvisProduit produitId={produit.id} />
            </div>
          </div>

          {/* Hors de la grille à deux colonnes, donc sur toute la largeur :
              c'est le bas de page, l'endroit où le visiteur qui n'a pas été
              convaincu cherche autre chose plutôt que de fermer l'onglet. */}
          <ArticlesSimilaires
            produitId={produit.id}
            espace="grand_public"
            categorieGpId={produit.categorie_gp_id}
            prixReference={produit.prix_unitaire_fcfa}
          />
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
