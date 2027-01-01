import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import SiteFooter from '@/components/SiteFooter';
import { supabase, CATEGORIES_GP_TABLE, PRODUITS_PUBLIC_VIEW, type CategorieGP, type Produit } from '@/lib/supabase';
import { Skeleton } from '@/components/ui/skeleton';
import { ProductCardGP } from '@/pages/CatalogueGrandPublic';
import { useReferencement } from '@/hooks/useReferencement';
import { photo, LARGEUR } from '@/lib/photo';

export default function CatalogueCategorieGP() {
  const { categorieId } = useParams<{ categorieId: string }>();
  const [categorie, setCategorie] = useState<CategorieGP | null>(null);
  const [produits, setProduits] = useState<Produit[]>([]);
  const [loading, setLoading] = useState(true);

  /*
   * Le titre vient du rayon lui-même : « Beauté & Soins », « Électronique ».
   * Ce sont ces mots-là qu'on tape dans un moteur, pas le nom de la maison.
   *
   * Le nombre d'articles entre dans la description parce qu'il est vrai et
   * qu'il se vérifie d'un coup d'œil sur la page. Un chiffre annoncé dans un
   * résultat de recherche et démenti par la page fait repartir le visiteur.
   */
  useReferencement(
    categorie
      ? {
          titre: `${categorie.nom} — Boutique`,
          description:
            produits.length > 0
              ? `${produits.length} article${produits.length > 1 ? 's' : ''} du rayon ${categorie.nom}, importés et livrés par MayLary Group en Côte d'Ivoire.`
              : `Le rayon ${categorie.nom} de la boutique MayLary Group.`,
        }
      : {
          titre: loading ? 'Boutique' : 'Rayon introuvable',
          description: loading
            ? 'Chargement du rayon.'
            : "Ce rayon n'existe pas ou n'est plus proposé.",
          horsIndex: !loading,
        },
  );

  useEffect(() => {
    if (!categorieId) return;
    const load = async () => {
      setLoading(true);
      const [categorieRes, produitsRes] = await Promise.all([
        supabase.from(CATEGORIES_GP_TABLE).select('*').eq('id', categorieId).maybeSingle(),
        supabase
          .from(PRODUITS_PUBLIC_VIEW)
          .select('*')
          .eq('categorie_gp_id', categorieId)
          .eq('espace', 'grand_public')
          .eq('actif', true),
      ]);
      setCategorie((categorieRes.data as CategorieGP) ?? null);
      setProduits((produitsRes.data as Produit[]) ?? []);
      setLoading(false);
    };
    load();
  }, [categorieId]);

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <main className="entree-page mx-auto max-w-[1600px] px-4 pb-10 pt-4 sm:px-6">
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-8 w-64" />
            <div className="cascade grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-40 w-full" />
              ))}
            </div>
          </div>
        ) : !categorie ? (
          <p className="text-sm text-muted-foreground">Catégorie introuvable.</p>
        ) : (
          <>
            <div className="relative mb-5 flex h-44 items-end overflow-hidden rounded-xl bg-foreground sm:h-60">
              {(categorie.image_url ?? produits[0]?.photos?.[0]) && (
                <img
                  src={photo(categorie.image_url ?? produits[0].photos[0], LARGEUR.grande)}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover object-[center_30%] motion-safe:animate-[respiration_24s_ease-in-out_infinite]"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.15_0.02_250/0.9)] to-[oklch(0.15_0.02_250/0.1)]" />
              <div className="rideau relative p-5 sm:p-8">
                <h1 className="font-display text-4xl font-extrabold leading-none tracking-tight text-white sm:text-6xl">
                  {categorie.nom}
                </h1>
                {produits.length > 0 && (
                  <p className="mt-2.5 text-sm text-white/85">
                    {produits.length} article{produits.length > 1 ? 's' : ''}
                  </p>
                )}
              </div>
            </div>

            <div className="cascade grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
              {produits.map((p) => (
                <ProductCardGP key={p.id} produit={p} />
              ))}
              {produits.length === 0 && (
                <p className="col-span-full rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
                  Aucun produit disponible pour le moment dans cette catégorie.
                </p>
              )}
            </div>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
