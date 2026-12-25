import { Link, useNavigate } from 'react-router-dom';
import { MarqueMaylary } from '@/components/MarqueMaylary';
import { Button } from '@/components/ui/button';
import MenuServices from '@/components/MenuServices';
import { useAuth } from '@/hooks/useAuth';
import { useCart } from '@/hooks/useCart';
import { ClipboardList, User, ShoppingBag, LogOut, PackageSearch, Ship } from 'lucide-react';
import BoutonRetour from '@/components/BoutonRetour';

export default function PublicHeaderPro() {
  const { user, isAdmin, signOut } = useAuth();
  const { totalArticles } = useCart();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-10 bg-foreground pt-[env(safe-area-inset-top)] text-background">
      {/* Le logo et la barre d'actions étaient tous deux `shrink-0` : plus rien
          ne pouvait céder, et la ligne débordait de l'écran sur mobile. Le logo
          se rétrécit maintenant, la barre passe à la ligne si nécessaire. */}
      <div className="mx-auto flex max-w-screen-xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6">
        <Link to="/" className="flex min-w-0 shrink items-center gap-2">
          <MarqueMaylary className="h-9 w-9" />
          <span className="hidden truncate text-lg font-semibold tracking-tight sm:inline">MayLary Group</span>
          <span className="rounded-full bg-background/10 px-2 py-0.5 text-[11px] font-semibold sm:text-xs">
            <span className="sm:hidden">Pro</span>
            <span className="hidden sm:inline">Espace Pro</span>
          </span>
        </Link>
        {/* Pas de `shrink-0` ici : un conteneur qui ne rétrécit pas garde sa
            largeur maximale et ne passe jamais à la ligne, `flex-wrap` ou non. */}
        <nav className="flex flex-wrap items-center justify-end gap-1 sm:gap-2 lg:shrink-0 lg:flex-nowrap">
          {/* Tous les métiers, y compris ceux que l'en-tête n'a pas la place
              d'afficher en toutes lettres sur un téléphone. */}
          <MenuServices />
          <Button asChild variant="outline" size="sm" className="hidden text-foreground md:inline-flex">
            <Link to="/import/nouvelle-demande">
              <PackageSearch className="mr-1.5 h-4 w-4" />
              Import
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="hidden text-foreground md:inline-flex">
            <Link to="/export/nouvelle-demande">
              <Ship className="mr-1.5 h-4 w-4" />
              Export
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="hidden md:inline-flex">
            <Link to="/boutique">
              <ShoppingBag className="mr-1.5 h-4 w-4" />
              Boutique
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="hidden md:inline-flex">
            <Link to="/catalogue">Catalogue</Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="relative max-sm:h-11 max-sm:px-3">
            <Link to="/catalogue/devis">
              <ClipboardList className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Devis</span>
              {totalArticles > 0 && (
                <span
                  key={totalArticles}
                  className="pastille-animee absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
                >
                  {totalArticles}
                </span>
              )}
            </Link>
          </Button>
          {isAdmin && (
            <Button asChild variant="outline" size="sm" className="hidden text-foreground sm:inline-flex">
              <Link to="/admin">Admin</Link>
            </Button>
          )}
          {user && !isAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="text-foreground max-sm:h-11 max-sm:px-3"
              onClick={() => navigate('/mon-compte')}
            >
              <User className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Mon compte</span>
            </Button>
          )}
          {user ? (
            <Button variant="outline" size="sm" className="text-foreground max-sm:h-11 max-sm:px-3" onClick={handleSignOut}>
              <LogOut className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="text-foreground max-sm:h-11 max-sm:px-3"
              onClick={() => navigate('/boutique/compte')}
            >
              <User className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Connexion</span>
            </Button>
          )}
        </nav>
      </div>

      {/* Le retour est posé dans l'en-tête plutôt que dans chaque page : un
          écran ajouté demain l'aura sans qu'on y pense. */}
      {/* Fond OPAQUE, et non `bg-muted/40` : sur les pages qui ouvrent par une
          photographie sombre, une bande translucide laissait passer l'image et
          le libellé devenait illisible — gris sur gris. Un retour qu'on ne lit
          pas ne sert à rien. */}
      <div className="border-t bg-card">
        <div className="mx-auto max-w-screen-xl px-2 py-1 sm:px-4">
          <BoutonRetour className="text-xs text-muted-foreground hover:text-foreground" />
        </div>
      </div>
    </header>
  );
}
