import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  supabase,
  STORAGE_PUBLIC_URL,
  PRODUIT_PHOTOS_BUCKET,
  PRODUITS_PUBLIC_VIEW,
  CATEGORIES_GP_TABLE,
  type CategorieGP,
} from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { useFondDeBarre } from '@/hooks/useFondDeBarre';
import { LogoMaylary } from '@/components/MarqueMaylary';
import SiteFooter from '@/components/SiteFooter';
import SystemeIntelligent from '@/components/SystemeIntelligent';
import ImageOuverture from '@/components/ImageOuverture';
import MenuServices from '@/components/MenuServices';
import TableauArticles from '@/components/TableauArticles';
import TraverseeMarchandise from '@/components/TraverseeMarchandise';
import { photo as photoReduite, LARGEUR } from '@/lib/photo';
import { preparerEnvol } from '@/lib/envol';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';
import {
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Truck,
  Users,
  Store,
  Ship,
  Plane,
  PackageSearch,
  Scale,
  Search,
} from 'lucide-react';

/**
 * La page de couverture.
 *
 * Deuxième version, après trois reproches du fondateur, tous fondés.
 *
 * **« C'est pas fast. »** La première version chargeait trente-deux vignettes
 * sectorielles de 150 à 350 ko dans un bandeau défilant, plus trois photos de
 * mode, six de service et deux fonds pleine page : plusieurs mégaoctets avant
 * même le premier défilement, sur une liaison mobile abidjanaise. Ici, une
 * seule image est chargée en priorité — celle de l'ouverture. Tout le reste
 * est différé, et le bandeau défilant réutilise exactement les photos déjà
 * affichées dans la grille : il ne coûte pas un octet de plus.
 *
 * **« Le TEC, c'est de l'interne. »** Exact. La liquidation douanière et les
 * six mille positions tarifaires impressionnent un confrère et n'intéressent
 * pas quelqu'un qui veut acheter un réfrigérateur. Cette page ne parle plus
 * que de ce que le visiteur peut faire.
 *
 * **« Le marketplace, c'est par là que MayLary se fera connaître. »** C'est
 * l'axe de la page. Le premier écran mène à la boutique, le deuxième montre de
 * vrais produits avec de vrais prix, et le troisième explique pourquoi payer
 * en ligne ici est sûr. Le transit passe après, en une bande sobre — il reste
 * le métier, il n'est plus la porte d'entrée.
 */

const photo = (nom: string) => `${STORAGE_PUBLIC_URL}/${PRODUIT_PHOTOS_BUCKET}/accueil/${nom}`;

interface Vitrine {
  id: string;
  nom: string;
  prix_unitaire_fcfa: number;
  photos: string[] | null;
  categorie_gp_id: string | null;
  marchands_vendeurs: number | null;
}

/**
 * Choisir ce qu'on met en devanture.
 *
 * POURQUOI PAS « LES PLUS RÉCENTS »
 *
 * La vitrine prenait les douze derniers articles créés. Le résultat dépendait
 * donc de ce qu'on avait importé la veille : après une soirée passée à garnir
 * la quincaillerie, la page d'accueil est devenue un magasin d'outillage. Le
 * fondateur l'a vu tout de suite — « il n'y a que des articles de mécanique ».
 *
 * Une devanture ne dit pas ce qui vient d'arriver. Elle dit ce que la maison
 * vend, et elle doit le dire en douze images.
 *
 * DEUX RÈGLES, DANS CET ORDRE
 *
 * D'abord la VARIÉTÉ : on tourne entre les rayons, un article chacun, puis on
 * recommence. Aucun rayon ne peut occuper la vitrine à lui seul, même s'il
 * contient la moitié du catalogue.
 *
 * Ensuite la QUALITÉ : dans chaque rayon, on prend d'abord l'article que le
 * plus de marchands revendent. C'est le seul signal de validation dont on
 * dispose, et il vaut mieux que l'ancienneté — un oxymètre revendu par trois
 * cent trente-trois boutiques a fait ses preuves, un article importé hier n'a
 * rien prouvé du tout.
 */
