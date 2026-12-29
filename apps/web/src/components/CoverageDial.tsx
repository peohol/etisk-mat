/** Hvor mye av retten man har, som et lite sektordiagram. Tallet står i teksten ved siden av. */
export function CoverageDial({ share }: { share: number }) {
  // En strek som er like bred som radien, fyller hele sektoren.
  return (
    <svg className="lx-only lx-dial" viewBox="0 0 20 20" width={18} height={18} aria-hidden="true">
      <circle className="lx-dial__plate" cx={10} cy={10} r={9} />
      <circle
        className="lx-dial__share"
        cx={10}
        cy={10}
        r={4}
        pathLength={100}
        strokeDasharray={`${share * 100} 100`}
        transform="rotate(-90 10 10)"
      />
    </svg>
  );
}
