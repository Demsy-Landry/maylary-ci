/**
 * Ce qui se passe après l'envoi, à côté du formulaire.
 *
 * Remplir vingt champs sans savoir ce qu'ils déclenchent décourage. La route
 * tient debout à droite sur ordinateur, et passe sous le formulaire sur
 * téléphone — jamais avant : on n'éloigne pas le premier champ.
 */
export default function LaSuite({ etapes }: { etapes: { titre: string; texte: string }[] }) {
  return (
    <aside className="lg:sticky lg:top-32 lg:self-start">
      <h2 className="font-display text-xl font-bold text-foreground">Et ensuite ?</h2>
      <ol className="mt-5" data-revele-cascade>
        {etapes.map((e, i) => (
          <li key={e.titre} className="relative flex gap-4 pb-7 last:pb-0">
            {i < etapes.length - 1 && (
              <span aria-hidden className="absolute bottom-0 left-[0.95rem] top-8 w-0.5 bg-primary/50" />
            )}
            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground font-display text-sm font-bold text-primary">
              {i + 1}
            </span>
            <div className="pt-0.5">
              <p className="font-display text-base font-bold leading-snug text-foreground">{e.titre}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{e.texte}</p>
            </div>
          </li>
        ))}
      </ol>
    </aside>
  );
}
