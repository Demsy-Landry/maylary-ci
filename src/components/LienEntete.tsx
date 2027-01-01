import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Une entrée de l'en-tête, sur fond sombre.
 *
 * Les trois en-têtes mélangeaient boutons blancs et texte nu pour des liens de
 * même rang : l'œil croyait qu'Importer comptait plus que Boutique. Une seule
 * forme, et un trait d'or sous l'écran où l'on se trouve.
 *
 * Le trait porte un nom de transition : d'une page à l'autre, il GLISSE jusqu'à
 * la nouvelle entrée au lieu de s'éteindre ici et de s'allumer là.
 */
export default function LienEntete({
  to,
  icone: Icone,
  children,
  racine,
  className,
}: {
  to: string;
  icone?: LucideIcon;
  children: ReactNode;
  /** Le début d'adresse qui allume l'entrée, s'il diffère de `to`. */
  racine?: string;
  className?: string;
}) {
  const { pathname } = useLocation();
  const base = racine ?? to;
  const actif = pathname === base || pathname.startsWith(`${base}/`);
  return (
    <Link
      to={to}
      aria-current={actif ? 'page' : undefined}
      className={cn(
        'relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors hover:bg-background/10 hover:text-background',
        actif ? 'text-background' : 'text-background/80',
        className,
      )}
    >
      {Icone && <Icone className="h-4 w-4" aria-hidden />}
      {children}
      {actif && <span aria-hidden className="trait-entete" />}
    </Link>
  );
}
