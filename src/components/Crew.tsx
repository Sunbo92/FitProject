import { RANKS, type Game } from '../engines/game'

// L'équipage : le coach et le personnage. Dessins originaux.

/** Le coach : un perroquet à bandeau, sifflet au cou. */
export function CoachParrot() {
  return (
    <svg className="parrot" viewBox="0 0 80 84" aria-hidden="true">
      <path className="red" d="M34 14C28 2 36-1 42 8c2-8 11-7 9 3z" />
      <path className="leaf" d="M6 84C4 50 10 12 38 11c22-1 30 14 28 32-1 14-6 26-4 41z" />
      <path className="blue" d="M6 84c-2-16 2-28 10-34 8 8 10 22 7 34z" />
      <path className="cream" d="M34 32c8-8 24-6 26 6 1 12-10 18-20 14-9-4-12-13-6-20z" />
      <path className="gold" d="M52 34c14-5 26 2 25 14-1 8-6 12-10 13 1-7-1-10-6-11-7-2-12-8-9-16z" />
      <path className="line" d="M54 45c6 0 13 1 20 5" />
      <circle className="dark" cx="45" cy="39" r="5" />
      <circle className="glint" cx="47" cy="37" r="1.8" />
      <path className="red" d="M11 30c14-10 38-14 54-5l1 9C48 24 26 30 10 39z" />
      <path className="red" d="M11 30l-9-3 4 7-6 6 10-1z" />
      <path className="line" d="M37 30l14 3" />
      <path className="line-red" d="M22 66c12 8 28 8 41 1" />
      <path className="gold" d="M38 70h12v7a6 6 0 0 1-12 0z" />
    </svg>
  )
}

const ARM = 'M148 146c8-10 16-24 34-25 13-1 20 6 23 13l-3-22c-8-4-13-12-12-22 2-12 12-17 22-16 12 1 19 9 19 20 0 7-3 12-7 15 8 18 10 38-1 54-14 20-48 26-76 16z'

/**
 * Le mini pirate, biceps bandés, sur une grille de 240. Sa tenue suit le rang : bandana, tricorne, épaulettes, puis plume.
 * L'icône de l'app (`public/icon.svg`) reprend ce dessin : les garder pareils.
 */
export function PirateBody({ rank }: { rank: number }) {
  const arm = (
    <>
      <path className="skin" d={ARM} />
      <path className="line" d="M176 138c8-7 18-7 24 0M196 88c4-4 8-5 12-4M197 97c5-3 10-4 14-2" />
      {rank >= 3 && <path className="gold" d="M142 146c4-14 20-18 32-8-2 12-8 20-18 26z" />}
    </>
  )
  return (
    <g className="pirate">
      {arm}
      <g transform="translate(240) scale(-1 1)">{arm}</g>
      <path className="cream" d="M74 150c16-14 76-14 92 0 6 26-6 48-12 66H86c-6-18-18-40-12-66z" />
      <path className="stripe" d="M76 166c26 9 62 9 88 0M80 185c24 8 56 8 80 0M87 203c20 6 46 6 66 0" />
      <path className="dark" d="M84 214h72l10 30H74z" />
      <path className="gold" d="M82 210h76v13H82zM109 207h22v19h-22z" />
      {/* Tête */}
      <path className="hair" d="M74 108l-14 2 8-16-14-8 16-7-6-15 18 3 38-20 38 20 18-3-6 15 16 7-14 8 8 16-14-2-6 20H80z" />
      <path className="skin" d="M82 88c0-28 16-38 38-38s38 10 38 38c0 34-16 54-38 54S82 122 82 88z" />
      <path className="hair" d="M82 86c-2-26 14-38 38-38s40 12 38 38l-10-13-9 7-9-9-10 9-10-9-9 9-9-7z" />
      <g className="face">
        <path className="eye" d="M93 101c0-15 22-15 22 0s-22 15-22 0zM125 101c0-15 22-15 22 0s-22 15-22 0z" />
        <path className="pupil" d="M106 102h.1M134 102h.1" />
        <path className="brow" d="M89 84l19 4M151 84l-19 4" />
        <path className="grin" d="M97 117c15 6 31 6 46 0-1 14-11 20-23 20s-22-6-23-20z" />
        <path d="M100 125c13 4 27 4 40 0" />
      </g>
      {/* Coiffe */}
      {rank < 2 ? (
        <>
          <path className="red" d="M156 62l26-12-6 14 16 4-14 8 2 12-26-16z" />
          <path className="red" d="M76 76c0-28 18-42 44-42s44 14 44 42c-26-12-62-12-88 0z" />
          <path className="dots" d="M98 57h.1M120 50h.1M142 57h.1" />
        </>
      ) : (
        <>
          <path className="dark" d="M54 72c22-2 20-44 66-44s44 42 66 44c-20 16-44 12-66 12s-46 4-66-12z" />
          <path className="brim" d="M54 72c20 13 44 8 66 8s46 5 66-8" />
          <path className="emblem" d="M106 54h28M109 47v14M131 47v14" />
          {rank >= 4 && <path className="red" d="M152 48c4-26 26-40 46-38-6 6-8 10-6 14-10 0-14 4-14 10-10 0-16 6-20 18z" />}
        </>
      )}
    </g>
  )
}

function Portrait({ rank }: { rank: number }) {
  return (
    <svg viewBox="-20 0 280 214" aria-hidden="true">
      <rect className="backdrop" x="-20" width="280" height="214" />
      <g className="burst" transform="translate(120 110)">
        {Array.from({ length: 14 }, (_, i) => (
          <path key={i} d="M0 0l210-18v36z" transform={`rotate(${(i * 360) / 14})`} />
        ))}
      </g>
      <PirateBody rank={rank} />
    </svg>
  )
}

/** La mascotte seule, pour accueillir ou féliciter. */
export function Mascot({ rank = 0 }: { rank?: number }) {
  return (
    <svg className="mascot" viewBox="4 20 232 206" aria-hidden="true">
      <PirateBody rank={rank} />
    </svg>
  )
}

/** Avis de recherche du personnage : sa prime est son XP totale. */
export function Poster({ game }: { game: Game }) {
  return (
    <section className="poster" aria-label="Avis de recherche">
      <h2>Avis de recherche</h2>
      <Portrait rank={RANKS.indexOf(game.rank)} />
      <p className="poster-rank">{game.rank}</p>
      <p>Vu soulevant des charges de plus en plus lourdes</p>
      <p className="bounty">
        Prime <strong>{game.xp.toLocaleString('fr-FR')} XP</strong>
      </p>
    </section>
  )
}
