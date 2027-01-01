/** Beethoven's "Ode to Joy" theme (public domain), on the two highest strings. */
export const DEMO_TEX = `
\\title "Ode to Joy"
\\subtitle "Beethoven"
\\tempo 80
.
:4 0.1 0.1 1.1 3.1 | 3.1 1.1 0.1 3.2 | 1.2 1.2 3.2 0.1 | 0.1{d} 3.2{d d}.8 :2 3.2 |
:4 0.1 0.1 1.1 3.1 | 3.1 1.1 0.1 3.2 | 1.2 1.2 3.2 0.1 | 3.2{d} 1.2.8 :2 1.2
`;

/** The same theme's first half with a bass note plucked under the start of each bar. */
export const DEMO_DUET_TEX = `
\\title "Ode to Joy with bass"
\\subtitle "Beethoven"
\\tempo 60
.
:4 (0.1 3.5) 0.1 1.1 3.1 | (3.1 2.5) 1.1 0.1 3.2 | (1.2 0.5) 1.2 3.2 0.1 | (0.1 0.4) 3.2 :2 (3.2 2.5)
`;
