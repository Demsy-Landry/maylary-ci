import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import SiteFooter from '@/components/SiteFooter';
import {
  supabase,
  CATEGORIES_GP_TABLE,
  PRODUITS_PUBLIC_VIEW,
  PALIERS_PRIX_PUBLIC_VIEW,
  ORIGINE_PRODUIT_LABELS,
  type CategorieGP,
  type OrigineProduit,
  type Produit,
} from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { ImageOff, ShoppingCart, PackageSearch, SlidersHorizontal } from 'lucide-react';
import SectorIllustration, { guessSector } from '@/components/illustrations/SectorIllustration';
import OrigineProduitBadge from '@/components/OrigineProduitBadge';
import { ouvrirLeDeclarant } from '@/components/AssistantDeclarant';
import { useCartGP } from '@/hooks/useCartGP';
import { cn } from '@/lib/utils';
import { photo, LARGEUR } from '@/lib/photo';
import { envolerVersPanier, preparerEnvol } from '@/lib/envol';
import { toast } from 'sonner';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';

type FiltreOrigine = 'tous' | OrigineProduit;

export default function CatalogueGrandPublic() {
  useReferencement(PAGES["/boutique"]);

  // Combien de produits par page. La vitrine ne charge JAMAIS tout le catalogue
  // d'un coup : à des milliers d'articles, cela figerait le téléphone et, passé
  // 1000 lignes, la base couperait en silence — des produits disparaîtraient.
  // On charge une page, puis « Voir plus » va chercher la suivante.
  const PAGE = 48;

  const [searchParams] = useSearchParams();
  const [categories, setCategories] = useState<CategorieGP[]>([]);
  const [produits, setProduits] = useState<Produit[]>([]);
  const [loading, setLoading] = useState(true);
  const [chargementPlus, setChargementPlus] = useState(false);
  const [aPlus, setAPlus] = useState(false);
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [filtreOrigine, setFiltreOrigine] = useState<FiltreOrigine>('tous');
  // Résultats de recherche venus de la base (null = pas de recherche en cours).
  const [resultatsRecherche, setResultatsRecherche] = useState<Produit[] | null>(null);
  const [rechercheEnCours, setRechercheEnCours] = useState(false);

  useEffect(() => {
    // L'en-tête est la seule recherche : effacée là-haut, elle l'est ici aussi.
    setSearch(searchParams.get('q') ?? '');
  }, [searchParams]);

  // La fiche article arrive pendant que l'on regarde la grille : au premier clic
  // elle est déjà là, et la photo peut s'envoler sans attendre.
  useEffect(() => {
    const minuterie = setTimeout(() => void import('@/pages/ProduitDetailGP').catch(() => {}), 1500);
    return () => clearTimeout(minuterie);
  }, []);

  // Les grilles de gros sont chargées SEULEMENT pour les produits réellement
  // affichés — jamais toutes les grilles du catalogue. On les rattache à leur
  // produit pour la carte « à partir de » et l'ajout rapide au bon palier.
  const attacherPaliers = useCallback(async (liste: Produit[]): Promise<Produit[]> => {
    if (liste.length === 0) return liste;
    const { data } = await supabase
      .from(PALIERS_PRIX_PUBLIC_VIEW)
      .select('produit_id, quantite_min, prix_unitaire_fcfa')
      .in('produit_id', liste.map((p) => p.id))
      .order('quantite_min');
    const grilles = new Map<string, { quantite_min: number; prix_unitaire_fcfa: number }[]>();
    for (const ligne of (data ?? []) as {
      produit_id: string;
      quantite_min: number;
      prix_unitaire_fcfa: number;
    }[]) {
      const arr = grilles.get(ligne.produit_id) ?? [];
      arr.push({
        quantite_min: Number(ligne.quantite_min),
        prix_unitaire_fcfa: Number(ligne.prix_unitaire_fcfa),
      });
      grilles.set(ligne.produit_id, arr);
    }
    return liste.map((p) => ({ ...p, paliers: grilles.get(p.id) ?? [] }));
  }, []);

  // Une page de produits, filtrée et paginée DANS LA BASE. `depuis` = combien
  // sont déjà chargés ; la base ne renvoie que la tranche suivante.
  const chargerPage = useCallback(
    async (depuis: number): Promise<Produit[]> => {
      let requete = supabase
        .from(PRODUITS_PUBLIC_VIEW)
        .select('*')
        .eq('espace', 'grand_public')
        .eq('actif', true);
      if (filtreOrigine !== 'tous') requete = requete.eq('origine', filtreOrigine);
      const { data } = await requete
        .order('created_at', { ascending: false })
        .range(depuis, depuis + PAGE - 1);
      const page = await attacherPaliers((data as Produit[]) ?? []);
      setAPlus(page.length === PAGE);
      return page;
    },
    [filtreOrigine, attacherPaliers],
  );

  // Les catégories : peu nombreuses, chargées une fois, indépendamment des
  // produits affichés (sinon une catégorie hors de la première page
  // disparaîtrait de la barre).
  useEffect(() => {
    void supabase
      .from(CATEGORIES_GP_TABLE)
      .select('*')
      .eq('actif', true)
      .order('ordre_affichage')
      .then(({ data }) => setCategories((data as CategorieGP[]) ?? []));
  }, []);

  // La grille : première page, rechargée quand le filtre d'origine change.
  useEffect(() => {
    let vivant = true;
    setLoading(true);
    void chargerPage(0).then((page) => {
      if (!vivant) return;
      setProduits(page);
      setLoading(false);
    });
    return () => {
      vivant = false;
    };
  }, [chargerPage]);

  const voirPlus = async () => {
    setChargementPlus(true);
    const suite = await chargerPage(produits.length);
    setProduits((prev) => [...prev, ...suite]);
    setChargementPlus(false);
  };

  // La recherche interroge la BASE sur tout le catalogue (pas seulement ce qui
  // est déjà chargé), avec un petit délai pour ne pas lancer une requête à
  // chaque touche. L'index trigramme sur le nom la garde instantanée à
  // n'importe quelle taille de catalogue.
  useEffect(() => {
    const q = search.trim();
    if (!q) {
      setResultatsRecherche(null);
      setRechercheEnCours(false);
      return;
    }
    setRechercheEnCours(true);
    const minuterie = setTimeout(() => {
      void (async () => {
        let requete = supabase
          .from(PRODUITS_PUBLIC_VIEW)
          .select('*')
          .eq('espace', 'grand_public')
          .eq('actif', true)
          .ilike('nom', `%${q}%`);
        if (filtreOrigine !== 'tous') requete = requete.eq('origine', filtreOrigine);
        const { data } = await requete.order('created_at', { ascending: false }).limit(48);
        const res = await attacherPaliers((data as Produit[]) ?? []);
        setResultatsRecherche(res);
        setRechercheEnCours(false);
      })();
    }, 300);
    return () => clearTimeout(minuterie);
  }, [search, filtreOrigine, attacherPaliers]);

  const searchResults = resultatsRecherche ?? [];

  const filtres: { valeur: FiltreOrigine; libelle: string }[] = [
    { valeur: 'tous', libelle: 'Tous' },
    { valeur: 'local', libelle: ORIGINE_PRODUIT_LABELS.local },
    { valeur: 'import_international', libelle: ORIGINE_PRODUIT_LABELS.import_international },
  ];

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <main className="entree-page mx-auto max-w-[1600px] px-4 pb-10 pt-4 sm:px-6 sm:pt-5">
        {/* LES ARTICLES DÈS LE PREMIER ÉCRAN.
            Titre, paragraphe, deuxième barre de recherche, filtres, note, puis
            trois rangées de pastilles : sur ordinateur comme sur téléphone, on
            entrait dans la boutique sans voir un seul produit. La recherche vit
            déjà dans l'en-tête, qui reste à l'écran ; les rayons tiennent sur
            une ligne qui défile ; le titre et les filtres partagent la leur. */}
        <nav aria-label="Rayons" className="rail -mx-4 gap-1 px-4 pb-4 sm:-mx-6 sm:px-6">
          {categories.map((c) => {
            const image = c.image_url ?? produits.find((p) => p.categorie_gp_id === c.id)?.photos?.[0];
            return (
              <Link
                key={c.id}
                to={`/boutique/categorie/${c.id}`}
                className="group flex w-[5.4rem] flex-col items-center gap-2 rounded-lg py-1.5 text-center sm:w-[6.4rem]"
              >
                <span className="cadre-zoom block h-16 w-16 rounded-full bg-primary/15 ring-2 ring-transparent ring-offset-2 ring-offset-background transition-shadow group-hover:ring-primary sm:h-[4.5rem] sm:w-[4.5rem]">
                  {image ? (
                    <img
                      src={photo(image, LARGEUR.vignette)}
                      alt=""
                      className="h-full w-full object-cover"
                      decoding="async"
                    />
                  ) : (
                    <SectorIllustration sector={guessSector(c.nom)} className="h-full w-full p-3" />
                  )}
                </span>
                <span className="text-xs font-medium leading-tight text-foreground group-hover:text-primary-emphasis">
                  {c.nom}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {search.trim() ? `« ${search.trim()} »` : 'La boutique'}
          </h1>
          <div className="rail max-w-full gap-1 rounded-full bg-muted p-1" role="group" aria-label="Provenance">
            {filtres.map((f) => (
              <button
                key={f.valeur}
                type="button"
                aria-pressed={filtreOrigine === f.valeur}
                onClick={() => setFiltreOrigine(f.valeur)}
                className={cn(
                  'whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-all',
                  filtreOrigine === f.valeur
                    ? 'bg-foreground text-background shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {f.libelle}
              </button>
            ))}
          </div>
        </div>
        {/* L'explication n'apparaît que sous le filtre qu'elle explique. */}
        {filtreOrigine === 'import_international' && (
          <p className="mb-4 max-w-prose text-sm text-muted-foreground">
            Ces articles sont commandés à l’étranger pour vous : le prix est négocié à la source, et
            la livraison prend plus de temps qu’un article déjà en stock local.
          </p>
        )}

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="aspect-[3/4] w-full" />
            ))}
          </div>
        ) : search.trim() ? (
          <div>
            <p className="mb-3 text-sm text-muted-foreground">
              {rechercheEnCours && resultatsRecherche === null
                ? 'Recherche…'
                : `${searchResults.length} article${searchResults.length > 1 ? 's' : ''}`}
            </p>
            {rechercheEnCours && resultatsRecherche === null ? (
              <div className="cascade grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <Skeleton key={i} className="h-56 w-full" />
                ))}
              </div>
            ) : searchResults.length === 0 ? (
              /* Une recherche vide n'est pas une impasse : c'est le moment où
                 la maison a quelque chose à offrir que la boutique n'a pas.
                 Le catalogue en ligne est une vitrine ; le métier, c'est
                 d'aller chercher. */
              <div className="rounded-lg border border-dashed p-8 text-center">
                <PackageSearch className="mx-auto h-8 w-8 text-primary-emphasis" />
                <p className="mt-3 font-display text-base font-bold text-foreground">
                  Ce n’est pas en boutique. Ça ne veut pas dire qu’on ne peut pas l’avoir.
                </p>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  Notre catalogue en ligne est une vitrine. Le Déclarant peut chercher
                  « {search.trim()} » directement chez nos fournisseurs et lancer une recherche
                  de sourcing : vous recevez un prix rendu Abidjan, droits et livraison compris.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <Button
                    onClick={() =>
                      ouvrirLeDeclarant(
                        `Je cherche « ${search.trim()} ». Ce n'est pas dans votre boutique : pouvez-vous le chercher chez vos fournisseurs ?`,
                      )
                    }
                  >
                    Faire chercher par Le Déclarant
                  </Button>
                  <Button asChild variant="outline">
                    <Link to={`/boutique/sourcing?designation=${encodeURIComponent(search.trim())}`}>
                      Remplir une demande de sourcing
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="cascade grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                {searchResults.map((p) => (
                  <ProductCardGP key={p.id} produit={p} />
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {produits.length > 0 ? (
              <div>
                <div className="cascade grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
                  {produits.map((p) => (
                    <ProductCardGP key={p.id} produit={p} />
                  ))}
                </div>

                {/* La suite du catalogue ne se charge qu'à la demande : la page
                    reste légère même avec des milliers d'articles. */}
                {aPlus && (
                  <div className="mt-6 flex justify-center">
                    <Button variant="outline" onClick={() => void voirPlus()} disabled={chargementPlus}>
                      {chargementPlus ? 'Chargement…' : 'Voir plus de produits'}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-6 rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
                Aucun produit dans cette sélection pour le moment.
              </p>
            )}
          </>
        )}

        {/* Le catalogue ne pourra jamais tout contenir : plutôt que de laisser
            repartir un client bredouille, on lui ouvre une porte. */}
        <section
          className="relative mt-14 overflow-hidden rounded-xl bg-foreground text-white"
          data-revele
        >
          <img
            src="/visuels/sourcing-entrepot.webp"
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-foreground via-foreground/80 to-foreground/20" />
          <div className="relative max-w-2xl px-5 py-10 sm:px-10 sm:py-14">
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              Pas en boutique ? On va le chercher.
            </h2>
            <p className="mt-3 leading-relaxed text-white/85">
              Décrivez-nous l’article : nous le cherchons chez nos fournisseurs et vous annonçons un
              prix ferme, transport et assurance compris. Vous décidez ensuite.
            </p>
            <Button asChild size="lg" className="mt-6">
              <Link to="/boutique/sourcing">Demander un article</Link>
            </Button>
          </div>
        </section>

        {/* La marketplace ne se remplit que si les entreprises savent qu'elle
            existe, et ce qu'elle leur coûte. */}
        <section className="mt-10 flex flex-wrap items-center justify-between gap-5 border-t pt-8">
          <div className="max-w-xl">
            <h2 className="font-display text-xl font-bold text-foreground">
              Vous êtes une entreprise ivoirienne ?
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Vendez ici. L’inscription et la publication de votre catalogue sont gratuites : nous ne
              prenons une commission que sur les ventes que nous vous apportons.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/vendre">Ouvrir ma boutique</Link>
          </Button>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export function ProductCardGP({ produit }: { produit: Produit }) {
  const { addItem } = useCartGP();
  const [imgError, setImgError] = useState(false);
  const enRupture = produit.stock_disponible === 'rupture';

  const handleQuickAdd = (e: MouseEvent<HTMLButtonElement>) => {
    /* UN ARTICLE À DÉCLINER NE S'AJOUTE PAS DEPUIS LA LISTE.
       Sans taille ni couleur, la commande partirait au fournisseur avec la
       première déclinaison venue — c'est exactement le défaut qu'on corrige.
       On ne bloque pas le clic : on le laisse suivre le lien vers la fiche, où
       le choix est possible. Un bouton qui ne fait rien passerait pour cassé. */
    if (produit.choix_requis) return;
    e.preventDefault();
    e.stopPropagation();
    // Les articles vendus par lot entrent au panier à leur quantité minimum.
    const quantite = Math.max(1, produit.quantite_minimum ?? 1);
    addItem(
      {
        produit_id: produit.id,
        nom: produit.nom,
        prix_unitaire_fcfa: produit.prix_unitaire_fcfa,
        photo: produit.photos?.[0] ?? null,
        quantite_minimum: quantite,
        paliers: produit.paliers ?? [],
        mode_acheminement: produit.mode_acheminement,
      },
      quantite,
    );
    envolerVersPanier(e.currentTarget.closest('a')?.querySelector('img'));
    toast.success(
      quantite > 1 ? `Lot de ${quantite} ajouté à votre panier.` : 'Ajouté à votre panier.',
    );
  };

  const dernierPalier = (produit.paliers?.length ?? 0) > 1 ? produit.paliers!.at(-1)! : null;

  return (
    <Link
      to={`/boutique/produit/${produit.id}`}
      onClick={(e) => preparerEnvol(e.currentTarget, produit.id)}
      className="carte-reactive groupe-zoom group relative flex flex-col overflow-hidden rounded-lg bg-card shadow-[0_1px_2px_oklch(0.19_0.02_250/0.1)]"
    >
      <div className="cadre-zoom relative aspect-square w-full bg-white p-2">
        {produit.photos?.[0] && !imgError ? (
          <img
            src={photo(produit.photos[0], LARGEUR.carte)}
            alt={produit.nom}
            onError={() => setImgError(true)}
            className={`h-full w-full object-contain ${enRupture ? 'opacity-45' : ''}`}
            /* Un rayon affiche quarante-huit cartes. Sans cela, quarante-huit
             * photos partent en même temps et se disputent la ligne avec le
             * reste de la page. Le navigateur charge quand même tout de suite
             * celles qui sont déjà à l'écran. */
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-muted">
            <ImageOff className="h-6 w-6 text-muted-foreground" />
          </div>
        )}
        {enRupture && (
          <Badge variant="destructive" className="absolute left-2 top-2 text-[11px]">
            Rupture
          </Badge>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <p className="line-clamp-2 text-sm leading-snug text-foreground">{produit.nom}</p>
        {produit.origine && (
          <OrigineProduitBadge origine={produit.origine} taille="compacte" className="mt-1.5" />
        )}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2.5">
          <div className="min-w-0">
            <p className="whitespace-nowrap font-display text-lg font-bold leading-none tabular-nums text-foreground sm:text-xl">
              {produit.prix_unitaire_fcfa.toLocaleString('fr-FR')}
              <span className="ml-1 font-sans text-[11px] font-normal text-muted-foreground">FCFA</span>
            </p>
            {/* Une seule ligne d'appoint : le lot s'il y en a un, sinon le gros. */}
            {(produit.quantite_minimum > 1 || dernierPalier) && (
              <p className="mt-1.5 text-[11px] leading-tight text-muted-foreground">
                {produit.quantite_minimum > 1 && <>Par lot de {produit.quantite_minimum}</>}
                {produit.quantite_minimum > 1 && dernierPalier && <br />}
                {dernierPalier && (
                  <span className="font-medium text-emerald-700">
                    {dernierPalier.prix_unitaire_fcfa.toLocaleString('fr-FR')} dès{' '}
                    {dernierPalier.quantite_min} pièces
                  </span>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={enRupture}
            aria-label={
              produit.choix_requis
                ? `Choisir la taille ou la couleur : ${produit.nom}`
                : `Ajouter au panier : ${produit.nom}`
            }
            title={produit.choix_requis ? 'Choisir une déclinaison' : 'Ajouter au panier'}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-110 active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {produit.choix_requis ? (
              <SlidersHorizontal className="h-[1.1rem] w-[1.1rem]" aria-hidden />
            ) : (
              <ShoppingCart className="h-[1.1rem] w-[1.1rem]" aria-hidden />
            )}
          </button>
        </div>
      </div>
    </Link>
  );
}
