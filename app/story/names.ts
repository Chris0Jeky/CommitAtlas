import { storyRingAt, type StoryRecording } from "@commit-atlas/core/story";
import type { StoryIsland } from "@commit-atlas/svg/story";
import type { Relief } from "./relief";

export interface StoryNameSpot {
  readonly bin: number;
  readonly ring: number;
  readonly touches: number;
  /** Measured width of the drawn name. */
  width: number;
}

export function storyNameSpots(recording: StoryRecording): readonly StoryNameSpot[] {
  return recording.areas.map((area) => ({
    bin: (area.from + area.to) / 2, ring: storyRingAt(recording, area.since), touches: area.touches, width: 0,
  }));
}

/** Area names sit just off the coast; a smaller area gives way to a larger one. Keyed by area index. */
export function placeStoryNames(
  island: StoryIsland, spots: readonly StoryNameSpot[], relief: Relief, ring: number,
  room: { readonly width: number; readonly line: number; readonly most: number },
): ReadonlyMap<number, { readonly left: number; readonly top: number }> {
  const placed = new Map<number, { left: number; top: number }>();
  const taken: { left: number; right: number; top: number }[] = [];
  const order = spots.map((_, index) => index).sort((a, b) => spots[b]!.touches - spots[a]!.touches).slice(0, room.most);
  for (const index of order) {
    const area = spots[index]!;
    if (ring <= area.ring + 0.2 || ring <= island.rings * 0.04) continue;
    const [x, y] = island.place(ring, area.bin);
    const push = 1 + 0.13 / Math.max(0.25, Math.hypot(x, y) || 1);
    const spot = relief.project(x * push, y * push, 0);
    const half = area.width / 2 + (room.line * 6) / 17;
    const left = spot.left - half; const right = spot.left + half;
    if (spot.hidden || left <= 4 || right >= room.width - 4) continue;
    if (taken.some((other) => Math.abs(other.top - spot.top) < room.line && left < other.right && right > other.left)) continue;
    taken.push({ left, right, top: spot.top });
    placed.set(index, { left: spot.left - area.width / 2, top: spot.top });
  }
  return placed;
}
