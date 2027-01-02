import { isRecord, safeHttpsUrl } from '@commit-atlas/github';
import type { ContributionSnapshot, DataMode, PortfolioSnapshot, ProjectSnapshot } from '@commit-atlas/github';
import { escapeXml, themes } from '../index.js';
import { compileSceneMotion, sceneClassName, sceneElementId, sceneUnavailable } from '../scene.js';
import type { RenderContext, SceneDefinition, SceneInputs, SceneLensProjection, SceneUnavailable } from '../scene.js';
import { badge, coverageBar, evidenceLabel, frame } from '../primitives/index.js';
import type { CoverageState } from '../primitives/index.js';
import type { MotionApplication } from '../motion/types.js';

interface CoverageRow {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly coverage: CoverageState;
  readonly projection?: 'summary' | 'warning';
}
interface CoverageModel { readonly synthetic: boolean; readonly rows: readonly CoverageRow[] }
const MODES: readonly string[] = ['live', 'demo', 'partial', 'stale', 'unavailable'];
const SOURCES = ['github-rest', 'github-graphql', 'github-profile-html', 'synthetic-demo'];
const CI_STATES = ['passing', 'failing', 'pending', 'stale', 'unconfigured', 'unavailable'] as const;
const RELEASE_STATES = ['published', 'none', 'unavailable'] as const;
const NO_SIGNAL = { state: 'unavailable' } as const;
const NOT_OBSERVED = { state: 'not-observed' } as const;
const UNAVAILABLE_REASON = 'Calendar, activity mix, CI and releases unavailable. Line changes not observed. Private activity not requested. Snapshot unavailable. Bars are neutral; no scan runs.';
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';

function mode(value: unknown): DataMode {
  return typeof value === 'string' && MODES.includes(value) ? value as DataMode : 'unavailable';
}
function count(value: unknown, maximum = 1_000_000): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= maximum;
}
function current(value: DataMode): boolean { return value === 'live' || value === 'demo'; }
function knownSource(value: unknown): boolean { return typeof value === 'string' && SOURCES.includes(value); }
function boundedText(value: unknown, maximum: number, nonempty = true): value is string {
  return typeof value === 'string' && (!nonempty || value.trim() !== '') && [...value].length <= maximum;
}
function publishedRelease(value: unknown): boolean {
  if (!isRecord(value) || !boundedText(value.tag, 255) || !boundedText(value.name, 255, false) ||
    !safeHttpsUrl(value.url) || !boundedText(value.publishedAt, 35)) return false;
  // GitHub release timestamps use UTC. Refuse rolled-over dates/times as well as missing fields.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u.test(value.publishedAt)) return false;
  const timestamp = Date.parse(value.publishedAt);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 19) !== value.publishedAt.slice(0, 19)) return false;
  return value.download === null || isRecord(value.download) &&
    boundedText(value.download.name, 255, false) && safeHttpsUrl(value.download.url) !== null;
}
function utcDay(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : null;
}
/** Mirror the core calendar's bounded day records without deriving a new metric or filling gaps. */
function calendarDays(value: unknown): ReadonlyMap<string, number> | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 800) return null;
  const days = new Map<string, number>();
  for (let i = 0; i < value.length; i++) {
    const day: unknown = value[i];
    if (!isRecord(day) || typeof day.date !== 'string' || utcDay(day.date) === null ||
      !count(day.count, 100_000) || day.level !== undefined && !count(day.level, 4) ||
      Object.keys(day).some(key => !['date', 'count', 'level'].includes(key)) || days.has(day.date)) return null;
    days.set(day.date, day.count);
  }
  return days;
}
function calendarMatches(window: PortfolioSnapshot['metrics']['window'], days: ReadonlyMap<string, number> | null): boolean {
  if (!days) return false;
  const from = utcDay(window.from), to = utcDay(window.to);
  if (from === null || to === null || (to - from) / 86_400_000 + 1 !== window.days) return false;
  let observed = 0;
  for (const date of days.keys()) if (date >= window.from && date <= window.to) observed++;
  return observed === window.observedDays;
}
function observedZeroActivity(value: ContributionSnapshot, days: ReadonlyMap<string, number> | null): boolean {
  return value.totalContributions === 0 && days !== null && [...days.values()].every(value => value === 0);
}
/** Keep the declared-project denominator aligned with canonical manifest identity rules. */
function uniqueProjects(value: unknown): value is ProjectSnapshot[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 6) return false;
  const seen = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const project: unknown = value[i];
    if (!isRecord(project) || typeof project.repo !== 'string') return false;
    const slug = project.repo.trim(), parts = slug.split('/');
    if (parts.length !== 2 || !/^(?!-)(?!.*--)[A-Za-z0-9-]{1,39}(?<!-)$/u.test(parts[0]!) ||
      !/^(?!\.{1,2}$)(?!.*\.\.)[A-Za-z0-9._-]{1,100}$/u.test(parts[1]!)) return false;
    const key = slug.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}
