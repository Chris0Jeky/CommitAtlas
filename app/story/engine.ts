import { STORY_BINS, storyRingAt, type StoryRecording } from "@commit-atlas/core/story";
import { buildStoryIsland } from "@commit-atlas/svg/story";
import { buildStoryScore, createStoryCamera, rewindShot, smooth, storyChapterAt, storyCommitsBy, storyDateAt, type StoryScore } from "@/lib/story/score";
import { storyCount, storyDayText } from "@/lib/story/words";
import { placeStoryNames, storyNameSpots, type StoryNameSpot } from "./names";
import { createRelief, type Relief } from "./relief";

/**
 * Runs one story: the clock, the camera, the relief and everything that has to move with them.
 *
 * React draws the words and the buttons and changes them only when the story reaches a new moment.
 * Anything that changes every frame (pins, names, the playhead, the date) is moved here directly.
 */
export type StoryMode = "cover" | "playing" | "paused" | "ended";
export interface StoryNow { readonly mode: StoryMode; readonly cue: number | null; readonly chapter: number }

export interface StoryParts {
  readonly scene: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly pins: readonly HTMLElement[];
  readonly names: readonly HTMLElement[];
  readonly date: HTMLElement;
  readonly commits: HTMLElement;
  readonly slider: HTMLInputElement;
  readonly timeline: HTMLElement;
}

const REWIND = 1.5;
/** How long a moment stays on screen for a reader who prefers no motion. */
const STILL_REST = 4;

export class StoryEngine {
  readonly score: StoryScore;
  private readonly island;
  private readonly camera;
  private relief: Relief | null = null;
  private readonly rings: number;
  private readonly spots: readonly (readonly [number, number])[];
  private readonly seen: readonly number[];
  private readonly areas: readonly StoryNameSpot[];
  private mode: StoryMode = "cover";
  private at: number;
  private speed = 1;
  private rewind = 0;
  private swing = 0;
  private spin = 0;
  private idle = 0;
  private drag: { x: number; swing: number } | null = null;
  private clock = 0;
  private last = 0;
  private frame = 0;
  private visible = true;
  private dirty = true;
  private told: StoryNow | null = null;
  private readonly stop = new AbortController();
  private readonly still: MediaQueryList;
  private slow = 0;
  private level = 0.55;
  private ratio = 1;

  constructor(
    private readonly recording: StoryRecording,
    private readonly parts: StoryParts,
    private readonly tell: (now: StoryNow) => void,
    /** The browser took the drawing surface away; the page shows the chart from here on. */
    private readonly lost: () => void,
  ) {
    this.island = buildStoryIsland(recording);
    this.rings = this.island.rings;
    this.score = buildStoryScore(recording);
    this.camera = createStoryCamera(recording, this.island, this.score);
    this.at = this.score.seconds;
    this.still = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.seen = this.score.cues.map((cue) => cue.ring);
    // A moment stands on the shore of its own day. Whole-project moments share the leading side.
    this.spots = recording.moments.map((moment, index) => {
      const ring = storyRingAt(recording, moment.date);
      return this.island.place(ring, moment.bin === null ? (index * 47) % STORY_BINS : moment.bin + 0.5);
    });
    this.areas = storyNameSpots(recording);
  }

