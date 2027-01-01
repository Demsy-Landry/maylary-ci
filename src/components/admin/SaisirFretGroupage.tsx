/**
 * Saisir le fret maritime obtenu du transporteur, pour une commande en attente.
 *
 * CE QUE CET ÉCRAN FAIT, ET CE QU'IL NE FAIT PAS
 *
 * Il enregistre un montant qui vient d'ailleurs. Il ne le calcule pas, il ne
 * l'estime pas, il ne le déduit d'aucun barème : le transporteur a répondu, on
 * recopie sa réponse. C'est voulu — un fret de groupage dépend du volume réel,
 * du bateau, de la période, et aucune formule ne remplace sa cotation.
 *
 * Il ne touche pas non plus au total de la commande. C'est la base qui, en
 * voyant arriver ce montant, l'additionne aux articles et ouvre le paiement,
 * d'un seul mouvement. Deux erreurs deviennent ainsi impossibles : se tromper
 * d'addition, et ouvrir le paiement en oubliant le transport.
 *
 * POURQUOI ON DEMANDE LE NOM DU TRANSITAIRE
 *
 * Pour pouvoir y revenir. Dans six mois, quand il faudra comprendre pourquoi
 * cette commande a coûté ce qu'elle a coûté, le montant seul ne dira rien. La
 * cotation est rangée dans une table réservée à la maison : le client voit ce
 * qu'il paie, jamais d'où nous le tenons.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Ship, Loader2 } from 'lucide-react';

import {
  supabase,
  COMMANDES_GP_TABLE,
  FRET_GROUPAGE_COTATIONS_TABLE,
  HISTORIQUE_COMMANDE_GP_TABLE,
  type CommandeGP,
} from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  commande: CommandeGP;
  onEnregistre: () => void;
}

export default function SaisirFretGroupage({ commande, onEnregistre }: Props) {
  const [transporteur, setTransporteur] = useState('');
  const [montant, setMontant] = useState('');
  const [delai, setDelai] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const montantNombre = Number(montant.replace(/\s/g, ''));
  const montantValide = montant.trim() !== '' && Number.isFinite(montantNombre) && montantNombre >= 0;
  const pretAEnvoyer = transporteur.trim().length > 1 && montantValide;

  const enregistrer = async () => {
    if (!pretAEnvoyer) return;
    setBusy(true);

    const { data: session } = await supabase.auth.getUser();

    /*
     * La trace d'abord, le montant ensuite.
     *
     * Si la seconde écriture échoue, il reste une cotation sans effet — gênant
     * mais inoffensif. Dans l'autre sens, on aurait un total augmenté sans
     * savoir d'où vient le chiffre, et c'est exactement ce qu'on veut éviter.
     */
    const { error: erreurCotation } = await supabase
      .from(FRET_GROUPAGE_COTATIONS_TABLE)
      .insert({
        commande_id: commande.id,
        transporteur: transporteur.trim(),
        montant_fcfa: montantNombre,
        delai_annonce: delai.trim() || null,
        note: note.trim() || null,
        saisi_par: session?.user?.id ?? null,
      });

    if (erreurCotation) {
      toast.error("La cotation n'a pas pu être enregistrée.");
      setBusy(false);
      return;
    }

    /*
     * On n'envoie QUE le fret. Le statut et le total sont décidés en base :
     * les poser ici donnerait deux sources de vérité pour un même montant.
     */
    const { error: erreurCommande } = await supabase
      .from(COMMANDES_GP_TABLE)
      .update({ fret_groupage_fcfa: montantNombre })
      .eq('id', commande.id);

    if (erreurCommande) {
      toast.error("Le fret n'a pas pu être appliqué à la commande.");
      setBusy(false);
      return;
    }

    /* Le client lit cet historique : on y met le montant, jamais le nom du
     * transporteur, qui reste dans la table réservée à l'administration. */
    const { error: erreurHistorique } = await supabase.from(HISTORIQUE_COMMANDE_GP_TABLE).insert({
      commande_id: commande.id,
      statut: 'en_attente_paiement',
      commentaire_admin: `Transport maritime : ${montantNombre.toLocaleString('fr-FR')} FCFA`,
    });
    if (erreurHistorique) {
      toast.warning("Fret appliqué, mais l'historique de la commande n'a pas pu être mis à jour.");
    }

    toast.success('Fret enregistré. La facture du client est désormais complète.');
    setBusy(false);
    onEnregistre();
  };

  const totalPrevu = commande.montant_total_fcfa + (montantValide ? montantNombre : 0);

  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 p-3">
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Ship className="h-4 w-4" />
        Fret maritime à obtenir du transporteur
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Cette commande n'est pas payable tant que ce montant manque. Le client attend
        après nous : il a été prévenu qu'il recevrait une facture complète.
      </p>

      <div className="mt-3 space-y-3">
        <div>
          <Label htmlFor="fret-transporteur" className="text-xs">
            Transporteur consulté
          </Label>
          <Input
            id="fret-transporteur"
            value={transporteur}
            onChange={(e) => setTransporteur(e.target.value)}
            placeholder="Nom de la société"
            autoComplete="off"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="fret-montant" className="text-xs">
              Montant annoncé (FCFA)
            </Label>
            <Input
              id="fret-montant"
              inputMode="numeric"
              value={montant}
              onChange={(e) => setMontant(e.target.value)}
              placeholder="0"
              autoComplete="off"
            />
          </div>
          <div>
            <Label htmlFor="fret-delai" className="text-xs">
              Délai annoncé
            </Label>
            <Input
              id="fret-delai"
              value={delai}
              onChange={(e) => setDelai(e.target.value)}
              placeholder="45 à 60 jours"
              autoComplete="off"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="fret-note" className="text-xs">
            Référence de la cotation, conditions, réserves
          </Label>
          <Textarea
            id="fret-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Numéro de cotation, validité, ce qui est compris…"
          />
        </div>

        {montantValide && (
          <p className="text-xs text-muted-foreground">
            Le client paiera{' '}
            <span className="font-medium text-foreground">
              {totalPrevu.toLocaleString('fr-FR')} FCFA
            </span>{' '}
            — {commande.montant_total_fcfa.toLocaleString('fr-FR')} d'articles plus{' '}
            {montantNombre.toLocaleString('fr-FR')} de transport. Ce montant ne pourra plus
            être modifié une fois le paiement confirmé.
          </p>
        )}

        <Button onClick={enregistrer} disabled={!pretAEnvoyer || busy} className="w-full">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Enregistrer le fret et ouvrir le paiement
        </Button>
      </div>
    </div>
  );
}
