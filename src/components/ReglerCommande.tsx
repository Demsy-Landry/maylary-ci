/**
 * Où payer, combien, et avec quelle référence. Un seul composant, deux endroits.
 *
 * Ces informations n'existaient que sur l'écran de confirmation. Un client qui
 * fermait la page ne les retrouvait plus, et celui dont la commande voyage par
 * la mer ne les voyait JAMAIS : sa facture complète arrive plus tard, dans
 * « Mes commandes », où rien ne disait où régler.
 *
 * Seuls les moyens réellement actifs en base sont montrés. On n'affiche pas le
 * logo d'un service qu'on n'encaisse pas.
 */
import { useState } from 'react';
import { Check, Copy, ExternalLink, Landmark, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { CanalPaiement } from '@/lib/supabase';

/**
 * Copie un texte, même là où le presse-papier moderne n'existe pas : vieux
 * navigateurs, pages ouvertes depuis une messagerie. Le repli passe par un
 * champ temporaire plutôt que d'échouer en silence.
 */
async function copier(texte: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texte);
      return true;
    }
    const champ = document.createElement('textarea');
    champ.value = texte;
    champ.setAttribute('readonly', '');
    champ.style.position = 'fixed';
    champ.style.opacity = '0';
    document.body.appendChild(champ);
    champ.select();
    const ok = document.execCommand('copy');
    champ.remove();
    return ok;
  } catch {
    return false;
  }
}

function LigneACopier({ libelle, valeur, brut }: { libelle: string; valeur: string; brut?: string }) {
  const [fait, setFait] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{libelle}</p>
        <p className="font-display text-lg font-bold leading-snug tabular-nums text-foreground [overflow-wrap:anywhere]">
          {valeur}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        className="h-11 shrink-0"
        aria-label={`Copier : ${libelle}`}
        onClick={async () => {
          if (await copier(brut ?? valeur)) {
            setFait(true);
            setTimeout(() => setFait(false), 2500);
          } else {
            toast.info(`À recopier : ${brut ?? valeur}`);
          }
        }}
      >
        {fait ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
        {fait ? 'Copié' : 'Copier'}
      </Button>
    </div>
  );
}

export function IconeCanal({ canal, className }: { canal: CanalPaiement; className?: string }) {
  const Icone = canal.type_canal === 'virement' ? Landmark : Smartphone;
  return <Icone className={className} aria-hidden />;
}

export default function ReglerCommande({
  canal,
  montant,
  reference,
}: {
  canal: CanalPaiement;
  montant: number;
  reference: string | null;
}) {
  const somme = `${montant.toLocaleString('fr-FR')} FCFA`;
  const parLien = canal.type_canal === 'lien_paiement';

  return (
    <div>
      <div className="divide-y border-y">
        {/* Le montant se copie sans espace ni devise : c'est ce que le champ de
            la page de paiement attend. « 124 500 FCFA » y serait refusé. */}
        <LigneACopier libelle="Montant exact à régler" valeur={somme} brut={String(Math.round(montant))} />
        {!parLien && (
          <LigneACopier
            libelle={canal.type_canal === 'virement' ? 'IBAN / RIB' : 'Numéro'}
            valeur={canal.numero}
          />
        )}
        {reference && <LigneACopier libelle="Référence à indiquer" valeur={reference} />}
        {canal.titulaire && (
          <div className="py-2.5">
            <p className="text-xs text-muted-foreground">Titulaire du compte</p>
            <p className="font-semibold text-foreground">{canal.titulaire}</p>
          </div>
        )}
      </div>
      {parLien && (
        <Button asChild size="lg" className="mt-4 h-12 w-full text-base">
          <a href={canal.numero} target="_blank" rel="noreferrer noopener">
            {canal.libelle}
            <ExternalLink className="ml-1.5 h-4 w-4" />
          </a>
        </Button>
      )}
      {canal.instructions && (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{canal.instructions}</p>
      )}
    </div>
  );
}
