import { STORY_BINS, storyRingAt, type StoryRecording } from "@commit-atlas/core/story";
import { buildStoryIsland } from "@commit-atlas/svg/story";
import { buildStoryFilm, STORY_FILMS, type StoryFilmFrame, type StoryFilmShape } from "@/lib/story/film";
import { storyRampColour } from "@/lib/story/ramp";
import { createStoryCamera, rewindShot, storyChapterAt, storyCommitsBy, storyDateAt, storyDateMarks } from "@/lib/story/score";
import { storyCount, storyDayText, storyLength } from "@/lib/story/words";
import { placeStoryNames, storyNameSpots } from "./names";
import { createRelief, type Relief } from "./relief";

/**
 * Films a story: draws every frame on one canvas, words included, and lets the browser record it.
 * Nothing is uploaded and no library is used. A film is recorded as fast as it plays, because that is
 * the only pace the browser's recorder has.
 */
export interface StoryFilmFile { readonly blob: Blob; readonly end: "mp4" | "webm"; readonly seconds: number; /** H.264, which every phone opens. */ readonly common: boolean }

const FOAM = "233,239,226";
const MIST = "163,176,171";
const LAMP = "255,209,102";
const NIGHT = "5,7,10";
const SERIF = 'Georgia, "Times New Roman", serif';
/** About 9 MB for a film, below the 10 MB that a GitHub README takes from a free account. */
const BITS = 2_300_000;
const FRAMES = 30;

/** The first of these the browser can write. H.264 plays everywhere; the others do not open on every phone. */
const KINDS = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.4d4028", "video/mp4", "video/webm;codecs=vp9", "video/webm"] as const;

export function storyFilmKind(): (typeof KINDS)[number] | null {
  if (typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype)) return null;
  return KINDS.find((kind) => MediaRecorder.isTypeSupported(kind)) ?? null;
}

export async function filmStory(options: {
  readonly recording: StoryRecording;
  readonly shape: StoryFilmShape;
  readonly canvas: HTMLCanvasElement;
  /** Where the story can be played, printed at the end. Absent for a history opened from a file. */
  readonly address?: string;
  readonly signal: AbortSignal;
  readonly progress: (seconds: number, whole: number) => void;
}): Promise<StoryFilmFile | null> {
  const { canvas, recording, shape, signal, progress } = options;
  const kind = storyFilmKind();
  const pen = canvas.getContext("2d", { alpha: false });
  if (!kind || !pen) throw new Error("This browser cannot record a film.");
  const { width, height } = STORY_FILMS[shape];
  canvas.width = width; canvas.height = height;
  const film = buildStoryFilm(recording);
  const island = buildStoryIsland(recording);
  const sheet = document.createElement("canvas");
  const relief = await createRelief(sheet, island, { size: 600, signal, keep: true });
  if (!relief || signal.aborted) {
    relief?.dispose();
    if (signal.aborted) return null;
    throw new Error("This browser cannot draw the scene, so there is nothing to film.");
  }
  // A phone may turn its screen off after 30 seconds, just before the end. Asking is free and may be refused.
  const awake = navigator.wakeLock?.request("screen").catch(() => null);
  try {
    relief.resize(width, height, 1);
    await Promise.race([document.fonts.ready, new Promise((done) => { signal.addEventListener("abort", done, { once: true }); })]);
    const draw = director({ ...options, pen, relief, sheet, film, island, sans: getComputedStyle(document.body).fontFamily });
    draw(0, 0);
    // Stop may have been pressed while the fonts were awaited.
    if (signal.aborted) return null;
    return await record({ canvas, kind, whole: film.seconds, draw, signal, progress });
  } finally {
    void awake?.then((lock) => lock?.release()).catch(() => undefined);
    relief.dispose();
  }
}

