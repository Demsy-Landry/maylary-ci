import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PublicHeaderGP from '@/components/PublicHeaderGP';
import SiteFooter from '@/components/SiteFooter';
import { useCartGP, prixLigne, cleLigne } from '@/hooks/useCartGP';
import { useActualiserPanier } from '@/hooks/useActualiserPanier';
import { useCanauxPaiement } from '@/hooks/useCanauxPaiement';
import ReglerCommande, { IconeCanal } from '@/components/ReglerCommande';
import { useAuth } from '@/hooks/useAuth';
import {
  supabase,
  type ModePaiement,
  EDGE_FUNCTIONS_URL,
  type OptionTransport,
} from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  RadioGroup,
  RadioGroupItem,
} from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { useReferencement } from '@/hooks/useReferencement';
import { PAGES } from '@/lib/referencement-pages';
import {
  Loader2,
  ShoppingCart,
  Truck,
  TriangleAlert,
  Ship,
  Check,
  RotateCw,
  LogIn,
} from 'lucide-react';

export default function CommandeGP() {
  useReferencement(PAGES["/boutique/commande"]);

  const { items, totalFcfa, clearCart, prefereGroupage, itemsGroupage, actualiser } = useCartGP();
  useActualiserPanier(actualiser);
  /**
   * Remise de groupage : la part fixe de transport que les prix article
   * facturent une fois chacun, alors que le panier ne part qu'en un seul colis.
   * Cotée chez le fournisseur, calculée côté serveur, annoncée avant paiement.
   */
  const [remiseGroupage, setRemiseGroupage] = useState<{
    remise_fcfa: number;
    fret_facture_articles_fcfa?: number;
    fret_reel_panier_fcfa?: number;
    expediable?: boolean;
    /** Combien de lignes du panier voyagent par la mer, et non en porte-à-porte. */
    articles_en_groupage?: number;
    motif?: string;
    articles_en_cause?: string[];
    options?: OptionTransport[];
    fret_inclus_dans_prix?: boolean;
  } | null>(null);
  const [remiseEnCours, setRemiseEnCours] = useState(false);
  /** Incrémenté pour redemander le prix au transporteur. */
  const [essai, setEssai] = useState(0);
  /* La cotation dépend des articles ET des quantités : compter les lignes ne
   * suffisait pas, dix pièces s'affichaient au prix du transport d'une. */
  const signature = items.map((i) => `${i.produit_id}x${i.quantite}`).join('|');
  /**
   * Transporteur retenu par le client.
   *
   * Le transport est coté sur le panier réel chez le fournisseur et facturé en
   * ligne séparée : le client voit ce qu'il paie et pour quel délai. Le montant
   * annoncé ici est celui qui sera encaissé.
   */
  const [transporteurChoisi, setTransporteurChoisi] = useState<string | null>(null);
  const { user, profile, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  // La remise est cotée dès l'arrivée sur le tunnel, pour que le client la voie
  // avant de choisir son mode de paiement — jamais découverte après coup.
  useEffect(() => {
    if (!user || items.length === 0) return;
    let annule = false;
    const coter = async () => {
      setRemiseEnCours(true);
      setRemiseGroupage(null);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.access_token) return;
        const res = await fetch(`${EDGE_FUNCTIONS_URL}/app_e08c374bc4_fret_panier`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            lignes: items.map((i) => ({ produit_id: i.produit_id, quantite: i.quantite })),
            // Le client a peut-être choisi d'attendre le conteneur. Sans cette
            // information, la cotation demanderait au transporteur un prix
            // express pour des articles qui ne partiront pas par lui.
            prefere_groupage: prefereGroupage,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!annule && res.ok && json?.success) {
          setRemiseGroupage(json);
          // La moins chère est présélectionnée : c'est le choix par défaut
          // raisonnable, le client reste libre de payer pour aller plus vite.
          const eco = (json.options as OptionTransport[] | undefined)?.find((o) => o.economique);
          // Un choix déjà fait survit à une nouvelle cotation : redemander le
          // prix ne doit pas changer de transporteur dans le dos du client.
          setTransporteurChoisi((choisi) =>
            (json.options as OptionTransport[] | undefined)?.some((o) => o.transporteur === choisi)
              ? choisi
              : (eco?.transporteur ?? null),
          );
        }
      } catch {
        // `remiseGroupage` reste vide : l'écran propose de redemander le prix.
      } finally {
        if (!annule) setRemiseEnCours(false);
      }
    };
    coter();
    return () => {
      annule = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // Le choix du client change la cotation : il faut la refaire, sinon
    // l'écran continuerait d'afficher un fret express qu'il ne paiera pas.
  }, [user, signature, prefereGroupage, essai]);

  const remise = remiseGroupage?.remise_fcfa ?? 0;
  const optionsTransport = remiseGroupage?.options ?? [];
  const optionRetenue = optionsTransport.find((o) => o.transporteur === transporteurChoisi) ?? null;
  /**
   * Le transport ne fait pas partie des prix affichés : il s'ajoute au total,
   * en entier, une fois le transporteur choisi. `supplement_fcfa` porte déjà
   * cette distinction — il vaut le prix complet quand le fret est séparé, et
   * seulement l'écart avec l'option économique quand il est compris.
   */
  const fretSepare = remiseGroupage?.fret_inclus_dans_prix === false;
  const coutLivraison = optionRetenue?.supplement_fcfa ?? 0;
  const totalAPayer = Math.max(0, totalFcfa - remise) + coutLivraison;

  // Un panier qu'aucun transporteur n'accepte ne doit pas être payé : on le
  // dirait après coup, et il faudrait revenir sur un prix encaissé.
  const panierBloque = remiseGroupage?.expediable === false;

  /*
   * LE TRANSPORT MANQUE, ET IL S'AJOUTE AU PRIX DES ARTICLES.
   *
   * Quand le transporteur ne répondait pas, la commande passait quand même,
   * sans un franc de transport. C'était juste du temps où les prix le
   * comprenaient ; depuis qu'il est facturé à part, ce serait encaisser un
   * total incomplet, qu'on s'interdit de corriger après paiement.
   */
  const fretManquant =
    !!user &&
    !remiseEnCours &&
    !panierBloque &&
    (!remiseGroupage || remiseGroupage.motif === 'fournisseur_injoignable');

  /*
   * LA PART DU PANIER QUI PART PAR LA MER
   *
   * Un panier peut mêler les deux acheminements. Le transporteur ne cote que le
   * porte-à-porte ; le reste rejoint la prochaine campagne de groupage, dont le
   * fret se chiffre à l'ouverture de la campagne et PAS avant. La règle de la
   * maison est explicite là-dessus : « le groupage ne doit pas afficher le prix
   * du fret tant qu'il n'est pas vérifié ».
   *
   * Il faut donc le DIRE, sans montant. Un client qui paie sans savoir qu'une
   * partie de sa commande attend un bateau se croit lésé quand elle tarde — et
   * il aurait raison.
   */
  const partParLaMer = itemsGroupage.length > 0;
  const totalComplet = !!user && !remiseEnCours && !fretManquant && !panierBloque && !partParLaMer;
  const articlesEnGroupage = remiseGroupage?.articles_en_groupage ?? 0;

  /* Le chiffrage en groupage reprend les lignes refusées : leur libellé, la
   * quantité voulue et leur valeur marchande. Le client vient de se voir
   * refuser sa commande — lui présenter un formulaire vide serait le perdre
   * une seconde fois. */
  const lignesRefusees = items.filter((i) =>
    (remiseGroupage?.articles_en_cause ?? []).includes(i.nom),
  );
  const lienGroupage = `/import/nouvelle-demande?${new URLSearchParams({
    article: (remiseGroupage?.articles_en_cause ?? []).join(' + '),
    quantite: String(lignesRefusees.reduce((t, i) => t + i.quantite, 0) || 1),
    valeur: String(
      Math.round(lignesRefusees.reduce((t, i) => t + prixLigne(i), 0)) || 0,
    ),
  }).toString()}`;

  const [nomDestinataire, setNomDestinataire] = useState('');
  const [telephoneDestinataire, setTelephoneDestinataire] = useState('');
  const [adresseLivraison, setAdresseLivraison] = useState('');
  const [villeLivraison, setVilleLivraison] = useState('');
  const [notesClient, setNotesClient] = useState('');
  const canaux = useCanauxPaiement(!!user);
  const [canalChoisi, setCanalChoisi] = useState<string | null>(null);
  const canal = canaux?.find((c) => c.id === canalChoisi) ?? canaux?.[0] ?? null;
  const modePaiement: ModePaiement = canal?.type_canal === 'virement' ? 'virement' : 'mobile_money';
  const [submitting, setSubmitting] = useState(false);
  const [commandeCreee, setCommandeCreee] = useState<string | null>(null);
  /**
   * Montant figé à la validation. L'écran de confirmation s'affiche après
   * `clearCart()` : lire le total du panier y renverrait zéro, et le client
   * verrait « Payer 0 FCFA ».
   */
  const [montantAPayer, setMontantAPayer] = useState(0);
  /**
   * La commande qu'on vient de passer attend le prix du transport maritime.
   *
   * On ne montre alors AUCUNE instruction de paiement : le client n'a rien à
   * régler tant que sa facture n'est pas complète. Lui donner un numéro de
   * compte maintenant l'inviterait à payer un montant incomplet, qu'il
   * faudrait ensuite corriger — ce qu'on ne fait jamais.
   */
  const [attendCotationFret, setAttendCotationFret] = useState(false);

  const [formError, setFormError] = useState('');

  /* Ce que le compte sait déjà n'a pas à être retapé. On ne remplit que les
   * champs encore vides : ce que le client a saisi passe toujours avant. */
  useEffect(() => {
    if (!profile) return;
    setNomDestinataire((v) => v || profile.nom_complet || '');
    setTelephoneDestinataire((v) => v || profile.telephone || '');
    setAdresseLivraison((v) => v || profile.adresse_livraison_defaut || '');
    setVilleLivraison((v) => v || profile.ville || '');
  }, [profile]);

  const handleSubmit = async () => {
    setFormError('');
    if (!user) {
      toast.info('Connectez-vous pour valider votre commande.');
      navigate('/boutique/compte?retour=/boutique/commande');
      return;
    }
    if (items.length === 0) return;
    if (panierBloque) {
      setFormError(
        "Ce panier ne peut pas être expédié en l'état. Retirez l'article signalé et commandez-le séparément.",
      );
      return;
    }
    if (remiseEnCours || fretManquant) {
      setFormError('Le prix du transport n’est pas encore connu. Patientez ou redemandez-le.');
      return;
    }
    if (!nomDestinataire.trim() || !telephoneDestinataire.trim() || !adresseLivraison.trim() || !villeLivraison.trim()) {
      setFormError('Merci de remplir tous les champs de livraison obligatoires.');
      return;
    }

    setSubmitting(true);

    // Contrôle de disponibilité juste avant d'engager la commande. C'est le
    // moment où une rupture coûte le plus cher : encaisser puis rembourser
    // détruit une confiance qu'on met des mois à bâtir. Une disponibilité
    // qu'on n'a pas pu joindre laisse passer — on ne bloque pas une vente
    // parce que le fournisseur n'a pas répondu.
    try {
      const { data: session } = await supabase.auth.getSession();
      const jeton = session.session?.access_token;
      if (jeton) {
        const res = await fetch(`${EDGE_FUNCTIONS_URL}/app_e08c374bc4_cj_stock`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}` },
          body: JSON.stringify({
            action: 'verifier',
            lignes: items.map((i) => ({ produit_id: i.produit_id, quantite: i.quantite })),
          }),
        });
        const controle = await res.json().catch(() => null);
        if (res.ok && controle?.tout_disponible === false) {
          const manquants = (controle.lignes as { nom: string; suffisant: boolean; stock_disponible: number | null }[])
            .filter((l) => !l.suffisant)
            .map((l) => `${l.nom} (${l.stock_disponible ?? 0} disponible)`);
          setFormError(
            `Stock insuffisant chez le fournisseur : ${manquants.join(', ')}. ` +
              'Ajustez les quantités avant de valider.',
          );
          setSubmitting(false);
          return;
        }
      }
    } catch {
      // Le contrôle est une protection, pas un péage : son échec ne doit pas
      // empêcher un client de commander.
    }

    /*
     * La base refait le calcul à partir du catalogue et refuse ce qui ne tombe
     * pas juste. En-tête, lignes et historique passent d'un bloc : il ne peut
     * plus rester une commande sans article.
     *
     * Le mode de transport de chaque ligne n'est pas envoyé : c'est le
     * catalogue qui le dit, plus le choix du client porté par l'en-tête.
     */
    const { data, error } = await supabase.rpc('app_e08c374bc4_passer_commande', {
      p_commande: {
        montant_total_fcfa: totalAPayer,
        remise_groupage_fcfa: remise,
        fret_facture_articles_fcfa: remiseGroupage?.fret_facture_articles_fcfa ?? null,
        fret_reel_panier_fcfa: remiseGroupage?.fret_reel_panier_fcfa ?? null,
        transporteur_choisi: optionRetenue?.transporteur ?? null,
        supplement_transporteur_fcfa: coutLivraison,
        delai_transporteur: optionRetenue?.delai ?? null,
        mode_paiement: modePaiement,
        nom_destinataire: nomDestinataire.trim(),
        telephone_destinataire: telephoneDestinataire.trim(),
        adresse_livraison: adresseLivraison.trim(),
        ville_livraison: villeLivraison.trim(),
        notes_client: notesClient.trim() || null,
        groupage_choisi_par_le_client: prefereGroupage,
      },
      // La déclinaison suit la ligne jusqu'au fournisseur : c'est elle qui dit
      // quelle taille et quelle couleur préparer.
      p_lignes: items.map((i) => ({
        produit_id: i.produit_id,
        nom_produit: i.nom,
        quantite: i.quantite,
        prix_unitaire_fcfa: prixLigne(i),
        declinaison_id: i.declinaison_id ?? null,
        declinaison_libelle: i.declinaison_libelle ?? null,
      })),
    });
    const commande = (
      data as { reference_publique: string; statut: string; montant_total_fcfa: number }[] | null
    )?.[0];

    if (error || !commande) {
      // P0001 : un refus expliqué par la base, écrit pour être lu par le client.
      setFormError(
        error?.code === 'P0001'
          ? error.message
          : "Impossible d'enregistrer votre commande. Veuillez réessayer.",
      );
      // Le prix du transport a expiré : on le redemande sans attendre un clic.
      if (error?.hint === 'recoter') setEssai((n) => n + 1);
      setSubmitting(false);
      return;
    }

    // Le montant et l'état affichés ensuite sont ceux de la base, pas les nôtres.
    setMontantAPayer(Number(commande.montant_total_fcfa));
    setAttendCotationFret(commande.statut === 'en_attente_cotation_fret');
    clearCart();
    // On a validé depuis le bas de la page : la confirmation se lit du haut.
    window.scrollTo({ top: 0, behavior: 'instant' });
    setSubmitting(false);
    setCommandeCreee(commande.reference_publique);
  };

  /** Les boutons de choix d'un moyen de paiement, à la caisse et après. */
  const choixCanal = (nom: string) => (
    <RadioGroup
      value={canal?.id ?? ''}
      onValueChange={setCanalChoisi}
      aria-label={nom}
      className="grid gap-2.5 sm:grid-cols-2"
    >
      {(canaux ?? []).map((c) => (
        <Label key={c.id} htmlFor={`canal-${c.id}`} className="choix-carte">
          <IconeCanal canal={c} className="h-5 w-5 shrink-0 text-primary-emphasis" />
          <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">{c.libelle}</span>
          <RadioGroupItem value={c.id} id={`canal-${c.id}`} />
        </Label>
      ))}
    </RadioGroup>
  );

  if (commandeCreee) {
    return (
      <div className="min-h-screen bg-background">
        <PublicHeaderGP />
        <main className="entree-page mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-16">
          <div className="bordereau">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                  Commande enregistrée
                </h1>
                <p className="mt-2 text-background/80">
                  Référence{' '}
                  <span className="font-semibold text-background [overflow-wrap:anywhere]">
                    {commandeCreee}
                  </span>
                </p>
              </div>
              <span
                aria-hidden
                className="tampon flex h-16 w-16 shrink-0 -rotate-12 items-center justify-center rounded-full border-[3px] border-primary text-primary"
              >
                <Check className="h-8 w-8" strokeWidth={3} />
              </span>
            </div>
          </div>
          <div className="mt-6 rounded-xl bg-card p-5 sm:p-7">
            {/* Ne jamais annoncer « les instructions ci-dessous » sans rien
                en dessous. Un client invité à payer sans savoir où abandonne,
                et il a raison. */}
            {attendCotationFret ? (
              /*
               * RIEN À PAYER POUR L'INSTANT, ET IL FAUT LE DIRE CLAIREMENT.
               *
               * C'est le moment délicat du circuit : le client vient de
               * commander et ne reçoit pas de montant. Sans explication, il
               * croit que quelque chose a échoué. Trois choses à lui dire,
               * dans cet ordre : sa commande est bien prise, pourquoi le
               * transport manque encore, et qu'il ne paiera qu'une seule fois.
               */
              <div>
                <p className="font-display text-2xl font-bold text-foreground">
                  Rien à payer pour l’instant.
                </p>
                <p className="mt-2 text-muted-foreground">
                  Votre commande voyage par groupage maritime. Nous consultons maintenant le transporteur pour obtenir le prix exact.
                  Vous recevez votre facture complète — articles et transport réunis —
                  dans « Mes commandes »,{' '}
                  <span className="font-medium text-foreground">sous 72 heures</span>.
                </p>
                <p className="mt-2 text-muted-foreground">
                  Vous ne paierez{' '}
                  <span className="font-medium text-foreground">qu'une seule fois</span>, sur cette
                  facture.
                </p>
              </div>
            ) : canal ? (
              <>
                <h2 className="mb-4 font-display text-2xl font-bold text-foreground">Payer maintenant</h2>
                {(canaux?.length ?? 0) > 1 && <div className="mb-4">{choixCanal('Moyen de paiement')}</div>}
                <ReglerCommande canal={canal} montant={montantAPayer} reference={commandeCreee} />
                <p className="mt-5 text-sm leading-relaxed text-foreground">
                  Ensuite, ouvrez « Mes commandes » et indiquez la référence et le reçu de votre
                  paiement. Nous vérifions la réception avant de préparer votre commande. Ces
                  coordonnées y restent disponibles : vous pouvez payer plus tard.
                </p>
              </>
            ) : (
              <p className="leading-relaxed text-foreground">
                Nos coordonnées de règlement ne sont pas affichables pour le moment. Notre équipe vous
                contacte au {telephoneDestinataire || 'numéro indiqué'} pour convenir du paiement. Votre
                commande est bien enregistrée.
              </p>
            )}
            <Button asChild variant="outline" size="lg" className="mt-6 h-12 w-full">
              <Link to="/boutique/mes-commandes">Ouvrir mes commandes</Link>
            </Button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <PublicHeaderGP />
      <main className="entree-page mx-auto max-w-screen-xl px-4 py-6 sm:px-6 sm:py-10">
        <h1 className="font-display text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl">
          Valider ma commande
        </h1>

        {items.length === 0 ? (
          <div className="mt-8 rounded-md border border-dashed p-10 text-center">
            <ShoppingCart className="mx-auto h-8 w-8 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">Votre panier est vide.</p>
            <Button asChild className="mt-4">
              <Link to="/boutique">Voir la boutique</Link>
            </Button>
          </div>
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-14">
            <div className="min-w-0 space-y-10">
              {/* LE DIRE D'ENTRÉE. Le transport ne se cote que pour un compte
                  connecté : sans cela, l'écran montrait un total sans transport,
                  et le client ne l'apprenait qu'après avoir tout rempli. */}
              {!user && !authLoading && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-card p-5">
                  <p className="min-w-0 flex-1 basis-60 text-foreground">
                    <span className="block font-display text-lg font-bold">Connectez-vous d’abord</span>
                    Le prix du transport et les moyens de paiement s’affichent ensuite. Votre panier
                    vous attend.
                  </p>
                  <Button asChild size="lg" className="h-12">
                    <Link to="/boutique/compte?retour=/boutique/commande">
                      <LogIn className="mr-1.5 h-4 w-4" />
                      Se connecter
                    </Link>
                  </Button>
                </div>
              )}
              <section>
                <h2 className="mb-4 font-display text-2xl font-bold text-foreground">Où livrer</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="nom-dest">Nom du destinataire *</Label>
                    <Input id="nom-dest" className="h-12 bg-card text-base" autoComplete="name" type="text" value={nomDestinataire} onChange={(e) => setNomDestinataire(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tel-dest">Téléphone *</Label>
                    <Input id="tel-dest" className="h-12 bg-card text-base" autoComplete="tel" type="tel" value={telephoneDestinataire} onChange={(e) => setTelephoneDestinataire(e.target.value)} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="adresse">Adresse de livraison *</Label>
                    <Input id="adresse" className="h-12 bg-card text-base" autoComplete="street-address" type="text" value={adresseLivraison} onChange={(e) => setAdresseLivraison(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ville">Ville *</Label>
                    <Input id="ville" className="h-12 bg-card text-base" autoComplete="address-level2" type="text" value={villeLivraison} onChange={(e) => setVilleLivraison(e.target.value)} />
                  </div>
                </div>
                <div className="mt-3 space-y-1.5">
                  <Label htmlFor="notes">Notes (optionnel)</Label>
                  <Textarea
                    id="notes"
                    value={notesClient}
                    onChange={(e) => setNotesClient(e.target.value)}
                    rows={2}
                    placeholder="ex: point de repère, disponibilité..."
                    className="bg-card text-base"
                  />
                </div>
              </section>

              {/* Le transport, avant le paiement : le client voit ce que le
                  fournisseur propose réellement et arbitre lui-même entre prix
                  et délai. Sur un même colis, l'écart va du simple au septuple. */}
              {articlesEnGroupage > 0 && !panierBloque && (
                <div className="rounded-xl bg-card p-5 text-foreground">
                  <p className="font-medium">
                    {articlesEnGroupage === 1
                      ? 'Un article de votre panier voyage par groupage maritime.'
                      : `${articlesEnGroupage} articles de votre panier voyagent par groupage maritime.`}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Nous demandons le prix exact au transporteur et vous recevez une facture complète
                    sous 72 heures. Vous ne payez rien avant, et une seule fois pour toute la
                    commande.
                  </p>
                </div>
              )}

              {(remiseEnCours || optionsTransport.length > 0 || panierBloque || fretManquant) && (
                <section>
                  <h2 className="mb-2 font-display text-2xl font-bold text-foreground">
                    Comment l’envoyer
                  </h2>

                  {panierBloque ? (
                    <>
                    <div className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-destructive">
                        <TriangleAlert className="h-4 w-4" />
                        Ces articles ne voyagent pas ensemble
                      </p>
                      <p className="mt-1.5 text-sm text-muted-foreground">
                        {remiseGroupage?.motif === 'article_non_expediable'
                          ? "Aucun transporteur n'accepte cet article vers votre pays :"
                          : 'Pris séparément chacun part sans difficulté, mais aucun transporteur ne les accepte dans le même colis :'}
                      </p>
                      <ul className="mt-1.5 space-y-0.5 text-sm text-foreground">
                        {(remiseGroupage?.articles_en_cause ?? []).map((nom) => (
                          <li key={nom}>· {nom}</li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Nous préférons vous le dire maintenant plutôt qu'après votre paiement.
                      </p>
                    </div>

                    {/* Ce n'est pas un refus, c'est un changement de mode.
                        Une armoire ne rentre dans aucun colis express — elle
                        voyage en groupage maritime, et c'est exactement le
                        métier de la maison. Renvoyer le client en lui disant
                        « retirez-le de votre panier » revenait à refuser une
                        vente qu'on sait faire. */}
                    <div className="mt-3 rounded-md border border-primary/40 bg-primary/5 p-3">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <Ship className="h-4 w-4 text-primary-emphasis" />
                        Nous pouvons quand même vous l’apporter
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                        Les articles volumineux ne partent pas en colis express : ils voyagent en
                        groupage, par bateau ou par avion. C’est notre métier de transitaire. Nous
                        vous chiffrons le transport, les droits de douane et la livraison à Abidjan,
                        poste par poste — vous décidez ensuite.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button asChild className="bouton-anime">
                          <Link to={lienGroupage}>
                            <Ship className="mr-1.5 h-4 w-4" />
                            Demander un chiffrage en groupage
                          </Link>
                        </Button>
                        <Button asChild variant="outline">
                          <Link to="/boutique/panier">Retirer l’article du panier</Link>
                        </Button>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Le reste de votre panier vous attend : commandez-le normalement une fois
                        l’article volumineux retiré.
                      </p>
                    </div>
                    </>
                  ) : fretManquant ? (
                    <div className="rounded-xl bg-card p-5">
                      <p className="font-semibold text-foreground">
                        Le transporteur n’a pas encore répondu.
                      </p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        Sans son prix, nous ne pouvons pas vous donner un total complet : nous
                        préférons attendre plutôt que de vous faire payer un montant à corriger.
                        Votre panier est conservé.
                      </p>
                      <Button className="mt-4 h-11" onClick={() => setEssai((n) => n + 1)}>
                        <RotateCw className="mr-1.5 h-4 w-4" />
                        Redemander le prix
                      </Button>
                    </div>
                  ) : remiseEnCours ? (
                    <div className="mt-2 space-y-2">
                      <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground" role="status">
                        <Truck className="h-4 w-4 text-primary-emphasis" aria-hidden />
                        Nous demandons les tarifs au transporteur…
                      </p>
                      <Skeleton className="h-14 w-full" />
                      <Skeleton className="h-14 w-full" />
                    </div>
                  ) : (
                    <>
                      <p className="mb-3 text-xs text-muted-foreground">
                        {fretSepare
                          ? "Tarifs réels du transporteur pour votre colis, sans marge de notre part. Les prix des articles n'incluent pas la livraison."
                          : 'Tarifs du transporteur pour votre colis. La livraison économique est déjà comprise dans les prix affichés.'}
                      </p>
                      <RadioGroup
                        value={transporteurChoisi ?? ''}
                        onValueChange={setTransporteurChoisi}
                        aria-label="Transporteur"
                        className="gap-2.5"
                      >
                        {optionsTransport.map((o) => (
                          <Label key={o.transporteur} htmlFor={`tr-${o.transporteur}`} className="choix-carte">
                            <RadioGroupItem value={o.transporteur} id={`tr-${o.transporteur}`} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold text-foreground">{o.transporteur}</span>
                              {o.delai && (
                                <span className="block text-sm font-normal text-muted-foreground">
                                  Livraison estimée sous {o.delai} jours
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-display text-lg font-bold tabular-nums text-foreground">
                              {fretSepare
                                ? `${o.prix_fcfa.toLocaleString('fr-FR')} FCFA`
                                : o.economique
                                  ? 'Comprise'
                                  : `+ ${o.supplement_fcfa.toLocaleString('fr-FR')} FCFA`}
                            </span>
                          </Label>
                        ))}
                      </RadioGroup>
                    </>
                  )}
                </section>
              )}

              {user && (
                <section>
                  <h2 className="mb-2 font-display text-2xl font-bold text-foreground">Comment payer</h2>
                  {canaux === null ? (
                    <Skeleton className="h-16 w-full" />
                  ) : canaux.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nos coordonnées de règlement ne sont pas affichables en ligne pour le moment :
                      notre équipe vous contactera pour convenir du paiement.
                    </p>
                  ) : (
                    <>
                      <p className="mb-3 text-sm text-muted-foreground">
                        {partParLaMer
                          ? 'Vous paierez à réception de la facture complète. Ce choix pourra encore changer.'
                          : 'Vous payez à l’écran suivant, une fois la commande enregistrée. Ce choix pourra encore changer.'}
                      </p>
                      {choixCanal('Moyen de paiement')}
                    </>
                  )}
                </section>
              )}
            </div>

            <aside className="bordereau lg:sticky lg:top-32 lg:self-start">
              <h2 className="font-display text-xl font-bold">Votre commande</h2>
              <div className="mt-3 divide-y divide-background/15 text-sm">
                {items.map((item) => (
                  <div key={cleLigne(item)} className="flex justify-between gap-4 py-2.5">
                    <span className="min-w-0 text-background/90">
                      {item.nom} × {item.quantite}
                      {item.declinaison_libelle && (
                        <span className="block text-xs text-background/75">{item.declinaison_libelle}</span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {(prixLigne(item) * item.quantite).toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>
                ))}
                {remise > 0 && (
                  <div className="flex justify-between gap-4 py-2.5">
                    <span className="text-background/90">
                      Transport compté en double, rendu
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-primary">
                      − {remise.toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-4 py-2.5">
                  <span className="text-background/90">
                    Transport{optionRetenue ? ` ${optionRetenue.transporteur}` : ''}
                    {optionRetenue?.delai && (
                      <span className="block text-xs text-background/75">
                        Sous {optionRetenue.delai} jours
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">
                    {coutLivraison > 0
                      ? `${coutLivraison.toLocaleString('fr-FR')} FCFA`
                      : !user
                        ? 'après connexion'
                        : remiseEnCours
                          ? 'en cours…'
                          : fretManquant || partParLaMer
                            ? 'à venir'
                            : optionRetenue
                              ? 'compris'
                              : 'aucun'}
                  </span>
                </div>
                {partParLaMer && coutLivraison > 0 && (
                  <div className="flex justify-between gap-4 py-2.5">
                    <span className="text-background/90">Transport maritime</span>
                    <span className="shrink-0 font-semibold">à venir</span>
                  </div>
                )}
              </div>
              <div className="bordereau-decoupe" aria-hidden />
              {/* Le mot « Total » n'apparaît que lorsque c'en est un. */}
              <p className="text-sm text-background/80">
                {totalComplet
                  ? 'Total à payer'
                  : partParLaMer
                    ? 'Sous-total, hors transport maritime'
                    : 'Sous-total, transport non compris'}
              </p>
              <p
                key={totalAPayer}
                className="chiffre-change mb-4 font-display text-4xl font-extrabold leading-tight tabular-nums"
              >
                {totalAPayer.toLocaleString('fr-FR')} <span className="text-xl">FCFA</span>
              </p>
              {formError && (
                <p role="alert" className="mb-4 rounded-lg bg-background p-3 text-sm font-medium text-destructive">
                  {formError}
                </p>
              )}
              <Button
                size="lg"
                className="h-12 w-full text-base"
                onClick={handleSubmit}
                disabled={submitting || panierBloque || remiseEnCours || fretManquant}
              >
                {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {user ? 'Confirmer la commande' : 'Se connecter pour continuer'}
              </Button>
              {/* L'acceptation est portée par le bouton lui-même plutôt que par
                  une case à cocher : une case de plus entre le client et le
                  paiement fait abandonner des commandes, et l'acceptation par
                  l'acte de commander est celle qui vaut ici. Le lien reste
                  visible et cliquable avant de valider — c'est ce qui rend les
                  conditions opposables. */}
              <p className="mt-4 text-xs leading-relaxed text-background/80">
                En confirmant, vous acceptez les{' '}
                <Link
                  to="/conditions-generales"
                  target="_blank"
                  className="font-medium text-primary underline underline-offset-2"
                >
                  conditions générales de vente
                </Link>
                .
              </p>
            </aside>
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