function fraction(observed: number, total: number): CoverageState {
  if (total === 0) return NOT_OBSERVED;
  if (observed === 0) return NO_SIGNAL;
  return { state: observed === total ? 'complete' : 'partial', observed, total };
}
function unavailableRows(): CoverageRow[] {
  return [
    { id: 'calendar', label: 'CONTRIBUTION CALENDAR', detail: 'UNAVAILABLE', coverage: NO_SIGNAL },
    { id: 'mix', label: 'ACTIVITY MIX', detail: 'UNAVAILABLE', coverage: NO_SIGNAL },
    { id: 'ci', label: 'CI', detail: 'UNAVAILABLE', coverage: NO_SIGNAL },
    { id: 'releases', label: 'RELEASES', detail: 'UNAVAILABLE', coverage: NO_SIGNAL },
    { id: 'line-changes', label: 'LINE CHANGES', detail: 'NOT OBSERVED', coverage: NOT_OBSERVED },
    { id: 'private-activity', label: 'PRIVATE ACTIVITY', detail: 'NOT REQUESTED', coverage: NOT_OBSERVED },
    { id: 'snapshot', label: 'SNAPSHOT', detail: 'UNAVAILABLE', coverage: NO_SIGNAL },
  ];
}
function summary<T extends string>(states: readonly T[], vocabulary: readonly T[]): string {
  return vocabulary.map(state => ({ state, n: states.filter(item => item === state).length }))
    .filter(item => item.n > 0).map(item => `${item.n} ${item.state.toUpperCase()}`).join(' · ');
}

