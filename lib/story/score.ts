import { STORY_BINS, storyDate, storyDay, storyRingAt, type StoryRecording } from "@commit-atlas/core/story";
import type { StoryIsland } from "@commit-atlas/svg/story";

/**
 * The pace of a story: which moment of history is on screen at each second of playback.
 *
 * Calendar time is a poor storyteller, so playback is edited. It hurries through quiet water, slows
 * where a lot happened, and stops at each moment long enough to read it. Only the pace is edited:
 * order, dates and sizes stay as recorded, and the timeline under the scene is always true to the
 * calendar.
 */
export interface StoryCue {
  /** Index into `recording.moments`. */
  readonly moment: number;
  readonly ring: number;
  readonly start: number;
  readonly end: number;
}

export interface StoryScore {
  readonly seconds: number;
  readonly cues: readonly StoryCue[];
  ringAt(seconds: number): number;
  /** First second at which playback reaches this ring. */
  secondsAt(ring: number): number;
  /** The moment being told at this second, if playback is resting on one. */
  cueAt(seconds: number): StoryCue | null;
}

/** Dark water before the first commit. */
const OPENING = 1.2;
/** Rest on the finished shore before the scene offers to play again. */
const CLOSING = 3;
const TRAVEL = 34;
const READING = 58;

export function buildStoryScore(recording: StoryRecording): StoryScore {
  const rings = recording.rings.length;
  const busiest = Math.max(1, ...recording.rings.map((ring) => ring.commits));
  const cost = [0];
  for (const ring of recording.rings) cost.push(cost[cost.length - 1]! + 0.22 + 0.78 * (ring.commits / busiest) ** 0.45);
  const whole = cost[rings]!;
  const costAt = (ring: number) => {
    const low = Math.min(rings - 1, Math.floor(ring));
    return cost[low]! + (cost[low + 1]! - cost[low]!) * (ring - low);
  };
  const ringOf = (spent: number) => {
    let low = 0; let high = rings;
    while (high - low > 1) { const middle = (low + high) >> 1; if (cost[middle]! <= spent) low = middle; else high = middle; }
    return Math.min(rings, low + (spent - cost[low]!) / (cost[low + 1]! - cost[low]!));
  };

  const rests = recording.moments.map((moment) => {
    const words = `${moment.title} ${moment.quote ?? ""} ${moment.detail ?? ""}`.split(/\s+/u).length;
    return Math.min(6, 2 + words / 5);
  });
  const squeeze = Math.min(1, READING / rests.reduce((sum, value) => sum + value, 0));

  // Knots: playback time against ring. Between two knots the ring eases from one to the other.
  const knots: { at: number; ring: number }[] = [{ at: 0, ring: 0 }, { at: OPENING, ring: 0 }];
  const cues: StoryCue[] = [];
  let clock = OPENING; let ring = 0;
  recording.moments.forEach((moment, index) => {
    const target = Math.max(ring, storyRingAt(recording, moment.date));
    const travel = ((costAt(target) - costAt(ring)) / whole) * TRAVEL;
    clock += target > ring ? Math.max(0.5, travel) : 0.25;
    knots.push({ at: clock, ring: target });
    const start = clock;
    clock += Math.max(2, rests[index]! * squeeze);
    // The first land rises while the first day is being read, but never past the next moment's own day.
    const next = recording.moments[index + 1];
    ring = target < 0.9 && target === storyRingAt(recording, recording.moments[0]!.date)
      ? Math.max(target, Math.min(0.9, rings, next ? storyRingAt(recording, next.date) : rings)) : target;
    knots.push({ at: clock, ring });
    cues.push({ moment: index, ring: target, start, end: clock });
  });
  if (ring < rings) {
    clock += Math.max(1, ((whole - costAt(ring)) / whole) * TRAVEL);
    knots.push({ at: clock, ring: rings });
  }
  const seconds = clock + CLOSING;
  knots.push({ at: seconds, ring: rings });

  const ringAt = (at: number) => {
    if (at <= 0) return 0;
    if (at >= seconds) return rings;
    let index = 1;
    while (knots[index]!.at < at) index += 1;
    const from = knots[index - 1]!; const to = knots[index]!;
    if (to.ring === from.ring || to.at === from.at) return to.ring;
    const part = (at - from.at) / (to.at - from.at);
    const eased = part * 0.35 + part * part * (3 - 2 * part) * 0.65;
    const start = costAt(from.ring);
    return Math.min(to.ring, Math.max(from.ring, ringOf(start + (costAt(to.ring) - start) * eased)));
  };
  return {
    seconds,
    cues,
    ringAt,
    secondsAt(target) {
      if (target >= rings) return seconds - CLOSING;
      let low = 0; let high = seconds;
      for (let step = 0; step < 40; step += 1) { const middle = (low + high) / 2; if (ringAt(middle) >= target) high = middle; else low = middle; }
      return high;
    },
    cueAt(at) {
      return cues.find((cue) => at >= cue.start - 0.001 && at < cue.end) ?? null;
    },
  };
}

