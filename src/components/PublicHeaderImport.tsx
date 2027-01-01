import { Link, useNavigate } from 'react-router-dom';
import { MarqueMaylary } from '@/components/MarqueMaylary';
import { Button } from '@/components/ui/button';
import LienEntete from '@/components/LienEntete';
import MenuServices from '@/components/MenuServices';
import { useAuth } from '@/hooks/useAuth';
import { ShieldCheck, LogOut, User, ShoppingBag, Building2, PackageSearch, Ship } from 'lucide-react';
import BoutonRetour from '@/components/BoutonRetour';

export default function PublicHeaderImport() {
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-10 bg-foreground pt-[env(safe-area-inset-top)] text-background">
      <div className="mx-auto flex max-w-screen-xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2">
          <MarqueMaylary className="h-9 w-9" />
          <span className="text-lg font-semibold tracking-tight">MayLary Group</span>
        </Link>

        <nav className="flex flex-wrap items-center gap-1 sm:gap-2">
          {/* Tous les métiers, y compris ceux que l'en-tête n'a pas la place
              d'afficher en toutes lettres sur un téléphone. */}
          <MenuServices />
          <LienEntete to="/import/nouvelle-demande" racine="/import" icone={PackageSearch} className="max-sm:hidden">
            Importer
          </LienEntete>
          <LienEntete to="/export/nouvelle-demande" racine="/export" icone={Ship} className="max-sm:hidden">
            Exporter
          </LienEntete>
          <LienEntete to="/boutique" icone={ShoppingBag} className="hidden md:inline-flex">
            Boutique
          </LienEntete>
          <LienEntete to="/catalogue" icone={Building2} className="hidden md:inline-flex">
            Espace Pro
          </LienEntete>

          {isAdmin && (
            <Button asChild variant="outline" size="sm" className="text-foreground max-md:hidden">
              <Link to="/admin">
                <ShieldCheck className="mr-1.5 h-4 w-4" />
                <span className="hidden sm:inline">Admin</span>
              </Link>
            </Button>
          )}
          {user && !isAdmin && (
            <Button
              variant="outline"
              size="sm"
              className="text-foreground max-md:hidden"
              onClick={() => navigate('/mon-compte')}
            >
              <User className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Mon compte</span>
            </Button>
          )}
          {user ? (
            <Button variant="outline" size="sm" className="text-foreground max-md:hidden" onClick={handleSignOut}>
              <LogOut className="mr-1.5 h-4 w-4" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="text-foreground max-md:hidden"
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
      <div className="border-t border-background/10">
        <div className="mx-auto max-w-screen-xl px-2 py-1 sm:px-4">
          <BoutonRetour className="text-xs text-background/80 hover:text-background" />
        </div>
      </div>
    </header>
  );
}
