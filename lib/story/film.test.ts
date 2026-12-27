import assert from "node:assert/strict";
import { test } from "node:test";
import { storyRingAt } from "@commit-atlas/core/story";
import { buildStoryIsland } from "@commit-atlas/svg/story";
import { STORIES } from "./catalog";
import { buildStoryFilm, chooseFilmMoments, STORY_FILMS } from "./film";
import { createStoryCamera, rewindShot } from "./score";

for (const { recording } of STORIES) {
  const film = buildStoryFilm(recording);
  const rings = recording.rings.length;

  test(`${recording.repo}: a film is about half a minute and tells its moments in order`, () => {
    assert.ok(film.seconds > 20 && film.seconds < 38, String(film.seconds));
    const told = film.told.moments;
    assert.ok(told.length >= 1 && told.length <= 7);
    assert.equal(told[0]!.mark, "first");
    assert.deepEqual(told, recording.moments.filter((moment) => told.includes(moment)));
    assert.ok(film.score.cues.every((cue) => cue.end - cue.start >= 1.59), "each stays long enough to read");
  });

  test(`${recording.repo}: it opens and ends on the finished island and never shows land early`, () => {
    assert.deepEqual([film.frameAt(0).ring, film.frameAt(0).title], [rings, 1]);
    const last = film.frameAt(film.seconds);
    assert.deepEqual([last.ring, last.title, last.ending], [rings, 1, true]);
    let ring = 0; let low = rings;
    for (let at = 0; at <= film.seconds; at += 1 / 30) {
      const frame = film.frameAt(at);
      if (at < 3) { assert.ok(frame.ring <= low + 1e-9, `rises while winding back at ${at}`); low = frame.ring; continue; }
      assert.ok(frame.ring >= ring - 1e-9, `goes back at ${at}`);
      ring = frame.ring;
      if (frame.cue) assert.ok(frame.ring >= storyRingAt(recording, film.told.moments[frame.cue.moment]!.date) - 0.01);
      assert.ok(!(frame.cue && frame.title > 0), "the closing title waits for the last moment");
    }
  });

  test(`${recording.repo}: the camera moves without a jump, also while winding back`, () => {
    const camera = createStoryCamera(film.told, buildStoryIsland(recording), film.score);
    const shot = (at: number) => {
      const frame = film.frameAt(at);
      return frame.up === undefined ? camera(frame.at) : rewindShot(camera(0), camera(film.score.seconds), frame.up);
    };
    let last = shot(0);
    for (let at = 0; at <= film.seconds; at += 1 / 30) {
      const next = shot(at);
      const turned = Math.atan2(Math.sin(next.turn - last.turn), Math.cos(next.turn - last.turn));
      assert.ok(Math.abs(turned) < 0.3, `turns ${turned} at ${at}`);
      assert.ok(Math.abs(next.distance - last.distance) < 0.4, `moves ${next.distance - last.distance} at ${at}`);
      last = next;
    }
  });
}

test("the owner's words come before a release, and the last commit is left to the ending", () => {
  const { recording } = STORIES[0]!;
  const release = recording.moments.find((moment) => moment.mark === "release")!;
  const owner = { ...release, id: "declared-1", mark: "declared", origin: "declared", title: "Why it began" } as const;
  const first = recording.moments[0]!;
  assert.deepEqual(chooseFilmMoments({ ...recording, moments: [first, release, owner] }, 2).map((moment) => moment.id), [first.id, "declared-1"]);
  assert.ok(chooseFilmMoments(recording, 99).every((moment) => moment.mark !== "latest"));
});

test("a film has an even size, which every video format needs", () => {
  for (const { width, height } of Object.values(STORY_FILMS)) assert.equal((width % 2) + (height % 2), 0);
});
