import type { ReactNode } from 'react';
import ImageOuverture from '@/components/ImageOuverture';

/**
 * L'ouverture d'une page de travail : une photographie, et le titre DEDANS.
 *
 * Ces pages posaient une bande de photo décorative, puis répétaient le titre
 * en dessous sur fond clair : deux en-têtes pour une page. Le titre prend sa
 * place sur l'image, et le premier champ remonte d'autant.
 */
export default function OuverturePage({
  image,
  titre,
  children,
  largeur = 'max-w-screen-xl',
}: {
  image: string;
  titre: string;
  children?: ReactNode;
  /** La largeur du contenu en dessous, pour que les deux s'alignent. */
  largeur?: string;
}) {
  return (
    <section className="relative flex min-h-[13rem] items-end overflow-hidden bg-foreground sm:min-h-[19rem]">
      <ImageOuverture
        src={image}
        alt=""
        largeur={1168}
        hauteur={784}
        className="absolute inset-0 h-full w-full scale-105 object-cover object-center motion-safe:animate-[respiration_26s_ease-in-out_infinite]"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[oklch(0.15_0.02_250/0.92)] via-[oklch(0.15_0.02_250/0.66)] to-[oklch(0.15_0.02_250/0.15)]" />
      <div className={`rideau relative mx-auto w-full px-4 pb-7 pt-12 sm:px-6 sm:pb-10 ${largeur}`}>
        <h1 className="max-w-2xl font-display text-4xl font-extrabold leading-[1.02] tracking-tight text-balance text-white sm:text-6xl">
          {titre}
        </h1>
        {children && (
          <div className="mt-3 max-w-xl text-base leading-relaxed text-white/85 sm:mt-4">{children}</div>
        )}
      </div>
    </section>
  );
}