/** Plays `draw` from the first second to the last while the browser records the canvas. */
async function record({ canvas, kind, whole, draw, signal, progress }: {
  readonly canvas: HTMLCanvasElement; readonly kind: string; readonly whole: number;
  readonly draw: (seconds: number, gap: number) => void;
  readonly signal: AbortSignal; readonly progress: (seconds: number, whole: number) => void;
}): Promise<StoryFilmFile | null> {
  const stream = canvas.captureStream(FRAMES);
  const listening = new AbortController();
  const parts: Blob[] = [];
  /** How far the story is, and how long the file is. A slow device tells the same story in a longer file. */
  let at = 0; let taken = 0;
  let last = 0; let frame = 0;
  try {
    const recorder = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: BITS });
    const finished = new Promise<void>((resolve, reject) => {
      const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
      const tick = (time: number) => {
        frame = requestAnimationFrame(tick);
        if (document.hidden) { last = 0; return; }
        // The recorder takes 30 pictures a second; drawing more only costs heat.
        if (last && time - last < 1000 / FRAMES - 4) return;
        const gap = last ? (time - last) / 1000 : 0;
        last = time;
        taken += gap;
        at += Math.min(0.1, gap);
        try {
          draw(Math.min(whole, at), Math.min(0.1, gap));
          progress(Math.min(whole, at), whole);
        } catch (error) { reject(error); return; }
        if (at >= whole + 0.2) { cancelAnimationFrame(frame); stop(); }
      };
      // A hidden page draws nothing, so the film waits with it.
      const wait = () => {
        last = 0;
        if (document.hidden) { if (recorder.state === "recording") recorder.pause(); }
        else if (recorder.state === "paused") recorder.resume();
      };
      recorder.ondataavailable = (event) => { if (event.data.size > 0) parts.push(event.data); };
      recorder.onerror = () => { reject(new Error("The browser stopped recording.")); };
      recorder.onstop = () => { resolve(); };
      signal.addEventListener("abort", stop, { signal: listening.signal });
      document.addEventListener("visibilitychange", wait, { signal: listening.signal });
      recorder.start(1000);
      wait();
      frame = requestAnimationFrame(tick);
    });
    try { await finished; } finally { if (recorder.state !== "inactive") recorder.stop(); }
    if (signal.aborted) return null;
    const blob = new Blob(parts, { type: kind.split(";")[0]! });
    if (blob.size === 0 || at < whole) throw new Error("The browser stopped recording.");
    return {
      blob, end: kind.startsWith("video/mp4") ? "mp4" : "webm", seconds: taken,
      // A browser asked for plain MP4 says here what it really wrote.
      common: /avc[13]/u.test(recorder.mimeType || kind),
    };
  } finally {
    cancelAnimationFrame(frame);
    listening.abort();
    for (const track of stream.getTracks()) track.stop();
  }
}

