/**
 * La barre du bas, sur téléphone.
 *
 * Sur un grand téléphone tenu d'une main, le haut de l'écran est hors de portée
 * du pouce — et c'est là que vivaient le panier, le compte et les services. La
 * barre met les cinq gestes courants à portée, comme dans une application.
 *
 * LE DÉCLARANT EST AU MILIEU
 *
 * Son bouton flottait par-dessus les cartes et en cachait le prix. Il prend ici
 * une place fixe ; le bouton flottant reste sur ordinateur, où la place existe.
 *
 * QUAND ELLE S'EFFACE
 *
 * À l'administration et pendant la validation d'une commande — on ne distrait
 * pas quelqu'un qui paie. Et pendant la saisie : sur Android le clavier pousse
 * les barres fixes vers le haut, et celle-ci viendrait couvrir le champ.
 */
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { House, ShieldCheck, ShoppingBag, ShoppingCart, User, type LucideIcon } from 'lucide-react';
import { useCartGP } from '@/hooks/useCartGP';
import { useAuth } from '@/hooks/useAuth';
import { ouvrirLeDeclarant } from '@/components/AssistantDeclarant';

const SANS_BARRE = ['/admin', '/boutique/commande'];

const estSaisie = (e: EventTarget | null) =>
  e instanceof HTMLElement && e.matches('textarea, input:not([type=checkbox]):not([type=radio])');

export default function BarreMobile() {
  const { pathname } = useLocation();
  const { totalArticles } = useCartGP();
  const { user, isAdmin } = useAuth();
  const [saisie, setSaisie] = useState(false);

  const masquee = SANS_BARRE.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    // Le curseur dans un champ ne suffit pas : on peut replier le clavier sans
    // quitter le champ, et la barre resterait cachée. On regarde donc aussi la
    // hauteur réellement visible, que le clavier ampute de près de moitié.
    const mesurer = () => {
      const visible = window.visualViewport?.height ?? window.innerHeight;
      setSaisie(estSaisie(document.activeElement) && visible < window.screen.height * 0.7);
    };
    document.addEventListener('focusin', mesurer);
    document.addEventListener('focusout', mesurer);
    window.visualViewport?.addEventListener('resize', mesurer);
    return () => {
      document.removeEventListener('focusin', mesurer);
      document.removeEventListener('focusout', mesurer);
      window.visualViewport?.removeEventListener('resize', mesurer);
    };
  }, []);

  // Le reste de la page lit cette classe pour laisser la place à la barre.
  useEffect(() => {
    document.documentElement.classList.toggle('avec-barre', !masquee);
    return () => document.documentElement.classList.remove('avec-barre');
  }, [masquee]);

  if (masquee) return null;

  const compte = user ? (isAdmin ? '/admin' : '/mon-compte') : '/boutique/compte';

  const onglet = (to: string, libelle: string, Icone: LucideIcon, actif: boolean, nombre = 0) => (
    <Link
      to={to}
      aria-current={actif ? 'page' : undefined}
      className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
        actif ? 'text-primary' : 'text-background/75'
      }`}
    >
      {actif && <span aria-hidden className="onglet-actif" />}
      <span className="relative" {...(libelle === 'Panier' ? { 'data-cible-panier': '' } : {})}>
        <Icone className="h-[1.35rem] w-[1.35rem]" aria-hidden />
        {nombre > 0 && (
          <span
            key={nombre}
            className="pastille-animee absolute -right-2.5 -top-1.5 flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground"
          >
            {nombre > 99 ? '99+' : nombre}
          </span>
        )}
      </span>
      {libelle}
      {nombre > 0 && <span className="sr-only">, {nombre} article{nombre > 1 ? 's' : ''}</span>}
    </Link>
  );

  const auPanier = pathname === '/boutique/panier';
  const auCompte = ['/mon-compte', '/boutique/compte', '/boutique/mes-commandes', '/mes-expeditions'].includes(pathname);
  const enBoutique = pathname.startsWith('/boutique') && !auPanier && !auCompte;

  return (
    <nav
      aria-label="Navigation principale"
      className={`barre-mobile md:hidden ${saisie ? 'barre-mobile-cachee' : ''}`}
    >
      {onglet('/', 'Accueil', House, pathname === '/')}
      {onglet('/boutique', 'Boutique', ShoppingBag, enBoutique)}
      <button
        type="button"
        onClick={() => ouvrirLeDeclarant('')}
        aria-label="Ouvrir Le Déclarant, votre assistant douane"
        className="relative flex flex-col items-center justify-end pb-[0.45rem] text-[11px] font-medium text-background/75"
      >
        <span className="absolute -top-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-foreground">
          <ShieldCheck className="h-6 w-6" aria-hidden />
        </span>
        Déclarant
      </button>
      {onglet('/boutique/panier', 'Panier', ShoppingCart, auPanier, totalArticles)}
      {onglet(compte, 'Compte', User, auCompte)}
    </nav>
  );
}
