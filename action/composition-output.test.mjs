import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);

test('the bundled Action writes a composition and reports it with the scenes and stills', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'commitatlas-action-composition-'));
  try {
    await exec('git', ['init', '-q'], { cwd: root, windowsHide: true });
    await writeFile(path.join(root, 'lens.json'), await readFile(new URL('../research-contracts/lens-projection/v1/showcase.fixture.json', import.meta.url)));
    await writeFile(path.join(root, '.commitatlas.json'), JSON.stringify({
      version: 1, user: 'scene-demo', days: 7, theme: 'ember', motion: 'ambient', reducedMotion: true,
      outputDir: 'assets/commitatlas', cards: ['profile'], lens: { path: 'lens.json' },
      projects: [{ repo: 'scene-demo/atlas', label: 'Synthetic Atlas', lifecycle: 'active' }],
      compositions: [{ id: 'profile-hero', layout: 'hero-pair', slots: [{ scene: 'signature' }, { scene: 'narrative' }, { scene: 'quiet-craft' }] }],
    }));
    await exec('git', ['add', '.commitatlas.json', 'lens.json'], { cwd: root, windowsHide: true });
    const output = path.join(root, 'action-output.txt'), summary = path.join(root, 'action-summary.md');
    await writeFile(output, ''); await writeFile(summary, '');
    await exec(process.execPath, ['--import', new URL('./evidence-network.fixture.mjs', import.meta.url).href, fileURLToPath(new URL('./dist/index.js', import.meta.url))], {
      cwd: root, timeout: 20_000, windowsHide: true,
      env: { ...process.env, GITHUB_WORKSPACE: root, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
        GITHUB_TOKEN: '', 'INPUT_GITHUB-TOKEN': '', INPUT_CONFIG: '.commitatlas.json', 'INPUT_DRY-RUN': 'false', 'INPUT_OUTPUT-DIR': '', 'INPUT_AS-OF': '2026-09-01' },
    });
    const outputs = await readFile(output, 'utf8');
    const listed = name => JSON.parse(new RegExp(`(?:^|\\n)${name}<<[^\\r\\n]+\\r?\\n([^\\r\\n]+)`, 'u').exec(outputs)[1]);
    assert.deepEqual(listed('scenes'), ['assets/commitatlas/scene-profile-hero.svg']);
    assert.deepEqual(listed('scene-stills'), ['assets/commitatlas/scene-profile-hero.still.svg']);
    const image = await readFile(path.join(root, listed('scenes')[0]), 'utf8');
    assert.match(image, /Composition: Developer signature · Narrative · Quiet craft/u);
    assert.match(image, /<animate/u);
    assert.doesNotMatch(await readFile(path.join(root, listed('scene-stills')[0]), 'utf8'), /<animate|<style/u);
  } finally { await rm(root, { recursive: true, force: true }); }
});