export interface StoryShot { readonly turn: number; readonly tilt: number; readonly distance: number; readonly x: number; readonly y: number }

/**
 * The camera for a second of playback, as a pure function so that scrubbing back shows the same
 * shot. It starts close to the first rock, leans towards the side where each moment happened, and
 * draws back as the island grows.
 */
export function createStoryCamera(recording: StoryRecording, island: StoryIsland, score: StoryScore) {
  const widest = Array.from({ length: island.rings + 1 }, (_, ring) => {
    let reach = 0;
    for (let bin = 0; bin < island.bins; bin += 1) reach = Math.max(reach, island.reach(ring, bin));
    return reach;
  });
  const middleX = (island.bounds.left + island.bounds.right) / 2;
  const middleY = (island.bounds.top + island.bounds.bottom) / 2;
  const turns: { at: number; turn: number }[] = [{ at: 0, turn: -0.45 }];
  for (const cue of score.cues) {
    const { bin } = recording.moments[cue.moment]!;
    const last = turns[turns.length - 1]!.turn;
    let turn = last + 0.12;
    if (bin !== null) {
      const wanted = Math.PI - ((bin + 0.5) / STORY_BINS) * Math.PI * 2;
      const lean = Math.atan2(Math.sin(wanted - last), Math.cos(wanted - last));
      turn = last + Math.max(-0.75, Math.min(0.75, lean * 0.6));
    }
    turns.push({ at: cue.start + 0.4, turn }, { at: cue.end, turn: turn + 0.05 });
  }
  const end = turns[turns.length - 1]!.turn;
  turns.push({ at: score.seconds, turn: end + 0.35 });

  return (seconds: number): StoryShot => {
    const at = Math.max(0, Math.min(score.seconds, seconds));
    const ring = score.ringAt(at);
    const low = Math.min(island.rings - 1, Math.floor(ring));
    const reach = (widest[low]! + (widest[low + 1]! - widest[low]!) * (ring - low)) / 0.8;
    let index = 1;
    while (index < turns.length - 1 && turns[index]!.at < at) index += 1;
    const from = turns[index - 1]!; const to = turns[index]!;
    const part = to.at > from.at ? Math.min(1, Math.max(0, (at - from.at) / (to.at - from.at))) : 1;
    const ease = part * part * (3 - 2 * part);
    const finale = smooth((at - (score.seconds - 4.5)) / 4);
    const grown = Math.min(1, reach);
    return {
      turn: from.turn + (to.turn - from.turn) * ease,
      tilt: 0.5 + 0.2 * grown + 0.1 * finale,
      // Young land fills the frame as the finished island does, but the camera never comes closer than the first rock.
      distance: Math.hypot(0.72, 2.76 * grown) + 0.12 * finale,
      x: middleX * grown, y: middleY * grown,
    };
  };
}

export function smooth(value: number): number {
  const part = Math.min(1, Math.max(0, value));
  return part * part * (3 - 2 * part);
}

/** The calendar day a ring position stands for. */
export function storyDateAt(recording: Pick<StoryRecording, "span" | "stepDays">, ring: number): string {
  const day = Math.floor(storyDay(recording.span.from) + ring * recording.stepDays);
  return storyDate(Math.min(storyDay(recording.span.to), day));
}

/**
 * Commits by this ring. A step's commits count once it is over, never spread across it, so inside a
 * step the number is the least it can be: the finished steps, or the first or hundredth commit
 * where that one has been passed.
 */
export function storyCommitsBy(recording: StoryRecording, ring: number): { least: number; exact: boolean } {
  let known = 0;
  for (let index = 0; index < Math.floor(ring); index += 1) known += recording.rings[index]!.commits;
  let least = known;
  for (const moment of recording.moments) {
    if (storyRingAt(recording, moment.date) > ring + 1e-6) continue;
    if (moment.mark === "first") least = Math.max(least, 1);
    if (moment.mark === "count") least = Math.max(least, Number(/^count-(\d+)$/u.exec(moment.id)?.[1] ?? 0));
  }
  const inside = ring % 1 > 0 && (recording.rings[Math.floor(ring)]?.commits ?? 0) > 0;
  return { least, exact: !inside && least === known };
}

export function storyChapterAt(recording: Pick<StoryRecording, "chapters">, date: string): number {
  const index = recording.chapters.findIndex((chapter) => date <= chapter.to);
  return index < 0 ? recording.chapters.length - 1 : index;
}
