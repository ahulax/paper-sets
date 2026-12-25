// Bundles the tests with a stand-in for Obsidian and runs them with Node's test runner.
import esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'paper-sets-tests-'));
let status = 1;
try {
	const tests = readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts'));
	await esbuild.build({
		absWorkingDir: root,
		entryPoints: tests.map((f) => 'tests/' + f),
		bundle: true,
		platform: 'node',
		format: 'cjs',
		target: 'node20',
		outdir: out,
		outExtension: { '.js': '.cjs' },
		alias: { obsidian: join(root, 'tests/obsidian-stub.ts') },
		logLevel: 'warning',
	});
	status = spawnSync(process.execPath, ['--test', ...tests.map((f) => join(out, f.replace(/ts$/, 'cjs')))], { stdio: 'inherit' }).status ?? 1;
} finally {
	rmSync(out, { recursive: true, force: true });
}
process.exit(status);
