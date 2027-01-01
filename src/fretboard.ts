import type { Position } from './fingering';

const STRINGS = ['E', 'B', 'G', 'D', 'A', 'E'];

/** Fretboard seen as on tab: high E on top. */
export function fretboardSvg(positions: Position[]): string {
  const span = 5;
  const fretted = positions.map((p) => p.fret).filter((f) => f > 0);
  const first = Math.max(...fretted, 0) <= span ? 1 : Math.min(...fretted);
  const left = 56;
  const width = 300;
  const gap = width / span;
  const y = (s: number) => 16 + (s - 1) * 26;
  const parts: string[] = [];
  STRINGS.forEach((name, i) => {
    parts.push(
      `<text x="10" y="${y(i + 1) + 5}" class="fb-name">${name}</text>`,
      `<line x1="${left}" y1="${y(i + 1)}" x2="${left + width}" y2="${y(i + 1)}" class="fb-string" stroke-width="${1 + i * 0.5}"/>`,
    );
  });
  for (let f = 0; f <= span; f++) {
    const nut = f === 0 && first === 1;
    parts.push(
      `<line x1="${left + f * gap}" y1="${y(1)}" x2="${left + f * gap}" y2="${y(6)}" class="${nut ? 'fb-nut' : 'fb-fret'}"/>`,
    );
    if (f < span) {
      parts.push(`<text x="${left + (f + 0.5) * gap}" y="172" class="fb-number">${first + f}</text>`);
    }
  }
  for (const pos of positions) {
    const x = pos.fret === 0 ? left - 18 : left + (pos.fret - first + 0.5) * gap;
    parts.push(`<circle cx="${x}" cy="${y(pos.string)}" r="12" class="fb-dot"/>`);
  }
  const label = positions
    .map((p) => (p.fret === 0 ? `String ${p.string}, open` : `String ${p.string}, fret ${p.fret}`))
    .join(' and ');
  return `<svg viewBox="0 0 366 178" role="img" aria-label="${label}">${parts.join('')}</svg>`;
}
