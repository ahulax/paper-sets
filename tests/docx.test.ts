import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { questionsOf } from '../src/core/parse';
import { buildKey, buildSet, buildStudentPaper, ExportError, LockedError, paperName, pictureSources, safeName, saveFiles, saveSet } from '../src/exporter';
import type { Files, OutputFile } from '../src/exporter';
import { SAMPLE_NOTE } from '../src/sample';
import { good, NO_PICTURES, open, paragraphs, picture, printedQuestions, tableRows, textOf } from './helpers';

const HARD = [
	'---', 'secret: SECRETfront', '---',
	'# Prüfung: ไทย & <b> "test"',
	'',
	'Lies alles. %%SECRETcomment%%',
	'',
	'## Teil 1 <!-- SECREThtml -->',
	'',
	'1. Capital of Thailand? ภาษาไทย & <tag> é ü ñ (2 points)',
	'   ![SECRETalt](pics/SECRETfile.png)',
	'   - [x] กรุงเทพมหานคร & <Bangkok>',
	'   - [ ] เชียงใหม่',
	'   - [ ] Zürich',
	'   - [ ] None of the above',
	'   Explanation: SECRETexplain ![[SECRETkeypic.png]]',
	'',
	'2. Pick two (4 points)',
	'   - [x] ==right one==',
	'   - [ ] wrong one',
	'   - [x] right two',
	'   - [ ] wrong two',
	'',
	'3. Table (1.5 points)',
	'',
	'   | Name & | <x> |',
	'   |---|--:|',
	'   | ไทย ![[small.png|40]] | 5 |',
	'',
	'   Answer: SECRETshort',
	'   second line SECRETsecond',
	'   Marking note: SECRETnote',
	'',
	'Page break',
	'',
	'4. The Earth is flat. (1 point)',
	'   Answer: False: SECRETwhy',
	'',
	'## Answers',
	'',
	'1. SECRETlist',
].join('\n');
const pictures = new Map(['pics/SECRETfile.png', 'SECRETkeypic.png', 'small.png'].map((k) => [k, picture()]));

function noAnswers(file: OutputFile, words: string[]): void {
	const { parts, names } = open(file.data);
	const raw = Buffer.from(file.data).toString('latin1');
	for (const word of words) {
		for (const [name, xml] of parts) assert.ok(!xml.includes(word), word + ' in ' + name);
		assert.ok(!names.some((n) => n.includes(word)));
		assert.ok(!raw.includes(word), word + ' in the raw file');
		assert.ok(!file.name.includes(word));
	}
	for (const [name, xml] of parts) if (/comment|footnote|endnote|custom/i.test(name)) assert.ok(!/<w:t[ >]/.test(xml) && !/<property /.test(xml), name);
	assert.ok(!/w:highlight|w:vanish|w:del |w:ins /.test(parts.get('word/document.xml') ?? ''));
}

test('student paper: header, questions, no answers anywhere in the file', async () => {
	const file = await buildStudentPaper(good(HARD), 'Prüfung', pictures, 'a4');
	noAnswers(file, ['SECRET']);
	const { body, parts } = open(file.data);
	const text = paragraphs(body).join('\n');
	for (const word of ['Name', 'Date', 'Class', 'Points', '/ 8.5', 'ภาษาไทย & <tag> é ü ñ', '(1.5 points)', 'choose all that are right', 'Circle one:   True   /   False'])
		assert.ok(text.includes(word), word);
	assert.match(parts.get('word/document.xml') ?? '', /w:pageBreakBefore/);
	assert.match(parts.get('word/document.xml') ?? '', /<a:blip /);
	assert.match(parts.get('docProps/core.xml') ?? '', /Pr/);
});

test('right and wrong options look the same in the XML', async () => {
	const { body } = open((await buildStudentPaper(good(HARD), 'x', pictures, 'a4')).data);
	const strip = (xml: string) => xml.replace(/<w:t[ >][\s\S]*?<\/w:t>/g, '').replace(/<w:keepNext[^>]*>/g, '');
	const options = Array.from(body.getElementsByTagName('w:p')).filter((p) => /^[A-D]\.\t(right|wrong)/.test(textOf(p)));
	assert.equal(options.length, 4);
	assert.equal(new Set(options.map((p) => strip(p.toString()))).size, 1);
});

