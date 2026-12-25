import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { photo, LARGEUR } from '@/lib/photo';

export default function ImageWithFallback({
  src,
  alt,
  className,
  fallbackClassName,
  prioritaire = false,
  largeur = LARGEUR.carte,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  /* À mettre à `true` UNIQUEMENT pour l'image d'ouverture d'une page — celle
   * qu'on voit avant de faire défiler. Partout ailleurs, laisser le défaut :
   * sur un rayon de quarante-huit articles, quarante-huit photos qui partent
   * en même temps se disputent la ligne et retardent tout le reste. */
  prioritaire?: boolean;
  /* Largeur demandée au CDN du fournisseur. Voir `LARGEUR` dans lib/photo. */
  largeur?: number;
}) {
  const [error, setError] = useState(false);

  if (!src || error) {
    return (
      <div className={cn('flex items-center justify-center bg-muted', fallbackClassName ?? className)}>
        <ImageOff className="h-6 w-6 text-muted-foreground" />
      </div>
    );
  }

  /* `lazy` ne retarde pas ce qui est déjà à l'écran : le navigateur charge
   * tout de suite les images visibles et ne diffère que celles d'en dessous.
   * `async` laisse le navigateur décoder la photo hors du fil principal, ce
   * qui évite les petits blocages au défilement sur un téléphone modeste. */
  return (
    <img
      src={photo(src, largeur)}
      alt={alt}
      onError={() => setError(true)}
      className={className}
      loading={prioritaire ? 'eager' : 'lazy'}
      decoding={prioritaire ? 'auto' : 'async'}
      fetchPriority={prioritaire ? 'high' : undefined}
    />
  );
}