function vitrineVariee(tous: Vitrine[], combien: number): Vitrine[] {
  const parRayon = new Map<string, Vitrine[]>();
  for (const p of tous) {
    const cle = p.categorie_gp_id ?? 'sans-rayon';
    const liste = parRayon.get(cle) ?? [];
    liste.push(p);
    parRayon.set(cle, liste);
  }
  // Le mieux validé en tête de chaque rayon.
  for (const liste of parRayon.values()) {
    liste.sort((a, b) => (b.marchands_vendeurs ?? 0) - (a.marchands_vendeurs ?? 0));
  }

  const files = [...parRayon.values()];
  const choisis: Vitrine[] = [];
  let rang = 0;
  // Un tour de table : un article par rayon, puis on recommence. On s'arrête
  // quand la vitrine est pleine ou qu'il n'y a plus rien à prendre.
  while (choisis.length < combien && files.some((f) => f.length > rang)) {
    for (const f of files) {
      if (choisis.length >= combien) break;
      if (f.length > rang) choisis.push(f[rang]);
    }
    rang++;
  }
  return choisis;
}

const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;

export default function Couverture() {
  useReferencement(PAGES["/"]);

  /* L'ouverture est une photographie sombre : la bande système doit l'être
     aussi, sans quoi l'écran commence par un bandeau crème au-dessus de
     l'image. Même valeur que `bg-foreground`, qui habille la section. */
  useFondDeBarre('oklch(0.19 0.02 250)');

  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [produits, setProduits] = useState<Vitrine[] | null>(null);
  const [categories, setCategories] = useState<CategorieGP[]>([]);
  const [photosDeRayon, setPhotosDeRayon] = useState<Map<string, string>>(new Map());
  const [recherche, setRecherche] = useState('');
  /* LES IMAGES QUI NE RÉPONDENT PAS.
     La vitrine n'avait aucun repli : une photo qui échoue laissait un cadre
     vide, et le fondateur a vu des articles sans image. Une image distante
     échoue pour des raisons qu'on ne maîtrise pas — le fournisseur retire un
     fichier, la liaison coupe au mauvais moment. Ce qu'on maîtrise, c'est ce
     qu'on montre à la place : jamais un trou. */
  const [imagesCassees, setImagesCassees] = useState<Set<string>>(new Set());
  const marquerCassee = (url: string) =>
    setImagesCassees((s) => (s.has(url) ? s : new Set(s).add(url)));

  useEffect(() => {
    // Deux lectures légères et une seule fois. La vitrine n'a pas besoin de
    // tout le catalogue : huit articles suffisent à prouver qu'il existe.
    void Promise.all([
      supabase
        .from(PRODUITS_PUBLIC_VIEW)
        .select('id, nom, prix_unitaire_fcfa, photos, categorie_gp_id, marchands_vendeurs')
        .eq('espace', 'grand_public')
        .not('photos', 'is', null)
        // On ramène large pour pouvoir CHOISIR : la variété se construit ici,
        // pas dans la requête. Quatre-vingts lignes de quatre colonnes légères
        // coûtent moins qu'une image, et permettent de couvrir tous les rayons.
        .order('marchands_vendeurs', { ascending: false, nullsFirst: false })
        .limit(80),
      supabase
        .from(CATEGORIES_GP_TABLE)
        .select('id, nom, image_url, ordre_affichage, actif, created_at, updated_at')
        .eq('actif', true)
        .order('ordre_affichage'),
    ]).then(([p, c]) => {
      // Douze : une grille de tuiles se juge pleine. Huit laissaient une
      // dernière rangée à moitié vide sur grand écran, et une vitrine à trous
      // se lit comme un stock qui s'épuise.
      setProduits(
        vitrineVariee(((p.data as Vitrine[]) ?? []).filter((x) => x.photos?.length), 12),
      );
      setCategories((c.data as CategorieGP[]) ?? []);
      const parRayon = new Map<string, string>();
      for (const x of (p.data as Vitrine[]) ?? [])
        if (x.categorie_gp_id && x.photos?.[0] && !parRayon.has(x.categorie_gp_id))
          parRayon.set(x.categorie_gp_id, x.photos[0]);
      setPhotosDeRayon(parRayon);
    });
  }, []);

  /* Le tableau tourne sur les mêmes articles que la vitrine, rayon après rayon. */
  const tableau = useMemo(
    () =>
      (produits ?? []).map((p) => ({
        id: p.id,
        nom: p.nom,
        prix: p.prix_unitaire_fcfa,
        rayon: categories.find((c) => c.id === p.categorie_gp_id)?.nom ?? '',
      })),
    [produits, categories],
  );

  const rail = useRef<HTMLDivElement>(null);
  const defiler = (sens: 1 | -1) =>
    rail.current?.scrollBy({ left: sens * rail.current.clientWidth * 0.7, behavior: 'smooth' });

  const chercher = (e: React.FormEvent) => {
    e.preventDefault();
    const q = recherche.trim();
    void navigate(q ? `/boutique?q=${encodeURIComponent(q)}` : '/boutique');
  };

  return (
    <div className="min-h-screen bg-background">
      {/* ---------- Bandeau flottant ---------- */}
      <header className="absolute inset-x-0 top-0 z-20 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-screen-xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" aria-label="MayLary Group, accueil">
            {/* `whitespace-nowrap` : le bandeau a gagné le bouton « Services »,
                et sur un téléphone de 390 px le nom de la marque se coupait
                entre « MayLary » et « Group ». Un nom qui passe à la ligne se
                lit comme deux mots. */}
            <LogoMaylary
              className="whitespace-nowrap font-display text-white"
              tailleMarque="h-8 w-8 sm:h-9 sm:w-9"
              tailleTexte="text-base sm:text-lg"
            />
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            {/* HUIT MÉTIERS, DEUX PORTES : LE COMPTE N'Y ÉTAIT PAS.
                Cet en-tête menait à la boutique et à la page de présentation
                des services — rien d'autre. Importer, Exporter, l'Espace Pro,
                le Sourcing, les Achats groupés, Vendre, Le Déclarant : sept
                métiers n'avaient AUCUN accès depuis la page d'accueil, la
                seule que voit un visiteur qui arrive par le nom de domaine.

                Le panneau latéral existait déjà et sert toutes les autres
                pages. Il manquait ici, précisément là où il manquait le plus.

                La page de présentation reste accessible : le panneau ouvre les
                métiers un par un, « Nos services » les raconte ensemble. Les
                deux ne font pas le même travail. */}
            <MenuServices surFondSombre />
            <Link
              to="/boutique"
              className="hidden rounded-md px-3 py-2 text-sm font-medium text-white/85 transition hover:text-white sm:block"
            >
              Boutique
            </Link>
            <Link
              to="/services"
              className="hidden rounded-md px-3 py-2 text-sm font-medium text-white/85 transition hover:text-white sm:block"
            >
              Nos services
            </Link>
            {/* La couverture est la seule page qui affichait « Se connecter »
                sans jamais regarder si quelqu'un l'était. Un client déjà
                connecté y lisait donc qu'il ne l'était pas, cliquait, et
                retombait sur l'écran de connexion — de quoi douter d'avoir
                jamais eu un compte. */}
            {user ? (
              <Button asChild size="sm" variant="secondary">
                <Link to={isAdmin ? '/admin' : '/mon-compte'}>
                  {isAdmin ? 'Administration' : 'Mon compte'}
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="secondary">
                <Link to="/boutique/compte">Se connecter</Link>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* ---------- Ouverture ----------
          Une seule image chargée en priorité sur toute la page. Le reste vient
          après, et seulement quand il approche de l'écran. */}
      {/* PLEINE HAUTEUR D'ÉCRAN, ET `svh` PLUTÔT QUE `vh`.
          L'ouverture s'arrêtait à 34 rem : sur un téléphone de 844 px elle en
          occupait 661, et laissait une bande claire sous la photographie avant
          la section suivante. Le premier écran d'un groupe ne se termine pas
          sur un blanc.

          `svh` — la « petite » hauteur d'écran, barres du navigateur DÉPLOYÉES.
          Avec `vh`, la bannière est dimensionnée sur l'écran barres repliées :
          au chargement, quand elles sont visibles, le bas est coupé et le
          bouton « Chercher » peut tomber hors de vue. Avec `svh` elle tient
          toujours, au prix d'un léger vide quand les barres se replient — un
          vide que la photographie remplit, puisqu'elle déborde déjà. */}
      {/* SUR ORDINATEUR AUSSI, ET C'ÉTAIT LE DÉFAUT.
          `sm:min-h-[86vh]` ramenait l'ouverture à 86 % de l'écran dès qu'on
          quittait le téléphone : sur un moniteur de 1080 px, cent cinquante
          pixels de section suivante montraient déjà le bas, et la
          photographie s'arrêtait avant le bord. Le premier écran d'un groupe
          se tient sur un écran entier, quel que soit l'écran. */}
      <section className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden bg-foreground">
        {/* L'image d'ouverture est servie par le site, pas par le stockage
            distant : même origine, une connexion de moins à ouvrir, et elle
            arrive avant tout le reste. C'est le premier écran d'un groupe —
            il n'a pas le droit d'être lent. */}
        <ImageOuverture
          src="/visuels/fret-aerien-abidjan.jpg"
          alt=""
          largeur={1168}
          hauteur={784}
          className="absolute inset-0 h-full w-full scale-105 object-cover object-[60%_center] sm:object-[center_58%] motion-safe:animate-[respiration_24s_ease-in-out_infinite]"
        />
        {/* Deux voiles superposés plutôt qu'un seul aplat : le premier assure
            la lisibilité du texte à gauche, le second rattache le bas de
            l'image au fond de la page. La photographie reste visible — c'est
            elle qui dit le métier. */}
        {/* LES VOILES SE RESSERRENT QUAND L'ÉCRAN S'ÉLARGIT.
            Ils étaient réglés pour un téléphone, où le texte occupe toute la
            largeur : il faut assombrir partout pour qu'il reste lisible. Sur
            un moniteur, ce même réglage laissait la photographie à 75 % de
            voile en son milieu et à 60 % en haut — l'avion, les conteneurs,
            le chariot élévateur disparaissaient sous le gris, et il ne
            restait qu'une bande claire au centre. D'où l'impression, juste,
            d'une image « centrée » qui n'occupe pas l'écran.
            Elle l'occupait ; on ne la voyait plus.

            À partir de `sm`, le voile horizontal s'éteint dès 45 % — juste
            après la colonne de texte — et le voile vertical s'allège. Le
            contraste du titre est conservé là où il y a du titre, et la
            photographie reprend les deux tiers droits de l'écran. */}
        <div className="absolute inset-0 bg-gradient-to-r from-foreground/95 via-foreground/75 to-foreground/20 sm:via-foreground/70 sm:via-45% sm:to-foreground/5" />
        <div className="absolute inset-0 bg-gradient-to-t from-foreground/60 via-transparent to-foreground/40 sm:from-foreground/45 sm:to-foreground/20" />
        {/* Le bandeau flotte AU-DESSUS de cette ouverture : le dégagement du haut
            suit l'encoche, sinon le logo vient se poser sur le titre. */}
        <div className="relative mx-auto flex w-full max-w-screen-xl flex-1 flex-col justify-between gap-8 px-4 pb-[calc(1.25rem+var(--hauteur-barre,0px))] pt-[calc(5.5rem+env(safe-area-inset-top))] sm:px-6 sm:pb-[4.75rem] sm:pt-28">
          {/* `rideau` plutôt que `data-revele` : ce bloc est déjà à l'écran
              quand la page arrive. Il lui faut une entrée au montage,
              échelonnée dans l'ordre de lecture. */}
          <div className="rideau max-w-3xl">
            <h1 className="font-display text-[2.7rem] font-extrabold leading-[0.98] tracking-tight text-white sm:text-7xl">
              Le monde produit.
              <span className="mt-1 block text-primary">Nous vous l’apportons.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
              Nous achetons à la source, nous groupons, nous dédouanons et nous livrons partout en
              Côte d’Ivoire.
            </p>

            {/* La recherche mène directement à la boutique : c'est le geste
                naturel de quelqu'un qui arrive sur un site marchand. */}
            <form onSubmit={chercher} className="mt-6 flex max-w-lg gap-2" role="search">
              <label htmlFor="recherche-accueil" className="sr-only">
                Rechercher un produit
              </label>
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  id="recherche-accueil"
                  value={recherche}
                  onChange={(e) => setRecherche(e.target.value)}
                  placeholder="Montre, perceuse, sac…"
                  className="h-12 w-full rounded-md bg-white pl-9 pr-3 text-base text-foreground shadow-lg outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>
              <Button type="submit" size="lg" className="h-12 shrink-0 text-base">
                Chercher
              </Button>
            </form>
          </div>

          {/* La place du tableau est réservée avant que les articles n'arrivent :
              sans cela, le titre remonterait d'un coup à leur arrivée. */}
          <div className="min-h-[9.5rem] sm:min-h-[10.5rem] lg:min-h-[13rem]">
            {tableau.length > 0 && <TableauArticles articles={tableau} />}
          </div>
        </div>
      </section>

      {/* ---------- Les rayons, puis les articles ---------- */}
      <section className="mx-auto max-w-screen-xl px-4 pt-14 sm:px-6 sm:pt-20">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <h2 className="max-w-xl font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
            Entrez par le rayon qui vous intéresse
          </h2>
          <Link
            to="/boutique"
            className="group inline-flex items-center gap-1.5 font-semibold text-primary-emphasis"
          >
            Tout le catalogue
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>

        {/* UNE MOSAÏQUE, ET NON UNE GRILLE ÉGALE.
            Quatorze tuiles identiques se parcourent sans s'arrêter. Les deux
            premiers rayons prennent quatre cases : l'œil a un point d'entrée,
            et le reste s'organise autour. */}
        <div
          className="mt-8 grid grid-flow-dense auto-rows-[7.5rem] grid-cols-2 gap-2 sm:auto-rows-[9.5rem] sm:grid-cols-4 sm:gap-3 lg:grid-cols-6"
          data-revele-cascade
        >
          {(categories.length ? categories : Array.from({ length: 12 }, () => null)).map((c, i) => {
            const grande = i === 0 || i === 7;
            // Deux formes de plus à partir de la tablette : avec quatorze rayons,
            // elles ferment la mosaïque au bord au lieu de laisser un trou.
            const forme = grande
              ? 'col-span-2 row-span-2'
              : i === 11
                ? 'sm:col-span-2 lg:col-span-3'
                : i === 13
                  ? 'sm:col-span-4 lg:col-span-3'
                  : '';
            if (!c) return <Skeleton key={i} className={`h-full w-full ${forme}`} />;
            // Un rayon sans photo prend celle d'un de ses propres articles : elle
            // montre ce qu'on y trouve, sans rien inventer.
            const image =
              [c.image_url, photosDeRayon.get(c.id)].find((u) => u && !imagesCassees.has(u)) ?? null;
            return (
              <Link
                key={c.id}
                to={`/boutique/categorie/${c.id}`}
                className={`groupe-zoom group relative block overflow-hidden rounded-lg bg-foreground ${forme}`}
              >
                <div className="cadre-zoom absolute inset-0">
                  {image ? (
                    <img
                      src={photoReduite(image, grande ? 700 : LARGEUR.carte)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={() => marquerCassee(image)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    /* Pas de pictogramme deviné : une initiale ne prétend rien,
                       elle dit seulement que ce rayon n'a pas encore de photo. */
                    <span className="flex h-full items-center justify-center font-display text-5xl font-bold text-primary/60">
                      {c.nom.charAt(0)}
                    </span>
                  )}
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-[oklch(0.15_0.02_250/0.88)] via-[oklch(0.15_0.02_250/0.15)] via-60% to-transparent" />
                <p
                  className={`absolute inset-x-0 bottom-0 p-3 font-display font-bold leading-tight text-white ${
                    grande ? 'text-xl sm:p-4 sm:text-2xl' : 'text-sm sm:text-base'
                  }`}
                >
                  {c.nom}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="pb-16 pt-14 sm:pb-24 sm:pt-20">
        <div className="mx-auto flex max-w-screen-xl items-end justify-between gap-4 px-4 sm:px-6">
          <div>
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Déjà en boutique
            </h2>
            {/* CE TEXTE DISAIT « RIEN À AJOUTER À L'ARRIVÉE ». C'était faux : le
                transport se paie à part, le panier et les conditions de vente
                le disent. On annonce donc ce qui se passe réellement. */}
            <p className="mt-2 max-w-xl text-muted-foreground">
              Le transport s’affiche à part, au tarif du transporteur. Vous connaissez le total
              avant de payer.
            </p>
          </div>
          <div className="hidden shrink-0 gap-2 sm:flex">
            <Button variant="outline" size="icon" aria-label="Articles précédents" onClick={() => defiler(-1)}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" aria-label="Articles suivants" onClick={() => defiler(1)}>
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {produits !== null && produits.length === 0 ? (
          <p className="mx-4 mt-8 rounded-md border border-dashed p-10 text-center text-sm text-muted-foreground">
            Le catalogue arrive. Écrivez-nous ce que vous cherchez, nous irons le chercher.
          </p>
        ) : (
          <div
            ref={rail}
            className="rail mt-8 gap-3 px-[max(1rem,calc((100vw-80rem)/2+1.5rem))] pb-4 [scroll-padding-inline:max(1rem,calc((100vw-80rem)/2+1.5rem))] sm:gap-4"
          >
            {produits === null
              ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-72 w-44 sm:w-60" />)
              : produits.map((p) => (
                  <Link
                    key={p.id}
                    to={`/boutique/produit/${p.id}`}
                    onClick={(e) => preparerEnvol(e.currentTarget, p.id)}
                    className="groupe-zoom carte-reactive block w-44 overflow-hidden rounded-lg bg-card shadow-sm sm:w-60"
                  >
                    {/* `object-contain` : un article se montre en entier. */}
                    <div className="cadre-zoom aspect-square bg-white p-3">
                      {imagesCassees.has(p.photos![0]) ? (
                        <div className="flex h-full w-full items-center justify-center rounded bg-muted">
                          <PackageSearch className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
                        </div>
                      ) : (
                        <img
                          src={photoReduite(p.photos![0], LARGEUR.carte)}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={() => marquerCassee(p.photos![0])}
                          className="h-full w-full object-contain"
                        />
                      )}
                    </div>
                    <div className="px-3 pb-3.5 pt-2.5">
                      <p className="line-clamp-2 min-h-[2.5em] text-sm leading-tight text-muted-foreground">
                        {p.nom}
                      </p>
                      <p className="mt-1.5 font-display text-lg font-bold tabular-nums text-foreground">
                        {fcfa(p.prix_unitaire_fcfa)}
                      </p>
                    </div>
                  </Link>
                ))}
          </div>
        )}
      </section>

      {/* ---------- Le trajet ---------- */}
      <TraverseeMarchandise />

      {/* ---------- Pourquoi acheter ici ----------
          Une promesse en grand, deux en appui : trois colonnes égales disaient
          que tout se valait. Or c'est le paiement protégé qui décide quelqu'un
          qui n'a jamais commandé ici. */}
      <section className="mx-auto max-w-screen-xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
          <div data-revele>
            <ShieldCheck className="h-10 w-10 text-primary-emphasis" aria-hidden />
            <h2 className="mt-4 max-w-xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-foreground sm:text-5xl">
              Le vendeur n’est payé que quand vous avez reçu.
            </h2>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-muted-foreground">
              Votre argent ne lui est versé qu’après votre confirmation de réception. C’est inscrit
              dans le système, pas seulement dans des conditions générales.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/boutique">
                  <Store className="mr-2 h-4 w-4" />
                  Entrer dans la boutique
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/boutique/achats-groupes">Voir les achats groupés</Link>
              </Button>
            </div>
          </div>
          <dl className="space-y-8 self-end lg:border-l lg:pl-12" data-revele-cascade>
            <div>
              <dt className="flex items-center gap-2.5 font-display text-xl font-bold text-foreground">
                <Truck className="h-5 w-5 text-primary-emphasis" aria-hidden />
                Le total avant de payer
              </dt>
              <dd className="mt-2 leading-relaxed text-muted-foreground">
                Les articles d’un côté, le transport de l’autre. Pour un envoi en groupage, nous
                demandons le tarif au transporteur et vous recevez une facture complète avant tout
                règlement.
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-2.5 font-display text-xl font-bold text-foreground">
                <Users className="h-5 w-5 text-primary-emphasis" aria-hidden />
                À plusieurs, au prix de gros
              </dt>
              <dd className="mt-2 leading-relaxed text-muted-foreground">
                Rejoignez une commande collective. Le lot n’est acheté que si l’objectif est atteint.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* ---------- Vendre chez nous ---------- */}
      <section className="mx-auto max-w-screen-xl px-4 py-16 sm:px-6">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div data-revele>
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
              Vous vendez déjà ? Ouvrez votre boutique sur MayLary
            </h2>
            <p className="mt-4 text-muted-foreground">
              Commerçants, ateliers, importateurs : mettez vos produits devant des clients qui
              cherchent déjà. Vous gardez vos prix, nous apportons le paiement sécurisé, la
              logistique et la visibilité.
            </p>
            <ul className="mt-5 divide-y border-y text-sm text-foreground [&>li]:py-2.5">
              <li>Inscription gratuite, validation sous quelques jours.</li>
              <li>Vous êtes réglé après confirmation de réception par l’acheteur.</li>
              <li>Les avis clients construisent votre réputation, visible par tous.</li>
            </ul>
            <Button asChild size="lg" className="mt-7">
              <Link to="/vendre">
                Devenir vendeur
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>

          <div className="cadre-zoom relative rounded-xl border" data-revele>
            <img
              src={photo('service-vendre.jpg')}
              alt="Un commerçant prépare une commande"
              loading="lazy"
              decoding="async"
              className="h-72 w-full object-cover sm:h-96"
            />
          </div>
        </div>
      </section>

      {/* ---------- Le transit, en bande sobre ----------
          Il reste le métier de la maison, mais il n'est plus la porte
          d'entrée : quelqu'un qui arrive par hasard vient acheter, pas
          dédouaner. */}
      <section className="relative overflow-hidden border-y bg-foreground">
        {/* Une photographie d'aérien plutôt qu'un aplat : c'est le métier
            d'origine de la maison, et le fond reste assez sombre pour que le
            texte garde son contraste. Chargée en différé, elle n'entre pas
            dans le temps d'affichage du premier écran. */}
        <img
          src="/visuels/trajet-mode-maritime.webp"
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-foreground via-foreground/85 to-foreground/50" />
        <div className="relative mx-auto max-w-screen-xl px-4 py-16 sm:px-6">
          <div className="max-w-2xl" data-revele>
            <h2 className="trait-anime font-display text-2xl font-bold tracking-tight text-background sm:text-3xl">
              Et si vous importez vous-même
            </h2>
            <p className="mt-3 text-background/70">
              MayLary Group est né dans le transit aérien, l’express et le dégroupage. Pour les
              professionnels, les mêmes équipes prennent en charge le dossier complet — du
              fournisseur à votre entrepôt.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-revele-cascade>
            {[
              // L'ordre suit le métier de la maison : l'aérien et l'express
              // d'abord, puis le groupage. C'est là qu'est la spécialité, et
              // c'est ce qu'on met devant.
              { icone: Plane, titre: 'Aérien & Express', texte: 'Notre spécialité. Du colis urgent au fret de ligne.', lien: '/import/nouvelle-demande' },
              { icone: Ship, titre: 'Groupage & dégroupage', texte: 'Maritime et aérien. Vous ne payez que votre part.', lien: '/import' },
              { icone: Scale, titre: 'Poids taxable', texte: 'Ce que la compagnie vous facturera vraiment. Gratuit.', lien: '/poids-taxable' },
              { icone: PackageSearch, titre: 'Sourcing', texte: 'Nous trouvons ce qui est introuvable.', lien: '/boutique/sourcing' },
            ].map((s) => {
              const Icone = s.icone;
              return (
                <Link
                  key={s.titre}
                  to={s.lien}
                  className="carte-reactive reflet group rounded-lg border border-background/15 p-5 hover:border-primary/60 hover:bg-background/5"
                >
                  <Icone className="h-5 w-5 text-primary-emphasis" />
                  <h3 className="mt-3 flex items-center gap-1.5 font-display text-base font-bold text-background">
                    {s.titre}
                    <ArrowRight className="h-3.5 w-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                  </h3>
                  <p className="mt-1 text-sm text-background/65">{s.texte}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ---------- Dernier appel ---------- */}
      <section className="mx-auto max-w-screen-xl px-4 py-20 text-center sm:px-6">
        <div data-revele>
          <h2 className="mx-auto max-w-2xl font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Ce que vous cherchez existe. Nous savons où.
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-muted-foreground">
            Si ce n’est pas encore en boutique, dites-le-nous : nous allons le chercher à la source
            et vous donnons le prix rendu Abidjan.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button asChild size="lg">
              <Link to="/boutique">
                <Store className="mr-2 h-4 w-4" />
                Voir la boutique
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/boutique/sourcing">
                <PackageSearch className="mr-2 h-4 w-4" />
                Faire chercher un produit
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Placée en fin de page, après les services : on montre d'abord ce
          qu'on fait, on explique ensuite comment. Un visiteur qui descend
          jusqu'ici cherche à comprendre — c'est le moment de dire où l'IA
          travaille, et surtout où elle n'entre pas. */}
      <SystemeIntelligent />

      <SiteFooter />
    </div>
  );
}