test('the key has every answer and note', async () => {
	const { body } = open((await buildKey(good(HARD), 'x', pictures, 'letter')).data);
	const rows = tableRows(body);
	assert.deepEqual(rows.map((r) => r[0]), ['No.', '1', '2', '3', '4']);
	assert.match(rows[1]?.[1] ?? '', /^A\. กรุงเทพมหานคร & <Bangkok>\nMarking note:\nSECRETexplain/);
	assert.match(rows[2]?.[1] ?? '', /^A\. right one\nC\. right two$/);
	assert.match(rows[3]?.[1] ?? '', /SECRETshort\nsecond line SECRETsecond\nMarking note:\nSECRETnote/);
	assert.match(rows[4]?.[1] ?? '', /^False\nMarking note:\nSECRETwhy/);
});

test('1,100 seeds in real Word files: each printed key matches its printed paper', async () => {
	const t = good(
		'1. Alpha (1 point)\n- [x] right1\n- [ ] w1\n- [ ] w2\n- [ ] w3\n\n2. Beta (2 points)\n- [ ] w4\n- [x] right2\n- [ ] w5\n- [ ] None of the above\n\n3. Gamma (1 point)\n- [ ] w6\n- [ ] w7\n- [x] Both A and B\n\n4. Delta (1 point)\nAnswer: True\n\n5. Epsilon (1 point)\nAnswer: False\n\n6. Zeta (3 points)\n- [x] right3\n- [ ] w8\n- [x] right4\n\n7. Eta (1 point)\nAnswer: seven',
	);
	const rightTexts: Record<string, string[]> = { Alpha: ['right1'], Beta: ['right2'], Gamma: ['Both A and B'], Zeta: ['right3', 'right4'] };
	const truths: Record<string, string> = { Delta: 'True', Epsilon: 'False' };
	for (let seed = 0; seed < 550; seed++) {
		const files = await buildSet(t, 'T', 'R' + seed, 2, NO_PICTURES, 'a4', true);
		const grid = tableRows(open((files[4] as OutputFile).data).body);
		for (const v of [0, 1]) {
			const paper = printedQuestions(open((files[v] as OutputFile).data).body);
			const key = tableRows(open((files[v + 2] as OutputFile).data).body).slice(1);
			assert.equal(paper.length, 7);
			paper.forEach((q, i) => {
				const name = q.text.split(' ')[0] ?? '';
				const answer = key[i]?.[1] ?? '';
				const cell = grid[i + 1]?.[v + 1] ?? '';
				assert.equal(key[i]?.[0], String(q.number));
				assert.match(q.text, new RegExp('\\(' + key[i]?.[2] + ' point'));
				if (rightTexts[name]) {
					const lines = answer.split('\n').map((l) => /^([A-H])\. (.*)$/.exec(l));
					assert.deepEqual(lines.map((l) => q.options.get(l?.[1] ?? '')).sort(), rightTexts[name]);
					assert.equal(cell.replace(/ \(\d\)$/, ''), lines.map((l) => l?.[1]).join(', '));
				} else if (truths[name]) {
					assert.ok(q.trueFalse);
					assert.equal(answer, truths[name]);
					assert.equal(cell, truths[name] + ' (1)');
				} else assert.equal(answer, 'seven');
			});
		}
	}
});

test('versions: no answers in papers, same code gives the same papers', async () => {
	const t = good(HARD);
	const a = await buildSet(t, 'Quiz', 'K7Q2M9', 6, pictures, 'a4', true);
	const b = await buildSet(good(HARD), 'Quiz', 'K7Q2M9', 6, pictures, 'a4', true);
	assert.equal(a.length, 13);
	a.forEach((f, i) => assert.equal(open(f.data).parts.get('word/document.xml'), open((b[i] as OutputFile).data).parts.get('word/document.xml')));
	for (const f of a.slice(0, 6)) {
		noAnswers(f, ['SECRET', 'K7Q2M9']);
		assert.match(f.name, /^Quiz - version [A-F]\.docx$/);
	}
	const grid = tableRows(open((a[12] as OutputFile).data).body);
	assert.deepEqual(grid[0], ['No.', 'A', 'B', 'C', 'D', 'E', 'F']);
	assert.equal(grid.length, 5);
});