  /** Resolves true once the relief is drawn, false when this browser cannot draw it. `cue` opens the story at that moment. */
  async start(cue?: number): Promise<boolean> {
    const { canvas, scene } = this.parts;
    const small = scene.clientWidth < 700;
    const relief = await createRelief(canvas, this.island, { size: small ? 440 : 600, signal: this.stop.signal, keep: true });
    if (!relief || this.stop.signal.aborted) { relief?.dispose(); return false; }
    this.relief = relief;
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    this.areas.forEach((area, index) => { area.width = this.parts.names[index]?.offsetWidth ?? 0; });
    const signal = this.stop.signal;
    const size = new ResizeObserver(() => { this.fit(); });
    size.observe(scene);
    const seen = new IntersectionObserver(([entry]) => { this.visible = entry?.isIntersecting ?? true; this.wake(); });
    seen.observe(scene);
    signal.addEventListener("abort", () => { size.disconnect(); seen.disconnect(); });
    document.addEventListener("visibilitychange", () => { this.last = 0; this.wake(); }, { signal });
    this.still.addEventListener("change", () => {
      this.held = 0;
      if (this.still.matches) {
        this.spin = 0;
        // The cover turns while it waits; a still picture is framed on its moment, so that turn must go.
        this.idle = 0;
        if (this.rewind > 0) { this.rewind = 0; this.at = this.score.cues[0]?.start ?? 0; }
      }
      this.touch();
    }, { signal });
    canvas.addEventListener("webglcontextlost", () => {
      this.at = this.score.seconds;
      this.mode = "cover";
      this.rewind = 0;
      this.draw(this.rings);
      this.report();
      this.dispose();
      this.lost();
    }, { signal });
    scene.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || (event.target as Element).closest("a,button,input")) return;
      this.drag = { x: event.clientX, swing: this.swing };
      scene.setPointerCapture(event.pointerId);
    }, { signal });
    scene.addEventListener("pointermove", (event) => {
      if (!this.drag) return;
      const next = this.drag.swing - ((event.clientX - this.drag.x) / Math.max(320, scene.clientWidth)) * 3.4;
      this.spin = this.still.matches ? 0 : next - this.swing;
      this.swing = next;
      this.touch();
    }, { signal });
    const release = () => { this.drag = null; };
    scene.addEventListener("pointerup", release, { signal });
    scene.addEventListener("pointercancel", release, { signal });
    this.fit();
    if (cue === undefined) this.report();
    else this.show(cue);
    return true;
  }

  dispose(): void {
    this.stop.abort();
    cancelAnimationFrame(this.frame);
    this.relief?.dispose();
    this.relief = null;
  }

  play(): void {
    if (this.mode === "cover" || this.mode === "ended" || this.at >= this.score.seconds - 0.05) {
      this.held = 0;
      this.rewind = this.still.matches ? 0 : REWIND;
      this.at = 0;
      if (this.still.matches) this.at = this.score.cues[0]?.start ?? 0;
    }
    this.mode = "playing";
    this.touch();
    this.report();
  }

  pause(): void {
    if (this.mode !== "playing") return;
    this.mode = "paused";
    this.rewind = 0;
    this.report();
  }

  toggle(): void { if (this.mode === "playing") this.pause(); else this.play(); }

  setSpeed(value: number): void { this.speed = value; }

  /** Go to a moment and stay there. */
  show(cue: number): void {
    const target = this.score.cues[Math.min(this.score.cues.length - 1, Math.max(0, cue))];
    if (!target) return;
    this.rewind = 0;
    this.held = 0;
    this.at = target.start + 0.01;
    this.mode = "paused";
    this.touch();
    this.report();
  }

  step(direction: 1 | -1): void {
    const { cues } = this.score;
    if (this.mode === "cover") { this.show(direction > 0 ? 0 : cues.length - 1); return; }
    const current = cues.findIndex((cue) => this.at < cue.end);
    const inside = this.score.cueAt(this.at) !== null;
    const from = current < 0 ? cues.length : current;
    this.show(direction > 0 ? (inside ? from + 1 : from) : from - 1);
  }

  /** Scrub to a position on the calendar. */
  seek(ring: number): void {
    this.rewind = 0;
    this.held = 0;
    this.at = ring >= this.rings ? this.score.seconds - 0.1 : this.score.secondsAt(ring);
    this.mode = "paused";
    this.touch();
    this.report();
  }

  private fit(): void {
    const { scene } = this.parts;
    this.relief?.resize(scene.clientWidth, scene.clientHeight, this.ratio);
    this.touch();
  }

  private touch(): void { this.dirty = true; this.wake(); }

  private wake(): void {
    if (this.frame === 0 && this.relief && this.visible && !document.hidden) this.frame = requestAnimationFrame((time) => { this.tick(time); });
  }

  private tick(time: number): void {
    this.frame = 0;
    if (!this.relief || !this.visible || document.hidden) { this.last = 0; return; }
    const quiet = this.still.matches;
    const gap = this.last ? (time - this.last) / 1000 : 0;
    // The sea alone does not need every frame.
    if (this.mode !== "playing" && !this.dirty && this.last && gap < 0.045) { this.wake(); return; }
    const spent = Math.min(0.1, gap);
    this.last = time;
    if (!quiet) this.adapt(gap);
    const needsDraw = this.dirty;
    this.dirty = false;
    if (!quiet) {
      this.clock += spent;
      // The finished island turns slowly while it waits; the story eases that turn away instead of dropping it.
      this.idle = this.mode === "cover" || this.mode === "ended" ? this.idle + spent * 0.035
        : Math.atan2(Math.sin(this.idle), Math.cos(this.idle)) * Math.exp(-spent * 1.2);
    }
    if (!this.drag && Math.abs(this.spin) > 0.0004) { this.swing += this.spin; this.spin *= 0.92; this.dirty = true; }

    // While a reduced-motion slide is held, only its clock changes. There is
    // no new camera, relief, label, date or count to draw until the next cue.
    if (quiet && this.mode === "playing") {
      const advanced = this.stillStep(spent);
      if (!advanced && !needsDraw) { this.wake(); return; }
      this.report();
    }
    let ring = this.score.ringAt(this.at);
    if (this.mode === "playing" && !quiet) {
      if (this.rewind > 0) {
        this.rewind = Math.max(0, this.rewind - spent);
        ring = this.rings * smooth(this.rewind / REWIND);
      } else {
        this.at += spent * this.speed;
        if (this.at >= this.score.seconds) { this.at = this.score.seconds; this.mode = "ended"; }
        ring = this.score.ringAt(this.at);
      }
      this.report();
    }
    this.draw(ring);
    if (this.mode === "playing" || !quiet || this.dirty) this.wake();
  }

  private held = 0;
  /** Without motion the story is a sequence of still pictures, one per moment. */
  private stillStep(spent: number): boolean {
    this.held += spent * this.speed;
    if (this.held < STILL_REST) return false;
    this.held = 0;
    const next = this.score.cues.find((cue) => cue.start > this.at + 0.02);
    if (next) this.at = next.start + 0.01;
    else { this.at = this.score.seconds; this.mode = "ended"; }
    return true;
  }

  /** Give up sharpness before smoothness on a slow device. */
  private adapt(gap: number): void {
    if (this.mode !== "playing" || gap <= 0 || gap > 0.5) return;
    this.slow = this.slow * 0.95 + gap * 0.05;
    if (this.slow > 0.034 && this.ratio > 0.8) { this.ratio = Math.max(0.8, this.ratio * 0.8); this.slow = 0; this.fit(); }
  }

  private draw(ring: number): void {
    const relief = this.relief!;
    const { scene, pins, names, date, commits, slider, timeline } = this.parts;
    const shot = this.rewind > 0
      ? rewindShot(this.camera(0), this.camera(this.score.seconds), smooth(this.rewind / REWIND)) : this.camera(this.at);
    const resting = this.mode === "cover" || this.mode === "ended";
    const wide = scene.clientWidth >= 900;
    // On a phone the title is above the island on the cover and the caption is below it in the story.
    const level = resting ? 0.55 : 0.42;
    this.level += (level - this.level) * (this.still.matches ? 1 : 0.06);
    relief.draw({
      ring, clock: this.clock, lift: wide ? 0.5 : this.level, aside: wide ? 0.6 : 0.5,
      camera: { ...shot, turn: shot.turn + this.swing + this.idle, distance: shot.distance * (wide ? 1 : 1.06) },
    });
    const cue = this.rewind > 0 ? null : this.score.cueAt(this.at);
    pins.forEach((pin, index) => {
      const shown = this.rewind === 0 && ring >= this.seen[index]! - 0.001 && this.at >= this.score.cues[index]!.start - 0.001;
      const [x, y] = this.spots[index]!;
      const spot = shown ? relief.project(x, y, 0.004) : null;
      pin.style.opacity = spot ? (spot.hidden ? "0.16" : "1") : "0";
      if (spot) pin.style.transform = `translate(${spot.left.toFixed(1)}px,${spot.top.toFixed(1)}px)`;
      pin.toggleAttribute("data-now", cue?.moment === index);
    });
    this.label(relief, names, ring, scene);
    const position = `${((ring / this.rings) * 100).toFixed(3)}%`;
    timeline.style.setProperty("--played", position);
    const day = storyDateAt(this.recording, ring);
    // The date and the land always agree. A moment has its own date beside its words.
    const held = cue && ring <= cue.ring + 0.001 ? this.recording.moments[cue.moment]!.date : day;
    const words = storyDayText(held);
    if (date.textContent !== words) date.textContent = words;
    const { least, exact } = storyCommitsBy(this.recording, ring);
    const count = exact ? storyCount(least) : `${storyCount(least)}+`;
    if (commits.textContent !== count) commits.textContent = count;
    slider.value = String(ring);
    slider.setAttribute("aria-valuetext", words);
  }

  private label(relief: Relief, names: readonly HTMLElement[], ring: number, scene: HTMLElement): void {
    const placed = placeStoryNames(this.island, this.areas, relief, ring, { width: scene.clientWidth, line: 17, most: scene.clientWidth >= 900 ? 8 : 5 });
    names.forEach((name, index) => {
      const spot = placed.get(index);
      if (spot) name.style.transform = `translate(${spot.left.toFixed(1)}px,${(spot.top - 8).toFixed(1)}px)`;
      name.style.opacity = spot ? "1" : "0";
    });
  }

  private report(): void {
    const cue = this.mode === "cover" || this.rewind > 0 ? null : this.score.cueAt(this.at)?.moment ?? null;
    const day = cue === null ? storyDateAt(this.recording, this.score.ringAt(this.at)) : this.recording.moments[cue]!.date;
    const now: StoryNow = { mode: this.mode, cue, chapter: storyChapterAt(this.recording, day) };
    if (this.told && this.told.mode === now.mode && this.told.cue === now.cue && this.told.chapter === now.chapter) return;
    this.told = now;
    this.tell(now);
  }
}
