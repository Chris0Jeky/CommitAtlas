import type { StoryChapter, StoryMoment, StoryRecording } from "@commit-atlas/core/story";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** `7 Apr 2005`. Fixed English, so the server and the browser always print the same text. */
export function storyDayText(date: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function storyCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
}

/** `21 years`, `8 months` or `12 days`, rounded down so it never claims more than was recorded. */
export function storyLength(span: StoryRecording["span"]): string {
  const [fromYear, fromMonth, fromDay] = span.from.split("-").map(Number) as [number, number, number];
  const [toYear, toMonth, toDay] = span.to.split("-").map(Number) as [number, number, number];
  const months = (toYear - fromYear) * 12 + toMonth - fromMonth - (toDay < fromDay ? 1 : 0);
  const say = (value: number, unit: string) => `${value} ${unit}${value === 1 ? "" : "s"}`;
  if (months >= 24) return say(Math.floor(months / 12), "year");
  if (months >= 1) return say(months, "month");
  return say(Math.round((Date.parse(`${span.to}T00:00:00Z`) - Date.parse(`${span.from}T00:00:00Z`)) / 86_400_000) + 1, "day");
}

export const STORY_ORIGIN_WORDS: Readonly<Record<StoryMoment["origin"], string>> = {
  observed: "Read from Git",
  derived: "Worked out from Git",
  declared: "Written by the owner",
};

export function storySourceWords(moment: StoryMoment): string {
  if (moment.url === null) return "No source given";
  if (/\/commit\/[0-9a-f]+$/u.test(moment.url)) return "Open the commit";
  if (moment.url.includes("/releases/tag/")) return "Open the release";
  if (moment.url.includes("/commits")) return "Open these commits";
  return "Open the source";
}

export function storyMomentsIn(recording: StoryRecording, chapter: StoryChapter): readonly StoryMoment[] {
  return recording.moments.filter((moment) => moment.date >= chapter.from && moment.date <= chapter.to);
}

/** `git/git, 7 Apr 2005: The first commit`. What a shared moment is called where only its link is seen. */
export function storyMomentTitle(repo: string, moment: StoryMoment): string {
  return `${repo}, ${storyDayText(moment.date)}: ${moment.title}`;
}

export function storyMomentAnchor(moment: StoryMoment): string {
  return `at-${moment.id}`;
}