test('a locked user gets no files', async () => {
	await assert.rejects(buildSet(good(SAMPLE_NOTE), 'x', 'A', 2, NO_PICTURES, 'a4', false), LockedError);
});

test('a note with problems gives no files', async () => {
	const { parse } = await import('./helpers');
	await assert.rejects(buildStudentPaper(parse('1. Q (1 point)\n- [ ] a\n- [ ] b'), 'x', NO_PICTURES, 'a4'), ExportError);
});

test('a missing picture is an error with its line', async () => {
	await assert.rejects(buildStudentPaper(good('\n1. Q ![[gone.png]] (1 point)\nAnswer: a'), 'x', NO_PICTURES, 'a4'), /Line 2.*gone\.png/);
	assert.deepEqual(pictureSources(good(HARD), false).map((p) => p.src), ['pics/SECRETfile.png', 'small.png']);
	assert.equal(pictureSources(good(HARD), true).length, 3);
});

test('pictures fit the page and keep their shape', async () => {
	const { parts } = open((await buildStudentPaper(good('1. Q ![[big.png]] (1 point)\nAnswer: a'), 'x', new Map([['big.png', picture(4000, 1000)]]), 'a4')).data);
	const m = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(parts.get('word/document.xml') ?? '');
	assert.ok(Number(m?.[1]) / 635 <= 9638);
	assert.ok(Math.abs(Number(m?.[1]) / Number(m?.[2]) - 4) < 0.05);
});

test('pictures in options and indented text stay inside the right margin', async () => {
	const big = new Map([['big.png', picture(4000, 1000)]]);
	const { body } = open((await buildStudentPaper(good('1. Q (1 point)\n   > ![[big.png]]\n- [x] ![[big.png]]\n- [ ] b'), 'x', big, 'a4')).data);
	let seen = 0;
	for (const p of Array.from(body.getElementsByTagName('w:p'))) {
		const extent = p.getElementsByTagName('wp:extent')[0];
		if (!extent) continue;
		seen++;
		const left = Number(p.getElementsByTagName('w:ind')[0]?.getAttribute('w:left') ?? 0);
		assert.ok(left > 0 && left + Number(extent.getAttribute('cx')) / 635 <= 9638);
	}
	assert.equal(seen, 2);
});

test('control characters do not break the file', async () => {
	const file = await buildStudentPaper(good('1. Q' + String.fromCharCode(1, 11, 0xd800) + 'z (1 point)\nAnswer: a'), 'x', NO_PICTURES, 'a4');
	assert.match(paragraphs(open(file.data).body).join(), /Qz/);
});

test('file names work on every system', () => {
	assert.equal(safeName('a/b:c*?"<>|#^[x]'), 'a b c x');
	assert.equal(safeName('...'), 'Test');
	assert.equal(paperName('ข้อสอบ é'), 'ข้อสอบ é - student paper.docx');
});

function memory(existing: string[] = [], hidden: string[] = [], failAt = Infinity): Files & { all: Map<string, number>; made: number } {
	const all = new Map(existing.map((p) => [p, -1]));
	return {
		all,
		made: 0,
		exists: (p) => all.has(p),
		async createFolder(p) {
			if (all.has(p)) throw new Error('Folder already exists.');
			all.set(p, 0);
		},
		async create(p, data) {
			if (all.has(p) || hidden.includes(p)) throw new Error('File already exists.');
			if (this.made >= failAt) throw new Error('Disk is full.');
			this.made++;
			all.set(p, data.byteLength);
		},
	};
}
const outputs = (...names: string[]) => names.map((name) => ({ name, data: new ArrayBuffer(8) }));

test('saving never replaces a file', async () => {
	const fs = memory(['F', 'F/a.docx']);
	assert.deepEqual(await saveFiles(fs, 'F', outputs('a.docx', 'b.docx')), ['F/a 2.docx', 'F/b 2.docx']);
	assert.equal(fs.all.get('F/a.docx'), -1);
	assert.deepEqual(await saveFiles(memory([], ['a.docx']), '', outputs('a.docx')), ['a 2.docx']);
	assert.deepEqual(await saveFiles(memory(), 'x/y', outputs('a.docx')), ['x/y/a.docx']);
	const set = await saveSet(memory(['F', 'F/S']), 'F', 'S', outputs('a.docx'));
	assert.deepEqual(set, { folder: 'F/S 2', paths: ['F/S 2/a.docx'] });
});

