import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGallery } from './gallery';
import { landingSnapshot } from './landing';

for (const date of ['2026-09-01T12:00:00Z', '2026-10-26T12:00:00Z', '2026-12-29T12:00:00Z', '2031-01-01T00:00:00Z']) {
  test(`every signature tile at ${date} shows the sample and names its day`, async () => {
    const snapshot = structuredClone(await landingSnapshot());
    snapshot.freshness.generatedAt = date;
    const tiles = buildGallery(snapshot).tiles.filter(item => item.family === 'signature');
    assert.ok(tiles.length >= 4);
    for (const tile of tiles) {
      assert.equal(tile.rung, 'derived', tile.id);
      assert.equal(tile.state, 'ready', tile.id);
      assert.equal(tile.marker, 'SYNTHETIC DEMO', tile.id);
      assert.equal(tile.note, 'Invented sample, shown as of 1 September 2026.', tile.id);
      assert.doesNotMatch(tile.svg, /EXPIRED PROJECTION|STALE PROJECTION|UNAVAILABLE<\/text>/, tile.id);
      assert.equal(tile.studioHref, '/studio', 'static-only scene must not invent a hosted Studio selection');
    }
    assert.ok(tiles.find(item => item.id === 'signature')!.svg.includes('DERIVED SIGNATURE'));
  });
}

test('only a demo snapshot is moved to the sample day', async () => {
  const snapshot = structuredClone(await landingSnapshot());
  Object.assign(snapshot.freshness, { mode: 'live', source: 'github-public', generatedAt: '2026-12-29T12:00:00Z' });
  for (const tile of buildGallery(snapshot).tiles.filter(item => item.family === 'signature')) {
    assert.equal(tile.state, 'unavailable', `${tile.id} must not draw the sample beside live data`);
  }
});

test('the other families stay on the page\'s own day', async () => {
  const snapshot = await landingSnapshot();
  const others = buildGallery(snapshot).tiles.filter(item => item.family !== 'signature');
  assert.ok(others.every(item => !item.note.includes('Invented sample')));
  assert.ok(others.find(item => item.id === 'atlas')!.svg.includes(snapshot.freshness.generatedAt));
});
