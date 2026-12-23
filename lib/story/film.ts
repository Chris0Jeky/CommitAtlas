import { storyRingAt, type StoryMoment, type StoryRecording } from "@commit-atlas/core/story";
import { buildStoryScore, smooth, type StoryCue, type StoryPace, type StoryScore } from "./score";

/** The sizes a film can have: tall for a phone, wide for a page. Both are what common players expect. */
export const STORY_FILMS = {
  tall: { width: 1080, height: 1350, words: "Tall" },
  wide: { width: 1920, height: 1080, words: "Wide" },
} as const;
export type StoryFilmShape = keyof typeof STORY_FILMS;

/** A film is watched once, in passing, so it tells fewer moments than the page and rests less on each. */
const FILM_PACE: StoryPace = { opening: 0.4, closing: 4, travel: 11, reading: 13, least: 1.6 };
const FILM_MOMENTS = 7;

/** How much each kind of moment says to someone who does not know the project. */
const TELLING: Readonly<Record<StoryMoment["mark"], number>> = {
  first: 9, declared: 5, quiet: 3.4, count: 3, busiest: 3, sweep: 2.6, return: 2.4, release: 2, area: 1, latest: 0,
};

export interface StoryFilmFrame {
  readonly ring: number;
  /** Second of the score, for the camera. */
  readonly at: number;
  /** 1 to 0 while the finished island winds back to the start, before the score begins. */
  readonly up?: number;
  readonly cue: StoryCue | null;
  /** 0 to 1: how far the current moment's words have come in. */
  readonly words: number;
  /** 0 to 1: how much of the opening or closing title shows. */
  readonly title: number;
  readonly ending: boolean;
}

export interface StoryFilm {
  /** The recording with only the moments the film tells. Its numbers are those of the whole recording. */
  readonly told: StoryRecording;
  readonly score: StoryScore;
  readonly seconds: number;
  frameAt(seconds: number): StoryFilmFrame;
}

/** The film opens on the finished island, since its first frame is also its picture in a list of files. */
const HOLD = 1.6;
const SINK = 1.4;
/**
 * The moments a film tells, in their own order. A telling moment comes first, and among equals the one
 * furthest from those already chosen, so the film covers the whole history and not its busiest year.
 */
export function chooseFilmMoments(recording: StoryRecording, most = FILM_MOMENTS): readonly StoryMoment[] {
  const rings = recording.rings.length;
  const place = (moment: StoryMoment) => storyRingAt(recording, moment.date) / rings;
  // The last commit needs no stop of its own: the film ends there.
  const left = recording.moments.filter((moment) => moment.mark !== "latest");
  const chosen: StoryMoment[] = [];
  while (left.length > 0 && chosen.length < most) {
    let best = 0; let value = -Infinity;
    left.forEach((moment, index) => {
      const room = Math.min(0.25, ...chosen.map((other) => Math.abs(place(other) - place(moment))));
      const worth = TELLING[moment.mark] + room * 14;
      if (worth > value) { value = worth; best = index; }
    });
    chosen.push(...left.splice(best, 1));
  }
  return recording.moments.filter((moment) => chosen.includes(moment));
}

export function buildStoryFilm(recording: StoryRecording): StoryFilm {
  const told = { ...recording, moments: chooseFilmMoments(recording) };
  const score = buildStoryScore(told, FILM_PACE);
  const rings = recording.rings.length;
  const landed = score.secondsAt(rings);
  return {
    told, score, seconds: HOLD + SINK + score.seconds,
    frameAt(seconds) {
      const at = Math.min(score.seconds, seconds - HOLD - SINK);
      if (at < 0) {
        const up = 1 - smooth((seconds - HOLD) / SINK);
        return { ring: rings * up, at: 0, up, cue: null, words: 0, title: 1 - smooth((seconds - HOLD) / (SINK * 0.6)), ending: false };
      }
      const cue = score.cueAt(at);
      return {
        ring: score.ringAt(at), at, cue,
        words: cue ? Math.min(smooth((at - cue.start) / 0.35), smooth((cue.end - at) / 0.25)) : 0,
        title: smooth((at - landed - 0.3) / 0.8), ending: at > landed,
      };
    },
  };
}