test('a failed save says which files were saved', async () => {
	await assert.rejects(saveFiles(memory([], [], 1), '', outputs('a.docx', 'b.docx')), /Disk is full.*These files were saved: a\.docx/);
	await assert.rejects(saveFiles(memory([], [], 0), '', outputs('a.docx')), /No file was saved/);
});

const soffice = '/Applications/LibreOffice.app/Contents/MacOS/soffice';

test('textutil reads the files', { skip: !existsSync('/usr/bin/textutil') }, async () => {
	const dir = mkdtempSync(join(tmpdir(), 'paper-sets-'));
	try {
		const file = join(dir, 'p.docx');
		writeFileSync(file, Buffer.from((await buildStudentPaper(good(HARD), 'x', pictures, 'a4')).data));
		const text = execFileSync('/usr/bin/textutil', ['-convert', 'txt', '-stdout', file], { encoding: 'utf8' });
		assert.match(text, /ภาษาไทย & <tag> é ü ñ/);
		assert.ok(!text.includes('SECRET'));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function pdfPages(dir: string, names: string[]): number[] {
	execFileSync(soffice, ['-env:UserInstallation=file://' + join(dir, 'profile'), '--headless', '--convert-to', 'pdf', '--outdir', dir, ...names.map((n) => join(dir, n))], { stdio: 'ignore', timeout: 180000 });
	return names.map((n) => (readFileSync(join(dir, n.replace(/docx$/, 'pdf')), 'latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length);
}

test('LibreOffice: the marking grid is one page up to 150 questions, page breaks work', { skip: !existsSync(soffice) }, async () => {
	const dir = mkdtempSync(join(tmpdir(), 'paper-sets-'));
	try {
		const names: string[] = [];
		const add = (name: string, file: OutputFile) => {
			writeFileSync(join(dir, name), Buffer.from(file.data));
			names.push(name);
		};
		for (const size of ['a4', 'letter'] as const)
			for (const n of [7, 45, 46, 90, 91, 150]) {
				const t = good(Array.from({ length: n }, (_, i) => i + 1 + '. q (' + (1 + (i % 12)) + ' points)\n- [x] a\n- [ ] b\n- [ ] c').join('\n\n'));
				add('grid-' + size + '-' + n + '.docx', (await buildSet(t, 'x', 'AB', 6, NO_PICTURES, size, true)).at(-1) as OutputFile);
			}
		const grids = names.length;
		add('breaks.docx', await buildStudentPaper(good('1. a (1 point)\nLines: 1\nAnswer: x\n\nPage break\n\n2. b (1 point)\nLines: 1\nPage break\n| a | b |\n|---|---|\n| c | d |\nAnswer: x'), 'x', NO_PICTURES, 'a4'));
		add('long.docx', await buildStudentPaper(good('1. ' + 'A long question with many words. '.repeat(300) + '(9 points)\nLines: 40\nAnswer: x\n\n2. ' + 'word '.repeat(900) + '(1 point)\n- [x] a\n- [ ] b'), 'x', NO_PICTURES, 'a4'));
		add('hard.docx', await buildStudentPaper(good(HARD), 'x', pictures, 'a4'));
		const pages = pdfPages(dir, names);
		assert.deepEqual(pages.slice(0, grids), pages.slice(0, grids).map(() => 1), names.map((n, i) => n + ' ' + pages[i]).join(', '));
		assert.equal(pages[grids], 3);
		assert.ok((pages[grids + 1] ?? 0) >= 4 && (pages[grids + 1] ?? 0) <= 7, 'long: ' + pages[grids + 1]);
		assert.equal(pages[grids + 2], 2);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('a large test stays usable', async () => {
	const t = good(Array.from({ length: 200 }, (_, i) => i + 1 + '. q' + i + ' (2 points)\n- [x] a\n- [ ] b\n- [ ] c').join('\n'));
	assert.equal(questionsOf(t).length, 200);
	const start = Date.now();
	await buildSet(t, 'x', 'AB', 6, NO_PICTURES, 'a4', true);
	assert.ok(Date.now() - start < 15000);
});
