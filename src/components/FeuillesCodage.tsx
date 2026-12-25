import { useEffect, useState } from 'react';
import type { DossierCodage, LigneCodage } from '@/lib/codage';

/**
 * L'état de codage tel qu'il s'imprimera, feuille par feuille.
 *
 * On montre les pages du PDF lui-même, et non une seconde mise en page : ce
 * que le déclarant contrôle à l'écran est exactement ce qui sort sur papier.
 */
export default function FeuillesCodage({ dossier, lignes }: { dossier: DossierCodage; lignes: LigneCodage[] }) {
  const [feuilles, setFeuilles] = useState<string[]>([]);
  const [echec, setEchec] = useState(false);

  useEffect(() => {
    let perime = false;
    // Une correction en entraîne souvent une autre : on attend qu'elles cessent.
    const attente = setTimeout(async () => {
      try {
        const [{ construireFicheCodage }, { enImages }] = await Promise.all([
          import('@/lib/codage-pdf'),
          import('@/lib/pdf-en-images'),
        ]);
        const pdf = construireFicheCodage(dossier, lignes, dossier.regime, false);
        const images = await enImages(new File([pdf.output('blob')], 'etat-de-codage.pdf', { type: 'application/pdf' }));
        if (perime) return;
        setFeuilles(images.map((b) => URL.createObjectURL(b)));
        setEchec(false);
      } catch {
        if (!perime) setEchec(true);
      }
    }, 500);
    return () => {
      perime = true;
      clearTimeout(attente);
    };
  }, [dossier, lignes]);

  useEffect(() => () => feuilles.forEach((f) => URL.revokeObjectURL(f)), [feuilles]);

  if (echec)
    return <p className="mt-3 text-sm text-muted-foreground">L’aperçu n’a pas pu s’afficher. L’impression reste possible.</p>;
  if (!feuilles.length) return <p className="mt-3 text-sm text-muted-foreground" role="status">Préparation de l’aperçu…</p>;
  return (
    <div className="mt-3 grid gap-4 xl:grid-cols-2" data-testid="feuilles">
      {feuilles.map((f, i) => (
        <div key={f} className="overflow-x-auto rounded-lg border bg-white" tabIndex={0} role="region" aria-label={`Feuille ${i + 1}`}>
          <img
            src={f}
            width={1344}
            height={1900}
            className="h-auto w-full min-w-[640px]"
            alt={i === 0 ? 'État de codage : déclaration en détail' : 'État de codage : tableau des articles'}
          />
        </div>
      ))}
    </div>
  );
}