/** Derived projection readings never become observed GitHub fractions or scan targets. */
function lensRows(lens: SceneLensProjection): CoverageRow[] {
  const { status, ageDays } = lens.freshness;
  return [{ id: 'lens', label: 'DEVELOPER LENS · SYNTHETIC',
    detail: `${status === 'fresh' ? '' : 'LAST '}DERIVED COVERAGE ${lens.coverage.scorePercent}% · ${ageDays} DAYS · ${status.toUpperCase()}`,
    coverage: NOT_OBSERVED, projection: 'summary' },
  ...lens.coverage.warnings.map(warning => ({ id: `lens-warning-${warning.code}`, label: 'DEVELOPER LENS WARNING',
    // The engine revalidates this against the schema's closed code/text literals, not a mutable export.
    detail: warning.displayText, coverage: NOT_OBSERVED, projection: 'warning' as const }))];
}
function buildCoverage(snapshot: PortfolioSnapshot, lens?: SceneInputs['lens']): CoverageModel | SceneUnavailable {
  // The earlier branded common context has no producer score, clock or closed warning records.
  const projection = lens && 'schemaVersion' in lens ? lens : undefined;
  const overall = mode(snapshot.freshness?.mode);
  if (overall === 'unavailable' || !knownSource(snapshot.freshness?.source)) return sceneUnavailable(UNAVAILABLE_REASON +
    (projection ? ' Developer Lens rows withheld with unavailable snapshot.' : ''));
  const rows = unavailableRows();
  const contributions = snapshot.contributions;
  const contributionMode = overall === 'stale' ? 'stale' : mode(contributions?.freshness?.mode);
  const source = contributions?.freshness?.source;
  const basis = contributions?.breakdownBasis;
  const sourceKnown = source === 'github-profile-html' && basis === 'public-profile-percentages' ||
    (source === 'github-graphql' || source === 'synthetic-demo') && basis === 'exact-counts';
  const window = snapshot.metrics?.window;
  const days = calendarDays(contributions?.days);
  const windowValid = window && count(window.days, 731) && window.days > 0 && count(window.observedDays, window.days) &&
    typeof window.complete === 'boolean' && window.complete === (window.observedDays === window.days) && calendarMatches(window, days);
  const calendarCurrent = current(contributionMode) || contributionMode === 'partial' && windowValid && !window.complete;
  rows[0] = { id: 'calendar', label: source === 'github-profile-html' ? 'PUBLIC PROFILE VIEW' : 'CONTRIBUTION CALENDAR',
    detail: sourceKnown && windowValid && calendarCurrent
      ? `${window.observedDays} OF ${window.days} DAYS OBSERVED` : `${contributionMode.toUpperCase()} · CURRENT WINDOW UNVERIFIED`,
    coverage: sourceKnown && windowValid && calendarCurrent ? fraction(window.observedDays, window.days) : NO_SIGNAL };
  const mix = contributions && [contributions.commits, contributions.issues, contributions.pullRequests, contributions.reviews];
  const mixValid = mix && mix.every(value => basis === 'public-profile-percentages'
    ? typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
    : count(value, Number.MAX_SAFE_INTEGER));
  const mixTotal = mix?.reduce((sum, value) => sum + value, 0);
  // Match the public parser/core rounding tolerance and its explicit zero-activity form.
  const mixConsistent = basis !== 'public-profile-percentages' || mixTotal === 0 && observedZeroActivity(contributions, days) ||
    typeof mixTotal === 'number' && mixTotal >= 99 && mixTotal <= 101;
  if (sourceKnown && current(contributionMode) && mixValid && mixConsistent && (basis === 'exact-counts' || basis === 'public-profile-percentages')) {
    rows[1] = { id: 'mix', label: 'ACTIVITY MIX',
      detail: basis === 'public-profile-percentages' ? 'ANNUAL PERCENTAGES · NOT WINDOW-SCOPED' : 'EXACT COUNTS · WINDOW-SCOPED',
      coverage: { state: 'complete', observed: 4, total: 4 } };
  } else rows[1] = { ...rows[1]!, detail: `${contributionMode.toUpperCase()} · ACTIVITY MIX UNVERIFIED` };

  const board = snapshot.projects;
  const boardMode = overall === 'stale' ? 'stale' : mode(board?.freshness?.mode);
  const boardSourceKnown = board?.freshness?.source === 'github-rest' || board?.freshness?.source === 'synthetic-demo';
  if (board === null || Array.isArray(board?.projects) && board.projects.length === 0) {
    rows[2] = { id: 'ci', label: 'CI', detail: 'NOT CONFIGURED', coverage: NOT_OBSERVED };
    rows[3] = { id: 'releases', label: 'RELEASES', detail: 'NOT REQUESTED', coverage: NOT_OBSERVED };
  } else if (boardSourceKnown && board && uniqueProjects(board.projects) &&
    (current(boardMode) || boardMode === 'partial')) {
    const ci = board.projects.map(project => {
      const state = project?.ci?.state;
      return CI_STATES.includes(state) ? state : 'unavailable';
    });
    const releases = board.projects.map((project: ProjectSnapshot) => {
      if (project?.releaseState === 'none' && project.release === null) return 'none';
      if (project?.releaseState === 'published' && publishedRelease(project.release)) return 'published';
      return 'unavailable';
    });
    rows[2] = { id: 'ci', label: 'CI', detail: summary(ci, CI_STATES),
      coverage: fraction(ci.filter(state => state === 'passing' || state === 'failing' || state === 'pending').length, ci.length) };
    rows[3] = { id: 'releases', label: 'RELEASES', detail: summary(releases, RELEASE_STATES),
      coverage: fraction(releases.filter(state => state !== 'unavailable').length, releases.length) };
  } else {
    rows[2] = { ...rows[2]!, detail: `${boardMode.toUpperCase()} · CURRENT CI UNVERIFIED` };
    rows[3] = { ...rows[3]!, detail: `${boardMode.toUpperCase()} · CURRENT RELEASES UNVERIFIED` };
  }
  rows[6] = { id: 'snapshot', label: 'SNAPSHOT', detail: overall.toUpperCase(), coverage: NOT_OBSERVED };
  const synthetic = [snapshot.freshness, contributions?.freshness, board?.freshness]
    .some(value => value?.mode === 'demo' || value?.source === 'synthetic-demo');
  if (projection) rows.push(...lensRows(projection));
  return { rows, synthetic };
}
function accessibility(model: CoverageModel): { title: string; description: string } {
  const readings = model.rows.map(row => `${row.label}: ${row.detail}${'observed' in row.coverage ? `; ${row.coverage.observed}/${row.coverage.total} observed` : ''}.`).join(' ');
  return { title: 'Evidence coverage', description: `${model.synthetic ? 'Synthetic preview. ' : ''}${readings} Bar length records coverage, not performance: observed calendar days, four supplied activity-mix fields, or current project observations. Neutral ink marks unobserved or stale sources. Row order follows calendar, mix, CI, releases and collection scope. Dashed tracks mark partial or not-observed coverage. The scan is decorative, illuminates only observed rows, and carries no reading.` +
    (model.rows.some(row => row.projection) ? ' Lens coverage is derived from the configured synthetic C0 projection, not GitHub observation counts or a productivity score. Stale and expired scores are historical. Warning text comes from the closed producer registry.' : '') };
}
function text(x: number, y: number, content: string, ink: string, size: number, advance?: number): string {
  const bounded = advance === undefined ? '' : ` textLength="${advance}" lengthAdjust="spacingAndGlyphs"`;
  return `<text x="${x}" y="${y}" fill="${ink}" font-family="${MONO}" font-size="${size}"${bounded}>${escapeXml(content)}</text>`;
}
function lines(value: string, width: number, advance = 12): string[] {
  const maximum = Math.floor(width / advance), result: string[] = [];
  let line = '';
  // A count stays with its word, and a separator with what it ends: never `1` alone at the end of a line.
  for (const word of value.split(/(?<!\d) (?!·)/u)) {
    if (line && line.length + word.length + 1 > maximum) { result.push(line); line = ''; }
    line += `${line ? ' ' : ''}${word}`;
  }
  if (line) result.push(line);
  return result;
}
function renderRows(model: CoverageModel, context: RenderContext, a: { title: string; description: string }, unavailable = false): string {
  const theme = themes[context.theme], width = context.layout === 'compact' ? 480 : 720;
  const barWidth = width - 48;
  let y = 126;
  const hasLens = model.rows.some(row => row.projection);
  const placed = model.rows.map(row => {
    const detail = lines(row.detail, width - 48, (row.projection ? 11 : 12) * 0.62);
    // A stamp or badge has a border of its own, and the NO SIGNAL stamp is tilted: keep both off the line above.
    const drop = 'observed' in row.coverage ? 0 : 6;
    const barY = 34 + drop + (detail.length - 1) * 14;
    const result = { row, detail, barY, y };
    // Keep existing fonts/bars. Only configured Lens plates use the otherwise empty row padding.
    y += row.projection === 'warning' ? detail.length * 13 + 2 : row.projection === 'summary'
      ? 44 + (detail.length - 1) * 13 : barY + (hasLens ? 38 : 50 - drop);
    return result;
  });
  const height = y + 42;
  const applications: MotionApplication[] = !unavailable && context.motion === 'ambient' ? placed
    .filter(({ row }) => 'observed' in row.coverage)
    .map(({ row }) => ({ primitive: 'scan', target: `scan-${row.id}`, decorative: true, loopGroup: 'coverage-scan', params: { x: barWidth - 4, y: 0, steps: 48 } })) : [];
  const motion = compileSceneMotion(context, applications, { target: context.motionTarget ?? 'github-readme' });
  let output = `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(a.title)}" viewBox="0 0 ${width} ${height}"><title>${escapeXml(a.title)}</title><desc>${escapeXml(a.description)}</desc>${motion.style}`;
  output += frame(context, { title: unavailable ? 'Evidence unavailable' : 'Evidence coverage', ref: 'SCOPE / 07', family: 'instrument', width, height });
  const staleSnapshot = model.rows.some(row => row.id === 'snapshot' && row.detail === 'STALE');
  const header = unavailable ? 'UNAVAILABLE' : staleSnapshot ? 'STALE SNAPSHOT' : model.synthetic ? 'SYNTHETIC PREVIEW' : 'PUBLIC SNAPSHOT';
  output += badge(context, { label: header, x: 24, y: 84 });
  // OBSERVED is the evidence rung. It is omitted when the plate is unavailable or no row has a count.
  if (!unavailable && placed.some(({ row }) => 'observed' in row.coverage)) {
    output += evidenceLabel(context, 'observed', { x: width - 160, y: 84 });
  }
  for (const { row, detail, barY, y: top } of placed) {
    const known = 'observed' in row.coverage, ink = known ? theme.text : theme.muted;
    output += `<g id="${sceneElementId(context, `row-${row.id}`)}" transform="translate(24 ${top})"><title>${escapeXml(`${row.label}: ${row.detail}`)}</title>`;
    if (row.projection) {
      if (row.projection === 'summary') output += text(0, 14, row.label, theme.muted, 13);
      detail.forEach((line, i) => {
        const baseline = (row.projection === 'warning' ? 11 : 30) + 13 * i;
        output += text(0, baseline, line, theme.muted, 11, Number((line.length * 11 * 0.62).toFixed(3)));
      });
      output += '</g>';
      continue;
    }
    output += text(0, 14, row.label, ink, 13);
    detail.forEach((line, i) => { output += text(0, 30 + 14 * i, line, ink, 12); });
    output += row.id === 'snapshot'
      ? badge(context, { label: row.detail, y: barY })
      : coverageBar(context, row.coverage, { width: barWidth, y: barY });
    if (known && !unavailable) {
      const name = `scan-${row.id}`, binding = motion.bindings.find(item => item.target === name);
      output += `<g id="${sceneElementId(context, name)}" class="${sceneClassName(context, name)}" aria-hidden="true"><path d="M2 ${barY + 30}V${barY + 38}" fill="none" stroke="${theme.chrome}" stroke-width="2"/>${binding?.children ?? ''}</g>`;
    }
    output += '</g>';
  }
  output += text(24, height - 24, 'Coverage of this source, not all work.', theme.muted, 11);
  output += text(24, height - 8, 'Unavailable is not zero. Scope is not performance.', theme.muted, 10);
  return `${output}</svg>`;
}

/** Reads only source metadata, coverage counts, CI states and release states; never fetches data. */
export const evidenceCoverageScene: SceneDefinition<CoverageModel> = {
  id: 'evidence-coverage', family: 'instrument', budget: 'instrument',
  supportedPacks: ['survey'], supportedMotion: ['none', 'subtle', 'ambient'],
  buildModel: ({ snapshot, lens }) => buildCoverage(snapshot, lens),
  accessibility,
  render: (model, context) => renderRows(model, context, accessibility(model)),
  renderUnavailable: (_state, context, a) => renderRows({ synthetic: false, rows: unavailableRows() }, context, a, true),
};
