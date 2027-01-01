export type Outcome = 'clean' | 'retried' | 'skipped' | null;

/** Wait mode: the position moves only when the expected note or notes are heard. */
export class Session {
  index = 0;
  wrong: number[];
  outcome: Outcome[];

  /** One entry per step, holding the pitches to be played together. */
  constructor(readonly expected: number[][]) {
    this.wrong = expected.map(() => 0);
    this.outcome = expected.map(() => null);
  }

  get done() {
    return this.index >= this.expected.length;
  }

  attempt(correct: boolean) {
    if (this.done) return;
    if (!correct) {
      this.wrong[this.index]++;
      return;
    }
    this.outcome[this.index] = this.wrong[this.index] ? 'retried' : 'clean';
    this.index++;
  }

  skip() {
    if (this.done) return;
    this.outcome[this.index] = 'skipped';
    this.index++;
  }

  back() {
    if (this.index === 0) return;
    this.index--;
    this.outcome[this.index] = null;
    this.wrong[this.index] = 0;
  }

  /** Share of attempted notes that were right first time. Null before anything is attempted. */
  accuracy(): number | null {
    const tried = this.outcome.filter((o, i) => o !== null || this.wrong[i] > 0).length;
    if (tried === 0) return null;
    return this.outcome.filter((o) => o === 'clean').length / tried;
  }

  /** Indexes of notes that went wrong or were skipped. */
  missed(): number[] {
    return this.expected
      .map((_, i) => i)
      .filter((i) => this.wrong[i] > 0 || this.outcome[i] === 'skipped');
  }
}