/** Returns the function that draws the frame for one second of the film. */
function director({ recording, shape, address, pen, relief, sheet, film, island, sans }: {
  readonly recording: StoryRecording; readonly shape: StoryFilmShape; readonly address?: string;
  readonly pen: CanvasRenderingContext2D; readonly relief: Relief; readonly sheet: HTMLCanvasElement;
  readonly film: ReturnType<typeof buildStoryFilm>; readonly island: ReturnType<typeof buildStoryIsland>; readonly sans: string;
}): (seconds: number, gap: number) => void {
  const { width, height } = STORY_FILMS[shape];
  const tall = shape === "tall";
  const edge = tall ? 60 : 84;
  const [owner, name] = recording.repo.split("/") as [string, string];
  const rings = recording.rings.length;
  const camera = createStoryCamera(film.told, island, film.score);
  const names = storyNameSpots(recording);
  const nameFont = `italic 400 ${tall ? 26 : 25}px ${SERIF}`;
  pen.font = nameFont;
  names.forEach((spot, index) => { spot.width = pen.measureText(recording.areas[index]!.label).width; });
  // A moment of the whole project has no direction of its own. It stands where the page puts it.
  const spots = film.told.moments.map((moment) => island.place(
    storyRingAt(recording, moment.date), moment.bin === null ? (recording.moments.indexOf(moment) * 47) % STORY_BINS : moment.bin + 0.5));
  const shown = names.map(() => ({ ink: 0, left: 0, top: 0 }));
  let chapter = -1; let chapterInk = 0; let clock = 0;

  const write = (text: string, x: number, y: number, font: string, colour: string, align: CanvasTextAlign = "left") => {
    pen.font = font; pen.fillStyle = colour; pen.textAlign = align; pen.fillText(text, x, y);
  };
  const lines = (text: string, font: string, room: number, most: number): string[] => {
    pen.font = font;
    const out: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/u)) {
      const next = line ? `${line} ${word}` : word;
      if (pen.measureText(next).width <= room || !line) { line = next; continue; }
      out.push(line); line = word;
    }
    out.push(line);
    const kept = out.slice(0, most);
    if (out.length > most) kept[most - 1] += " …";
    return kept.map((item) => {
      let end = item;
      while (end.length > 2 && pen.measureText(end).width > room) end = `${end.replace(/ ?…$/u, "").slice(0, -1)}…`;
      return end;
    });
  };
  /** The largest size at which the text fits the room on one line. */
  const fitted = (text: string, size: number, room: number, font: (size: number) => string, least = 28) => {
    pen.font = font(size);
    return font(Math.max(least, Math.min(size, Math.floor((size * room) / pen.measureText(text).width))));
  };
  /** One line, cut with an ellipsis when a very long name does not fit even then. */
  const line = (text: string, x: number, y: number, font: string, colour: string, room: number) => { write(lines(text, font, room, 1)[0]!, x, y, font, colour); };
  const shade = (from: number, to: number) => {
    const fade = pen.createLinearGradient(0, from, 0, to);
    fade.addColorStop(0, `rgba(${NIGHT},0)`); fade.addColorStop(1, `rgba(${NIGHT},0.9)`);
    pen.fillStyle = fade;
    pen.fillRect(0, Math.min(from, to), width, Math.abs(to - from));
  };

  const measure = (text: string, font: string) => { pen.font = font; return pen.measureText(text).width; };
  const dayFont = `500 28px ${sans}`;

  const strip = tall ? { left: edge, right: width - edge, top: 1112, foot: 1184 } : { left: edge, right: width - edge - 300, top: 908, foot: 980 };
  const step = (strip.right - strip.left) / rings;
  const busiest = Math.max(1, ...recording.rings.map((ring) => ring.commits));
  const years = storyDateMarks(recording, { from: 0.04, to: 0.96 });
  const timeline = (ring: number) => {
    const { left, right, top, foot } = strip;
    recording.rings.forEach((item, index) => {
      if (item.commits === 0) return;
      const tallness = (foot - top) * (0.06 + 0.94 * Math.sqrt(item.commits / busiest));
      const bar = (part: number, ink: number) => {
        pen.globalAlpha = ink;
        pen.fillStyle = storyRampColour(1 - (index + 0.5) / rings);
        pen.fillRect(left + (index + 0.12) * step, foot - tallness, Math.max(1, step * 0.76) * part, tallness);
      };
      bar(1, 0.24);
      const played = Math.min(1, Math.max(0, ring - index));
      if (played > 0) bar(played, 1);
    });
    pen.globalAlpha = 1;
    pen.fillStyle = `rgba(${FOAM},0.16)`;
    pen.fillRect(left, foot, right - left, 2);
    for (const mark of years) write(mark.text, left + mark.at * (right - left), foot + 36, `400 24px ${sans}`, `rgb(${MIST})`, "center");
    pen.fillStyle = `rgb(${LAMP})`;
    pen.fillRect(left + (ring / rings) * (right - left) - 2, top - 6, 4, foot - top + 16);
  };

  const cover = (frame: StoryFilmFrame) => {
    // One title leaves before the other arrives.
    const ink = Math.max(0, frame.title * 2 - 1);
    if (ink <= 0) return;
    pen.globalAlpha = ink;
    pen.shadowColor = `rgb(${NIGHT})`; pen.shadowBlur = 16;
    const room = tall ? width - edge * 2 : width * 0.46;
    line(`The story of ${owner} /`, edge, edge + 28, `400 32px ${sans}`, `rgb(${MIST})`, room);
    const font = fitted(name, tall ? 190 : 180, room, (size) => `italic 400 ${size}px ${SERIF}`);
    const size = Number(/(\d+)px/u.exec(font)![1]);
    line(name, edge - size * 0.02, edge + 40 + size * 0.86, font, `rgb(${FOAM})`, room);
    const sum = `${storyLength(recording.span)} and ${storyCount(recording.commits)} commits${frame.ending ? "" : ","}`;
    const foot = edge + 40 + size * 1.12 + 54;
    write(sum, edge, foot, `500 38px ${sans}`, `rgb(${FOAM})`);
    write(frame.ending ? `The shore is ${storyDayText(recording.span.to)}.` : "rising out of the sea.", edge, foot + 50, `500 38px ${sans}`, `rgb(${FOAM})`);
    if (frame.ending) {
      const low = strip.top - 44;
      if (address) {
        write("Play it, and open every source:", edge, low - 42, `400 28px ${sans}`, `rgb(${MIST})`);
        write(address, edge, low, fitted(address, 34, tall ? width - edge * 2 : width * 0.6, (value) => `500 ${value}px ${sans}`, 12), `rgb(${LAMP})`);
      } else write("Drawn from its own Git history with CommitAtlas", edge, low, `400 28px ${sans}`, `rgb(${MIST})`);
    }
    pen.shadowBlur = 0;
    pen.globalAlpha = 1;
  };

  /** The words of the current moment, and the box they stand in. */
  const wordsOf = (frame: StoryFilmFrame) => {
    const moment = frame.cue ? film.told.moments[frame.cue.moment] : undefined;
    if (!moment || frame.words <= 0) return null;
    const room = tall ? width - edge * 2 - 30 : 760;
    const titleFont = `600 ${tall ? 50 : 46}px ${sans}`;
    const quoteFont = `italic 400 ${tall ? 34 : 31}px ${SERIF}`;
    const title = lines(moment.title, titleFont, room, 2);
    const quote = moment.quote ? lines(`“${moment.quote}”`, quoteFont, room, 2) : [];
    const until = moment.until ? ` to ${storyDayText(moment.until)}` : "";
    const high = 40 + title.length * 56 + quote.length * 44;
    const day = `${storyDayText(moment.date)}${until}`;
    const wide = Math.max(0, ...title.map((line) => measure(line, titleFont)), ...quote.map((line) => measure(line, quoteFont)), measure(day, dayFont));
    return { titleFont, quoteFont, title, quote, day, high, top: strip.top - 44 - high, right: edge + 28 + wide };
  };
  const caption = (frame: StoryFilmFrame, own: NonNullable<ReturnType<typeof wordsOf>>) => {
    const { titleFont, quoteFont, title, quote, day, high } = own;
    const top = own.top + (1 - frame.words) * 14;
    pen.globalAlpha = frame.words;
    if (!tall) {
      // On a wide film the words share their height with the land.
      const veil = pen.createLinearGradient(0, 0, own.right + 160, 0);
      veil.addColorStop(0, `rgba(${NIGHT},0.86)`); veil.addColorStop(0.7, `rgba(${NIGHT},0.72)`); veil.addColorStop(1, `rgba(${NIGHT},0)`);
      pen.fillStyle = veil;
      pen.fillRect(0, own.top - 34, own.right + 160, high + 56);
    }
    pen.fillStyle = `rgb(${LAMP})`;
    pen.fillRect(edge, top - 4, 4, high);
    let y = top + 22;
    write(day, edge + 28, y, dayFont, `rgb(${LAMP})`);
    y += 4;
    for (const line of title) { y += 56; write(line, edge + 28, y - 4, titleFont, `rgb(${FOAM})`); }
    for (const line of quote) { y += 44; write(line, edge + 28, y - 2, quoteFont, `rgb(${FOAM})`); }
    pen.globalAlpha = 1;
  };

  return (seconds, gap) => {
    clock += gap;
    const frame = film.frameAt(seconds);
    const { ring } = frame;
    const shot = frame.up === undefined ? camera(frame.at) : rewindShot(camera(0), camera(film.score.seconds), frame.up);
    relief.draw({
      ring, clock, lift: tall ? 0.47 + 0.07 * frame.title : 0.44, aside: tall ? 0.5 : 0.62,
      // A tall film is seen small, so the land fills more of it and the sea may run past the edges. The title needs room.
      camera: { ...shot, distance: shot.distance * (tall ? 0.83 + 0.12 * frame.title : 0.97) },
    });
    pen.textBaseline = "alphabetic";
    pen.drawImage(sheet, 0, 0);
    shade(strip.top - (tall ? 330 : 260), strip.top - 10);
    pen.fillStyle = `rgba(${NIGHT},0.9)`;
    pen.fillRect(0, strip.top - 10, width, height);

    // Names of the areas, eased in and out so that none of them flickers.
    const placed = placeStoryNames(island, names, relief, ring, { width, line: 34, most: tall ? 5 : 8 });
    const words = wordsOf(frame);
    const clear = (left: number, top: number) => top < strip.top - 30 && !(words && left < words.right + 30 && top > words.top - 40);
    names.forEach((_, index) => {
      const found = placed.get(index);
      const spot = found && clear(found.left, found.top) ? found : undefined;
      const own = shown[index]!;
      if (spot) { own.left = spot.left; own.top = spot.top; }
      own.ink += ((spot ? 1 : 0) - own.ink) * Math.min(1, gap * 7);
      if (own.ink < 0.02) return;
      pen.globalAlpha = own.ink * (1 - frame.title);
      pen.shadowColor = `rgb(${NIGHT})`; pen.shadowBlur = 10;
      write(recording.areas[index]!.label, own.left, own.top + 8, nameFont, "rgba(191,233,221,0.9)");
      pen.shadowBlur = 0;
    });
    pen.globalAlpha = 1;

    film.told.moments.forEach((moment, index) => {
      const cue = film.score.cues[index]!;
      if (seconds < 3 || frame.at < cue.start) return;
      const [x, y] = spots[index]!;
      const spot = relief.project(x, y, 0.004);
      const now = frame.cue === cue;
      if (!now && !clear(spot.left, spot.top)) return;
      pen.globalAlpha = spot.hidden && !now ? 0.16 : 1;
      const dot = (top: number, size: number, colour: string) => { pen.fillStyle = colour; pen.beginPath(); pen.arc(spot.left, top, size, 0, Math.PI * 2); pen.fill(); };
      if (now) {
        const lift = 110 * frame.words;
        pen.fillStyle = `rgba(${LAMP},0.75)`;
        pen.fillRect(spot.left - 1.5, spot.top - lift, 3, lift);
        pen.shadowColor = `rgba(${LAMP},0.8)`; pen.shadowBlur = 36;
        dot(spot.top - lift, 13, `rgb(${LAMP})`);
        pen.shadowBlur = 0;
      } else {
        dot(spot.top, 10, `rgba(${NIGHT},0.75)`);
        dot(spot.top, 7, moment.origin === "derived" ? `rgb(${NIGHT})` : `rgb(${FOAM})`);
        if (moment.origin === "derived") { pen.strokeStyle = `rgb(${FOAM})`; pen.lineWidth = 2.5; pen.stroke(); }
      }
    });
    pen.globalAlpha = 1;

    timeline(ring);
    const held = frame.cue && ring <= frame.cue.ring + 0.001 ? film.told.moments[frame.cue.moment]!.date : storyDateAt(recording, ring);
    const { least, exact } = storyCommitsBy(recording, ring);
    const count = `${storyCount(least)}${exact ? "" : "+"} commits`;
    if (tall) {
      write(storyDayText(held), edge, height - 56, `600 44px ${sans}`, `rgb(${FOAM})`);
      write(count, width - edge, height - 56, `400 34px ${sans}`, `rgb(${MIST})`, "right");
    } else {
      write(storyDayText(held), width - edge, strip.foot - 34, `600 40px ${sans}`, `rgb(${FOAM})`, "right");
      write(count, width - edge, strip.foot + 6, `400 29px ${sans}`, `rgb(${MIST})`, "right");
    }

    cover(frame);
    const left = 1 - Math.min(1, frame.title * 2);
    if (seconds >= 3 && left > 0) {
      const heading = tall ? width - edge * 2 : width * 0.5;
      const next = storyChapterAt(recording, held);
      if (next !== chapter) { chapter = next; chapterInk = 0; }
      chapterInk = Math.min(1, chapterInk + gap / 0.6);
      pen.globalAlpha = left;
      line(`${owner} / ${name}`, edge, edge + 28, `400 32px ${sans}`, `rgb(${MIST})`, heading);
      pen.globalAlpha = chapterInk * left;
      const { title } = recording.chapters[chapter]!;
      line(title, edge, edge + 104, fitted(title, tall ? 68 : 66, heading, (size) => `italic 400 ${size}px ${SERIF}`), `rgb(${FOAM})`, heading);
      pen.globalAlpha = 1;
    }
    if (words) caption(frame, words);
  };
}
