import { useEffect, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/hooks/useAuth';
import { CartGPProvider } from '@/hooks/useCartGP';
import { CartProvider } from '@/hooks/useCart';
// Coupé avec l'appel plus bas — voir l'explication dans App().
// import { useCycleJourNuit } from '@/hooks/useCycleJourNuit';
import AdminRoute from '@/components/AdminRoute';
import Index from '@/pages/Index';
import Couverture from '@/pages/Couverture';
import CatalogueGrandPublic from '@/pages/CatalogueGrandPublic';
import BandeauStockage from '@/components/BandeauStockage';
import PageIntrouvable from '@/pages/PageIntrouvable';
import TransitionDePage from '@/components/TransitionDePage';
import BarreMobile from '@/components/BarreMobile';
import AssistantDeclarant from '@/components/AssistantDeclarant';
import { demarrerRevelation } from '@/lib/revelation';
import { ecranDiffere } from '@/lib/ecran-differe';

/* ---------------------------------------------------------------------------
   Le chargement à la demande, et pourquoi il fallait le faire maintenant.

   Tout le site partait en un seul fichier de 1,5 Mo — écrans d'administration
   compris, et avec eux jsPDF et html2canvas qui ne servent qu'à imprimer une
   facture. Un client d'Abidjan qui ouvre la boutique sur une liaison mobile
   téléchargeait donc l'atelier de cotation, la comptabilité et le générateur
   de PDF avant de voir le premier produit.

   Restent chargées d'emblée les trois portes d'entrée réelles — la couverture,
   la page des services, la boutique — et l'écran d'adresse inconnue. Tout le
   reste arrive quand on y va.
--------------------------------------------------------------------------- */
const APropos = lazy(ecranDiffere(() => import('@/pages/APropos')));
const AchatsGroupes = lazy(ecranDiffere(() => import('@/pages/AchatsGroupes')));
const AdminAchatsGroupesGestion = lazy(ecranDiffere(() => import('@/pages/admin/AchatsGroupesGestion')));
const AdminAssistance = lazy(ecranDiffere(() => import('@/pages/admin/Assistance')));
const AdminCommandesGP = lazy(ecranDiffere(() => import('@/pages/admin/CommandesGP')));
const AdminDashboard = lazy(ecranDiffere(() => import('@/pages/admin/Dashboard')));
const AdminDeclarantGestion = lazy(ecranDiffere(() => import('@/pages/admin/DeclarantGestion')));
const AdminProduitsGestion = lazy(ecranDiffere(() => import('@/pages/admin/ProduitsGestion')));
const AdminDevisGestion = lazy(ecranDiffere(() => import('@/pages/admin/DevisGestion')));
const AdminDossiersGestion = lazy(ecranDiffere(() => import('@/pages/admin/DossiersGestion')));
const AdminEquipeGestion = lazy(ecranDiffere(() => import('@/pages/admin/EquipeGestion')));
const AdminExportGestion = lazy(ecranDiffere(() => import('@/pages/admin/ExportGestion')));
const AdminImportGestion = lazy(ecranDiffere(() => import('@/pages/admin/ImportGestion')));
const AdminJournalErreurs = lazy(ecranDiffere(() => import('@/pages/admin/JournalErreurs')));
const AdminFraisDestination = lazy(ecranDiffere(() => import('@/pages/admin/FraisDestination')));
const AdminAliExpress = lazy(ecranDiffere(() => import('@/pages/admin/AliExpressImport')));
const AdminSuiviExpeditions = lazy(ecranDiffere(() => import('@/pages/admin/SuiviExpeditions')));
const AdminLogin = lazy(ecranDiffere(() => import('@/pages/admin/AdminLogin')));
const AdminParametres = lazy(ecranDiffere(() => import('@/pages/admin/AdminParametres')));
const AdminSourcingGestion = lazy(ecranDiffere(() => import('@/pages/admin/SourcingGestion')));
const AdminVendeursGestion = lazy(ecranDiffere(() => import('@/pages/admin/VendeursGestion')));
const CatalogueCategorieGP = lazy(ecranDiffere(() => import('@/pages/CatalogueCategorieGP')));
const CataloguePro = lazy(ecranDiffere(() => import('@/pages/CataloguePro')));
const CatalogueSecteurPro = lazy(ecranDiffere(() => import('@/pages/CatalogueSecteurPro')));
const CjDropshippingImport = lazy(ecranDiffere(() => import('@/pages/admin/CjDropshippingImport')));
const CommandeGP = lazy(ecranDiffere(() => import('@/pages/CommandeGP')));
const Comptabilite = lazy(ecranDiffere(() => import('@/pages/admin/Comptabilite')));
const CompteGP = lazy(ecranDiffere(() => import('@/pages/CompteGP')));
const ConditionsGenerales = lazy(ecranDiffere(() => import('@/pages/ConditionsGenerales')));
const Confidentialite = lazy(ecranDiffere(() => import('@/pages/Confidentialite')));
const Cookies = lazy(ecranDiffere(() => import('@/pages/Cookies')));
const Declarant = lazy(ecranDiffere(() => import('@/pages/Declarant')));
const DeclarantAbonnement = lazy(ecranDiffere(() => import('@/pages/DeclarantAbonnement')));
const DeclarantAccueil = lazy(ecranDiffere(() => import('@/pages/DeclarantAccueil')));
const DeclarantClassification = lazy(ecranDiffere(() => import('@/pages/DeclarantClassification')));
const DeclarantCodage = lazy(ecranDiffere(() => import('@/pages/DeclarantCodage')));
const DeclarantCodageDossier = lazy(ecranDiffere(() => import('@/pages/DeclarantCodageDossier')));
const DeclarantDeclaration = lazy(ecranDiffere(() => import('@/pages/DeclarantDeclaration')));
const DeclarantHistorique = lazy(ecranDiffere(() => import('@/pages/DeclarantHistorique')));
const DeclarantTableauDeBord = lazy(ecranDiffere(() => import('@/pages/DeclarantTableauDeBord')));
const EspaceVendeur = lazy(ecranDiffere(() => import('@/pages/EspaceVendeur')));
const Fournisseurs = lazy(ecranDiffere(() => import('@/pages/admin/Fournisseurs')));
const MentionsLegales = lazy(ecranDiffere(() => import('@/pages/MentionsLegales')));
const MesCommandesGP = lazy(ecranDiffere(() => import('@/pages/MesCommandesGP')));
const MesDemandesExport = lazy(ecranDiffere(() => import('@/pages/MesDemandesExport')));
const MesDemandesImport = lazy(ecranDiffere(() => import('@/pages/MesDemandesImport')));
const MesDevis = lazy(ecranDiffere(() => import('@/pages/MesDevis')));
const MesExpeditions = lazy(ecranDiffere(() => import('@/pages/MesExpeditions')));
const MonCompte = lazy(ecranDiffere(() => import('@/pages/MonCompte')));
const MotDePasseOublie = lazy(ecranDiffere(() => import('@/pages/MotDePasseOublie')));
const NouvelleDemandeExport = lazy(ecranDiffere(() => import('@/pages/NouvelleDemandeExport')));
const NouvelleDemandeImport = lazy(ecranDiffere(() => import('@/pages/NouvelleDemandeImport')));
const PanierAchat = lazy(ecranDiffere(() => import('@/pages/PanierAchat')));
const PanierDevis = lazy(ecranDiffere(() => import('@/pages/PanierDevis')));
const PoidsTaxable = lazy(ecranDiffere(() => import('@/pages/PoidsTaxable')));
const ProduitDetailGP = lazy(ecranDiffere(() => import('@/pages/ProduitDetailGP')));
const ProduitDetailPro = lazy(ecranDiffere(() => import('@/pages/ProduitDetailPro')));
const ProspectionFournisseurs = lazy(ecranDiffere(() => import('@/pages/admin/ProspectionFournisseurs')));
const QualiteFournisseurs = lazy(ecranDiffere(() => import('@/pages/admin/QualiteFournisseurs')));
const SourcingGP = lazy(ecranDiffere(() => import('@/pages/SourcingGP')));

const queryClient = new QueryClient();

function App() {
  // Un seul observateur pour toute l'application, monté avec elle.
  useEffect(() => demarrerRevelation(), []);

  // LE CYCLE DU JOUR ET DE LA NUIT EST COUPÉ. NE PAS LE RALLUMER EN L'ÉTAT.
  //
  // Il fonctionnait — les couleurs dérivaient bien avec l'heure — mais il
  // rendait la page d'accueil illisible la nuit, et je ne l'avais pas vu parce
  // que je n'ai jamais chargé l'application elle-même avant de déployer.
  //
  // LA CAUSE
  //
  // Les voiles posés sur les photographies sont construits sur `--foreground` :
  //
  //     bg-gradient-to-r from-foreground/95 via-foreground/75 to-foreground/20
  //
  // Le jour, `foreground` est le bleu-nuit : le voile est sombre et le texte
  // blanc s'y détache. La nuit, le cycle inverse la palette, `foreground`
  // devient crème — le voile s'éclaircit et le texte blanc disparaît dedans.
  //
  // Ce n'est pas un oubli isolé : QUARANTE-SIX endroits, dans quatorze
  // fichiers, se servent de `foreground` comme d'une couleur sombre. Toute
  // l'application est bâtie sur cette hypothèse, et l'inverser la casse.
  //
  // CE QU'IL FAUT POUR LE RALLUMER
  //
  // Un jeton dédié — un « voile » qui reste sombre dans les deux thèmes — et
  // les quarante-six usages repris un par un, puis vérifiés à l'écran de jour
  // ET de nuit. Tant que ce n'est pas fait, cette ligne reste commentée.
  //
  // useCycleJourNuit();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CartGPProvider>
          <CartProvider>
            <BrowserRouter>
              <TransitionDePage>
              {/* L'attente pendant qu'un écran différé arrive.
                  Volontairement discrète : sur une bonne liaison, elle dure
                  cinquante millisecondes, et un grand écran de chargement qui
                  clignote à chaque navigation est pire que rien. */}
              {(emplacement) => (
              <Suspense
                fallback={
                  <div
                    className="flex min-h-screen items-center justify-center bg-background"
                    role="status"
                    aria-label="Chargement"
                    data-attente-ecran
                  >
                    <span className="h-6 w-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
                  </div>
                }
              >
              <Routes location={emplacement}>
                {/* La couverture ouvre l'application ; l'ancienne page d'accueil,
                    qui présente les services un à un, devient la seconde. */}
                <Route path="/" element={<Couverture />} />
                <Route path="/services" element={<Index />} />
                <Route path="/import" element={<NouvelleDemandeImport />} />
                <Route path="/import/nouvelle-demande" element={<NouvelleDemandeImport />} />
                <Route path="/import/mes-demandes" element={<MesDemandesImport />} />
                <Route path="/export" element={<NouvelleDemandeExport />} />
                <Route path="/export/nouvelle-demande" element={<NouvelleDemandeExport />} />
                <Route path="/export/mes-demandes" element={<MesDemandesExport />} />
                <Route path="/boutique" element={<CatalogueGrandPublic />} />
                <Route path="/boutique/categorie/:categorieId" element={<CatalogueCategorieGP />} />
                <Route path="/boutique/produit/:produitId" element={<ProduitDetailGP />} />
                <Route path="/boutique/panier" element={<PanierAchat />} />
                <Route path="/boutique/commande" element={<CommandeGP />} />
                <Route path="/boutique/compte" element={<CompteGP />} />
                <Route path="/boutique/mes-commandes" element={<MesCommandesGP />} />
                <Route path="/boutique/achats-groupes" element={<AchatsGroupes />} />
                <Route path="/declarant" element={<DeclarantAccueil />} />
                <Route path="/declarant/atelier" element={<Declarant />} />
                <Route path="/declarant/classer" element={<DeclarantClassification />} />
                <Route path="/declarant/codage" element={<DeclarantCodage />} />
                <Route path="/declarant/codage/:id" element={<DeclarantCodageDossier />} />
                <Route path="/declarant/declaration" element={<DeclarantDeclaration />} />
                {/* Le simulateur et la déclaration ne font plus qu'un écran.
                    L'ancienne adresse reste valide : un raccourci enregistré
                    par le fondateur ne doit pas tomber sur une page vide. */}
                <Route path="/declarant/simulateur" element={<Navigate to="/declarant/declaration" replace />} />
                <Route path="/declarant/tableau-de-bord" element={<DeclarantTableauDeBord />} />
                <Route path="/declarant/historique" element={<DeclarantHistorique />} />
                <Route path="/declarant/abonnement" element={<DeclarantAbonnement />} />
                <Route path="/poids-taxable" element={<PoidsTaxable />} />
                <Route path="/boutique/sourcing" element={<SourcingGP />} />
                <Route path="/vendre" element={<EspaceVendeur />} />
                <Route path="/vendre/espace" element={<EspaceVendeur />} />
                <Route path="/catalogue" element={<CataloguePro />} />
                <Route path="/catalogue/secteur/:secteurId" element={<CatalogueSecteurPro />} />
                <Route path="/catalogue/produit/:produitId" element={<ProduitDetailPro />} />
                <Route path="/catalogue/devis" element={<PanierDevis />} />
                <Route path="/catalogue/mes-devis" element={<MesDevis />} />
                <Route path="/mon-compte" element={<MonCompte />} />
                <Route path="/admin/connexion" element={<AdminLogin />} />
                <Route path="/mot-de-passe-oublie" element={<MotDePasseOublie />} />
                <Route path="/a-propos" element={<APropos />} />
                <Route path="/mentions-legales" element={<MentionsLegales />} />
                <Route path="/confidentialite" element={<Confidentialite />} />
                <Route path="/cookies" element={<Cookies />} />
                <Route path="/conditions-generales" element={<ConditionsGenerales />} />
                <Route
                  path="/admin"
                  element={
                    <AdminRoute>
                      <AdminDashboard />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/assistance"
                  element={
                    <AdminRoute ecran="/admin/assistance">
                      <AdminAssistance />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/devis"
                  element={
                    <AdminRoute ecran="/admin/devis">
                      <AdminDevisGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/cj-dropshipping"
                  element={
                    <AdminRoute ecran="/admin/cj-dropshipping">
                      <CjDropshippingImport />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/fournisseurs"
                  element={
                    <AdminRoute ecran="/admin/fournisseurs">
                      <Fournisseurs />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/prospection"
                  element={
                    <AdminRoute ecran="/admin/prospection">
                      <ProspectionFournisseurs />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/comptabilite"
                  element={
                    <AdminRoute ecran="/admin/comptabilite">
                      <Comptabilite />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/qualite-fournisseurs"
                  element={
                    <AdminRoute ecran="/admin/qualite-fournisseurs">
                      <QualiteFournisseurs />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/commandes"
                  element={
                    <AdminRoute ecran="/admin/commandes">
                      <AdminCommandesGP />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/vendeurs"
                  element={
                    <AdminRoute ecran="/admin/vendeurs">
                      <AdminVendeursGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/achats-groupes"
                  element={
                    <AdminRoute ecran="/admin/achats-groupes">
                      <AdminAchatsGroupesGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/sourcing"
                  element={
                    <AdminRoute ecran="/admin/sourcing">
                      <AdminSourcingGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/dossiers"
                  element={
                    <AdminRoute ecran="/admin/dossiers">
                      <AdminDossiersGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/produits"
                  element={
                    <AdminRoute ecran="/admin/produits">
                      <AdminProduitsGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/declarant"
                  element={
                    <AdminRoute ecran="/admin/declarant">
                      <AdminDeclarantGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/import"
                  element={
                    <AdminRoute ecran="/admin/import">
                      <AdminImportGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/export"
                  element={
                    <AdminRoute ecran="/admin/export">
                      <AdminExportGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/equipe"
                  element={
                    <AdminRoute ecran="/admin/equipe">
                      <AdminEquipeGestion />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/parametres"
                  element={
                    <AdminRoute ecran="/admin/parametres">
                      <AdminParametres />
                    </AdminRoute>
                  }
                />
                <Route path="/mes-expeditions" element={<MesExpeditions />} />
                <Route
                  path="/admin/suivi"
                  element={
                    <AdminRoute ecran="/admin/suivi">
                      <AdminSuiviExpeditions />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/aliexpress"
                  element={
                    <AdminRoute ecran="/admin/aliexpress">
                      <AdminAliExpress />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/frais-destination"
                  element={
                    <AdminRoute ecran="/admin/frais-destination">
                      <AdminFraisDestination />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/journal-erreurs"
                  element={
                    <AdminRoute ecran="/admin/journal-erreurs">
                      <AdminJournalErreurs />
                    </AdminRoute>
                  }
                />
                {/* Toute adresse inconnue aboutit ici plutôt qu'à une page blanche. */}
                <Route path="*" element={<PageIntrouvable />} />
              </Routes>
              </Suspense>
              )}
              </TransitionDePage>
              {/* Le Déclarant suit l'utilisateur sur tous les écrans : il est
                  dans le routeur pour connaître la page d'où l'on parle. */}
              <AssistantDeclarant />
              <BarreMobile />
              {/* Dans le routeur : le bandeau porte un lien vers /cookies. */}
              <BandeauStockage />
            </BrowserRouter>
            {/* Au-dessus de la barre du téléphone, jamais dessus : c'est là que
                l'article vient de se poser. */}
            <Toaster
              mobileOffset={{
                bottom: 'calc(var(--hauteur-barre, 0px) + env(safe-area-inset-bottom) + 1.5rem)',
              }}
            />
          </CartProvider>
        </CartGPProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
