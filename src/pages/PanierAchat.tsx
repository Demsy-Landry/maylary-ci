import { Link, useNavigate } from 'react-router-dom';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import SiteFooter from '@/components/SiteFooter';
import { useActualiserPanier } from '@/hooks/useActualiserPanier';
import { useCartGP, prixLigne, cleLigne, type CartItemGP } from '@/hooks/useCartGP';
import { Button } from '@/components/ui/button';
import { Check, Minus, Plus, Trash2, ShoppingCart, ArrowRight } from 'lucide-react';
import ImageWithFallback from '@/components/ImageWithFallback';
import { LARGEUR } from '@/lib/photo';
import FileGroupage from '@/components/FileGroupage';
import FretApresVerification from '@/components/FretApresVerification';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';

export default function PanierAchat() {
  useReferencement(PAGES["/boutique/panier"]);

  const {
    items,
    itemsExpress,
    itemsGroupage,
    updateQuantite,
    removeItem,
    totalFcfa,
    prefereGroupage,
    setPrefereGroupage,
    groupageOptionnel,
    actualiser,
  } = useCartGP();
  useActualiserPanier(actualiser);
  const navigate = useNavigate();

  /* La même carte sert aux deux files. La dupliquer ferait diverger les deux
     affichages dès la première retouche — et c'est toujours la seconde qu'on
     oublie. */
  const carteArticle = (item: CartItemGP) => {
    /* La ligne s'identifie par sa DÉCLINAISON, pas par son produit : une même
       robe en M et en L fait deux lignes, et les indexer sur le produit les
       ferait se confondre — supprimer l'une supprimerait les deux. */
    const cle = cleLigne(item);
    const unitaire = prixLigne(item);
    return (
      <li key={cle} className="ligne-panier flex gap-4 py-5">
        <Link to={`/boutique/produit/${item.produit_id}`} className="shrink-0">
          <ImageWithFallback
            src={item.photo}
            largeur={LARGEUR.vignette}
            alt={item.nom}
            className="h-24 w-24 rounded-lg bg-white object-contain p-1 sm:h-28 sm:w-28"
            fallbackClassName="h-24 w-24 rounded-lg sm:h-28 sm:w-28"
          />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Link
                to={`/boutique/produit/${item.produit_id}`}
                className="line-clamp-2 font-medium leading-snug text-foreground [overflow-wrap:anywhere] hover:text-primary-emphasis"
              >
                {item.nom}
              </Link>
              {item.declinaison_libelle && (
                <p className="mt-0.5 text-sm text-muted-foreground">{item.declinaison_libelle}</p>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-2 -mt-2 h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
              aria-label={`Retirer ${item.nom}`}
              onClick={() => removeItem(cle)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-3">
            <div className="flex items-center rounded-full bg-card ring-1 ring-border">
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 rounded-full"
                aria-label="Diminuer la quantité"
                disabled={item.quantite <= (item.quantite_minimum ?? 1)}
                onClick={() => updateQuantite(cle, item.quantite - 1)}
              >
                <Minus className="h-4 w-4" />
              </Button>
              <span aria-live="polite" className="min-w-8 text-center font-display font-bold tabular-nums">
                {item.quantite}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 rounded-full"
                aria-label="Augmenter la quantité"
                onClick={() => updateQuantite(cle, item.quantite + 1)}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-right">
              <span
                key={unitaire * item.quantite}
                className="chiffre-change block font-display text-xl font-extrabold leading-none tabular-nums text-foreground"
              >
                {(unitaire * item.quantite).toLocaleString('fr-FR')} FCFA
              </span>
              {item.quantite > 1 && (
                <span className="mt-1 block text-xs text-muted-foreground">
                  {unitaire.toLocaleString('fr-FR')} FCFA pièce
                </span>
              )}
            </p>
          </div>
        </div>
      </li>
    );
  };

  const nombre = items.reduce((t, i) => t + i.quantite, 0);

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <main className="entree-page mx-auto max-w-screen-xl px-4 py-6 sm:px-6 sm:py-10">
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">
          Mon panier
          {nombre > 0 && (
            <span className="ml-3 text-2xl font-bold text-muted-foreground sm:text-3xl">{nombre}</span>
          )}
        </h1>

        {items.length === 0 ? (
          <div className="mt-8 rounded-xl bg-foreground px-6 py-16 text-center text-background">
            <ShoppingCart className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-4 font-display text-2xl font-bold">Rien à expédier pour l’instant</p>
            <p className="mt-1 text-background/80">Ce que vous ajoutez en boutique vous attend ici.</p>
            <Button asChild size="lg" className="mt-6 h-12">
              <Link to="/boutique">Voir la boutique</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-14">
            {/* `min-w-0` sur l'élément de grille : sans lui, la colonne se
                dimensionne sur le contenu le plus large — ici le nom de produit,
                que `truncate` empêche de se couper — et la page entière défile
                horizontalement sur mobile. */}
            <div className="min-w-0 space-y-3">
              {/* LES DEUX FILES NE SE MÉLANGENT PAS
                  Un article que CJ porte part demain ; un article de groupage
                  attend le conteneur. Les afficher dans une liste unique ferait
                  croire au client que tout arrive ensemble — et la déception se
                  découvrirait trois semaines plus tard, sur le suivi. */}
              {itemsGroupage.length > 0 && itemsExpress.length > 0 && (
                <h2 className="pt-3 font-display text-xl font-bold text-foreground">Expédition rapide</h2>
              )}
              {itemsExpress.length > 0 && (
                <ul className="divide-y border-y">{itemsExpress.map(carteArticle)}</ul>
              )}

              {/* LE CLIENT ARBITRE ENTRE LE PRIX ET LE DÉLAI.
                  La règle de la maison prévoit le groupage « par choix du
                  client », mais rien ne le lui offrait : un article que le
                  transporteur acceptait partait forcément en porte-à-porte, au
                  tarif express, sans qu'il puisse dire qu'il n'était pas
                  pressé.
                  Le choix vaut pour tout le panier : deux acheminements ne
                  voyagent pas ensemble, et cocher article par article créerait
                  deux expéditions là où le client croit n'en payer qu'une. */}
              {groupageOptionnel && (
                <label className="mt-2 flex cursor-pointer items-start gap-3 rounded-lg bg-card p-4 transition-colors hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={prefereGroupage}
                    onChange={(e) => setPrefereGroupage(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">
                      Je ne suis pas pressé : tout envoyer par groupage maritime
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Votre commande attend notre prochain conteneur. Le prix du transport vous est
                      communiqué après vérification du volume, avant tout paiement.
                    </span>
                  </span>
                </label>
              )}

              {itemsGroupage.length > 0 && (
                <div className="space-y-3 pt-2">
                  <FileGroupage
                    nombreArticles={itemsGroupage.length}
                    parChoix={itemsGroupage.every((i) => i.mode_acheminement !== 'groupage')}
                  />
                  <FretApresVerification compact />
                  <ul className="divide-y border-y">{itemsGroupage.map(carteArticle)}</ul>
                </div>
              )}
            </div>

            <aside className="bordereau lg:sticky lg:top-32 lg:self-start">
              <div>
                <p className="text-sm text-background/80">Articles</p>
                <p
                  key={totalFcfa}
                  className="chiffre-change font-display text-4xl font-extrabold leading-tight tabular-nums"
                >
                  {totalFcfa.toLocaleString('fr-FR')} <span className="text-xl">FCFA</span>
                </p>
                {/* Le transport n'est plus fondu dans les prix : le dire ici,
                    pas au moment de payer. Une somme qui grossit à la dernière
                    étape fait abandonner le panier. */}
                {/* Deux acheminements, deux phrases. Promettre « un seul
                    colis » quand le panier contient du groupage serait un
                    engagement que la maison ne peut pas tenir — et c'est le
                    genre de promesse qu'un client retient. */}
                <p className="mt-2 text-sm leading-relaxed text-background/80">
                  {itemsGroupage.length > 0 && itemsExpress.length > 0 ? (
                    <>
                      Hors livraison. Votre commande part en{' '}
                      <strong>deux envois</strong> : les articles en expédition rapide
                      d’abord, ceux en groupage au départ du prochain conteneur. Le
                      transport rapide est coté à l’étape suivante ; celui du groupage
                      vous est communiqué après vérification du volume.
                    </>
                  ) : itemsGroupage.length > 0 ? (
                    <>
                      Hors livraison. Votre commande part au{' '}
                      <strong>prochain départ de groupage</strong>. Le transport n’est pas
                      encore chiffré : il vous sera communiqué après vérification du volume,
                      et <strong>aucun paiement ne part avant</strong>.
                    </>
                  ) : (
                    <>
                      Hors livraison. Vos articles partent dans un seul colis : le transport
                      est coté à l’étape suivante et vous choisissez entre plusieurs
                      transporteurs, du plus économique au plus rapide.
                    </>
                  )}
                </p>
              </div>
              <div className="bordereau-decoupe" aria-hidden />
              <Button
                size="lg"
                className="h-12 w-full text-base"
                onClick={() => navigate('/boutique/commande')}
              >
                Passer la commande
                <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
              {/* Trois faits vérifiables, pas une promesse générale : la garantie
                  « payé, protégé » ne concerne que les vendeurs partenaires, et
                  l'afficher ici la ferait croire valable pour tout le panier. */}
              <ul className="mt-5 space-y-2 text-sm text-background/85">
                {[
                  'Le total complet s’affiche avant de payer',
                  'Un prix payé n’est plus jamais modifié',
                  'Chaque paiement est vérifié par notre équipe',
                ].map((t) => (
                  <li key={t} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
