import * as alphaTab from '@coderline/alphatab';
import type { Song } from './song';
import type { Session } from './session';

/** Renders the tab and lays note markers over it. */
export class TabView {
  private api: alphaTab.AlphaTabApi;
  private sheet = document.createElement('div');
  private layer = document.createElement('div');
  private song: Song | null = null;
  private session: Session | null = null;
  private markers: HTMLElement[][] = [];
  private shownIndex = -1;

  constructor(private root: HTMLElement) {
    this.sheet.className = 'sheet';
    this.layer.className = 'markers';
    root.append(this.sheet, this.layer);
    this.api = new alphaTab.AlphaTabApi(this.sheet, {
      core: { includeNoteBounds: true, enableLazyLoading: false },
      display: { staveProfile: 'Tab', scale: 1.5 },
      player: { playerMode: alphaTab.PlayerMode.Disabled },
      // Leave out headings that crowd the markers; the notes are what matter here.
      notation: {
        elements: new Map(
          [
            alphaTab.NotationElement.ScoreTitle,
            alphaTab.NotationElement.ScoreSubTitle,
            alphaTab.NotationElement.ScoreArtist,
            alphaTab.NotationElement.GuitarTuning,
            alphaTab.NotationElement.EffectTempo,
            alphaTab.NotationElement.TrackNames,
          ].map((element) => [element, false]),
        ),
      },
    });
    this.api.postRenderFinished.on(() => this.placeMarkers());
    this.api.error.on((e) => console.error(e));
  }

  load(song: Song, session: Session) {
    this.song = song;
    this.session = session;
    this.layer.replaceChildren();
    this.markers = [];
    this.api.renderScore(song.score, [song.trackIndex]);
  }

  /** Call when the panel becomes visible; alphaTab cannot lay out a hidden element. */
  refresh() {
    if (this.song) this.api.render();
  }

  setSession(session: Session) {
    this.session = session;
    this.update();
  }

  private placeMarkers() {
    const lookup = this.api.boundsLookup;
    if (!this.song || !lookup) return;
    this.layer.replaceChildren();
    this.markers = this.song.steps.map(({ notes }) =>
      notes.flatMap(({ beat, note }) => {
        const bounds = lookup
          .findBeats(beat)
          ?.flatMap((b) => b.notes ?? [])
          .find((n) => n.note === note)?.noteHeadBounds;
        if (!bounds) return [];
        const marker = document.createElement('div');
        marker.className = 'marker';
        marker.style.left = `${bounds.x + bounds.w / 2}px`;
        marker.style.top = `${bounds.y + bounds.h / 2}px`;
        this.layer.append(marker);
        return [marker];
      }),
    );
    this.shownIndex = -1;
    this.update();
  }

  update() {
    const session = this.session;
    if (!session) return;
    this.markers.forEach((group, i) => {
      const state =
        i === session.index ? 'now'
        : i === session.index + 1 ? 'next'
        : session.outcome[i] === 'skipped' ? 'skipped'
        : session.outcome[i] ? 'correct'
        : '';
      for (const marker of group) marker.className = `marker ${state}`;
    });
    const current = this.markers[session.index]?.[0];
    if (current && this.shownIndex !== session.index) {
      this.shownIndex = session.index;
      const top = current.offsetTop - this.root.clientHeight / 2;
      this.root.scrollTo({ top, behavior: 'smooth' });
    }
  }

  flashWrong() {
    for (const marker of this.markers[this.session?.index ?? -1] ?? []) {
      marker.classList.remove('wrong');
      void marker.offsetWidth; // restart the animation
      marker.classList.add('wrong');
    }
  }
}
