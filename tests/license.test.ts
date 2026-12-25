import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import PaperSetsPlugin from '../src/main';
import { verifyLicense } from '../src/license';
import type { LicenseRequest } from '../src/license';
import { changedSince, moveSets, readSettings, rememberSet } from '../src/settings';
import { SAMPLE_NOTE } from '../src/sample';
import { network, TFile } from './obsidian-stub';

const answer = (status: number, body: unknown) => async () => ({ status, text: typeof body === 'string' ? body : JSON.stringify(body) });
const bought = (purchase: Record<string, unknown> = {}) => ({ success: true, uses: 0, purchase: { refunded: false, chargebacked: false, disputed: false, dispute_won: false, ...purchase } });

test('sends one correct request', async () => {
	const sent: LicenseRequest[] = [];
	const result = await verifyLicense(' AB&C-1 ', async (r) => {
		sent.push(r);
		return { status: 200, text: JSON.stringify(bought()) };
	});
	assert.equal(result.unlocked, true);
	assert.equal(sent.length, 1);
	assert.equal(sent[0]?.url, 'https://api.gumroad.com/v2/licenses/verify');
	assert.equal(sent[0]?.method, 'POST');
	const body = new URLSearchParams(sent[0]?.body);
	assert.equal(body.get('license_key'), 'AB&C-1');
	assert.equal(body.get('increment_uses_count'), 'false');
	assert.ok(body.get('product_id'));
	assert.deepEqual([...body.keys()], ['product_id', 'license_key', 'increment_uses_count']);
});

test('clear messages, and nothing unlocks by mistake', async () => {
	const cases: [Parameters<typeof verifyLicense>[1], RegExp][] = [
		[answer(404, { success: false, message: 'That license does not exist for the provided product.' }), /not found/],
		[answer(200, bought({ refunded: true })), /refunded/],
		[answer(200, bought({ chargebacked: true })), /disputed/],
		[answer(200, bought({ disputed: true })), /disputed/],
		[answer(200, { success: 'true' }), /not found/],
		[answer(200, { success: true }), /clear answer/],
		[answer(200, 'null'), /clear answer/],
		[answer(200, '<html>'), /clear answer/],
		[answer(500, bought()), /clear answer/],
		[answer(429, { success: false }), /clear answer/],
		[async () => Promise.reject(new Error('offline')), /No connection/],
	];
	for (const [send, message] of cases) {
		const r = await verifyLicense('key', send);
		assert.equal(r.unlocked, false);
		assert.match(r.message, message);
	}
	assert.equal((await verifyLicense('key', answer(200, bought({ disputed: true, dispute_won: true })))).unlocked, true);
	let called = false;
	const empty = await verifyLicense('  ', async () => {
		called = true;
		return { status: 200, text: '' };
	});
	assert.equal(called, false);
	assert.match(empty.message, /Paste/);
});

function plugin(files: string[] = []) {
	const made = new Map<string, string>();
	const opened: string[] = [];
	const app = {
		vault: {
			on: () => ({}),
			getAbstractFileByPath: (p: string) => (files.includes(p) || made.has(p) ? new TFile(p) : null),
			create: async (p: string, text: string) => {
				made.set(p, text);
				return new TFile(p);
			},
		},
		workspace: { getActiveViewOfType: () => null, getActiveFile: () => null, getLeaf: () => ({ openFile: async (f: TFile) => opened.push(f.path) }) },
		fileManager: { getNewFileParent: () => ({ path: '/', isRoot: () => true }) },
	};
	const p = new PaperSetsPlugin(app as never, { id: 'paper-sets' } as never);
	return { p: p as PaperSetsPlugin & { commands: { id: string; name: string; callback?: () => Promise<void>; checkCallback?: (c: boolean) => boolean }[]; data: unknown }, made, opened };
}

test('plugin: commands, sample note, unlock saves and works offline later', async () => {
	const { p, made, opened } = plugin(['Sample test.md']);
	await p.onload();
	assert.deepEqual(p.commands.map((c) => c.id), ['export-test', 'create-sample']);
	assert.ok(p.commands.every((c) => !c.id.includes('paper-sets') && !c.name.includes('Paper Sets')));
	assert.equal(p.commands[0]?.checkCallback?.(true), false);
	await p.commands[1]?.callback?.();
	assert.deepEqual([...made], [['Sample test 2.md', SAMPLE_NOTE]]);
	assert.deepEqual(opened, ['Sample test 2.md']);
	assert.equal(network.calls.length, 0);

	assert.match((await p.unlock('KEY')).message, /No connection/);
	assert.equal(p.settings.unlocked, false);
	network.reply = () => ({ status: 200, text: JSON.stringify(bought()) });
	assert.equal((await p.unlock(' KEY ')).unlocked, true);
	assert.equal(network.calls.length, 2);

	const later = plugin().p;
	later.data = p.data;
	await later.onload();
	assert.equal(later.settings.unlocked, true);
	assert.equal(later.settings.licenseKey, 'KEY');
	assert.equal(network.calls.length, 2);
});

test('output folder', async () => {
	const { p } = plugin();
	await p.onload();
	assert.equal(p.outputFolder(new TFile('a.md') as never), '');
	assert.equal(p.outputFolder(new TFile('x/y/a.md') as never), 'x/y');
	p.settings.folder = '/Papers//2026/';
	assert.equal(p.outputFolder(new TFile('x/a.md') as never), 'Papers/2026');
});

test('settings survive damaged data, and sets follow renamed notes', () => {
	for (const bad of [null, 5, 'x', [], { sets: 3, unlocked: 'yes', paperSize: 1 }, { sets: { a: [null, { code: 1 }] } }]) {
		const s = readSettings(bad);
		assert.equal(s.unlocked, false);
		assert.equal(s.paperSize, 'a4');
	}
	const s = readSettings(null);
	const set = (code: string, test: string) => ({ code, test, made: '2026-12-25T00:00:00Z', count: 2 });
	rememberSet(s, 'f/a.md', set('A', '1'));
	rememberSet(s, 'f/a.md', set('B', '1'));
	rememberSet(s, 'f/a.md', set('A', '1'));
	assert.deepEqual(s.sets['f/a.md']?.map((x) => x.code), ['A', 'B']);
	assert.equal(moveSets(s, 'f', 'g'), true);
	assert.equal(moveSets(s, 'nope', 'g'), false);
	const list = s.sets['g/a.md'] ?? [];
	assert.equal(changedSince(list, 'A', '1'), null);
	assert.equal(changedSince(list, 'A', '2')?.code, 'A');
	assert.equal(changedSince(list, 'NEW', '2'), null);
	assert.equal(readSettings(JSON.parse(JSON.stringify(s))).sets['g/a.md']?.length, 2);
});
