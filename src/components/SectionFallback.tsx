/** Indicateur affiché pendant le chargement à la demande d'un écran. */
export const SectionFallback = () => (
  <div
    role="status"
    className="flex justify-center py-12 font-mono text-xs uppercase tracking-[0.14em] text-[#6E6963]"
  >
    Chargement…
  </div>
);
