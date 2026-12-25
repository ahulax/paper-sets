import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parseInline, plainText } from '../src/core/inline';
import { errorsOf, questionsOf } from '../src/core/parse';
import { SAMPLE_NOTE } from '../src/sample';
import { good, parse } from './helpers';

const errors = (source: string) => errorsOf(parse(source)).map((p) => p.line + ': ' + p.message);
const one = (source: string) => {
	const q = questionsOf(good(source))[0];
	assert.ok(q);
	return q;
};
const plain = (text: string) => plainText(parseInline(text, 1));

test('the sample note has no problems and every kind of question', () => {
	const t = good(SAMPLE_NOTE);
	assert.deepEqual(t.problems, []);
	assert.equal(t.sections.length, 3);
	assert.deepEqual(
		questionsOf(t).map((q) => q.kind),
		['choice', 'choice', 'choice', 'truefalse', 'truefalse', 'short', 'short'],
	);
	assert.equal(t.total, 15);
	assert.equal(questionsOf(t)[5]?.pinned, true);
});

test('both ways to write options', () => {
	const a = one('1. Q (2 points)\n- [ ] x\n- [x] y\n');
	const b = one('1. Q (2 points)\nA) x\nB) y\nAnswer: B\n');
	const c = one('1. Q (2 points)\n   a. x\n   b. y\n   **Answer:** (b)\n');
	const d = one('1. Q (2 points)\n- [ ] A) x\n- [ ] B) y\nAnswer: y\n');
	for (const q of [a, b, c, d]) {
		assert.equal(q.kind, 'choice');
		assert.deepEqual(
			q.options.map((o) => [plainText(o.inlines), o.correct]),
			[
				['x', false],
				['y', true],
			],
		);
	}
});

test('points: end, start, half points, marks, settings', () => {
	assert.equal(one('1. Q (2.5 points)\nAnswer: a').points, 2.5);
	assert.equal(one('1. (3 marks) Q\nAnswer: a').points, 3);
	assert.equal(one('1. Q **(1 pt)**\nAnswer: a').points, 1);
	const q = one('1. Q (4 points, pinned, keep options)\n- [x] a\n- [ ] b');
	assert.ok(q.pinned && q.keepOptions && q.points === 4);
	assert.equal(q.stem[0]?.kind === 'para' && plainText(q.stem[0].inlines), 'Q');
	assert.equal(parse('1. Q\nAnswer: a').problems[0]?.message.includes('1 point'), true);
	assert.equal(one('1. Use brackets (for example three points)\nAnswer: a').points, 1);
});

test('malformed notes name the line and never crash', () => {
	const cases: [string, number, RegExp][] = [
		['', 1, /No questions/],
		['just text', 1, /No questions/],
		['1. Q (2 points)\n- [ ] a\n- [ ] b', 1, /no right option/],
		['x\n\n1. Q (2 points)\n- [x] a', 3, /only one option/],
		['1. Q (2 points)\nA) a\nB) b\nAnswer: D', 4, /not there/],
		['1. Q (2 points)\nA) a\nB) b\nD) d\nAnswer: A', 4, /Expected option C/],
		['1. Q (2 points)\nA) a\nB) b', 1, /no Answer line/],
		['1. Q (2 points)\n- [x] a\n- [ ] b\nAnswer: B', 4, /does not match/],
		['1. Q (2 points)\n- [/] a\n- [x] b', 2, /\[\/\]/],
		['1. Q (2 points)\n- [x] a\n- [ ]\n- [ ] c', 3, /empty option/],
		['1. Q (2 points)\n- [x] a\n- [ ] a', 3, /same option twice/],
		['1. Q (two points)\nAnswer: a', 1, /Cannot read/],
		['1. Q (-2 points)\nAnswer: a', 1, /Cannot read/],
		['1. Q (1,5 points)\nAnswer: a', 1, /Cannot read/],
		['1. Q (1 point)\nmore (2 points)\nAnswer: a', 2, /points twice/],
		['1. (2 points)\nAnswer: a', 1, /no text/],
		['1.\nAnswer: a', 1, /no text/],
		['1. Q (1 point)\nAnswer: a\nAnswer: b', 3, /already has an answer/],
		['1. Q (1 point)\nLines: many\nAnswer: a', 2, /whole number/],
		['1. Q (1 point)\nLines: 4000\nAnswer: a', 2, /whole number/],
		['- [x] a\n\n1. Q (1 point)\nAnswer: a', 1, /no question above/],
		['Answer: a\n\n1. Q (1 point)\nAnswer: a', 1, /no question above/],
		['1. Q (1 point)\nAnswer: B\nA) x\nB) y', 2, /after the Answer line/],
		['1. Q (1 point)\nAnswer: a\n- [x] y', 3, /after the Answer line/],
		['1. Q (1 point)\n- [x] a\n- [ ] b\n\nLook at the map.', 5, /after the options/],
		['1.Q (1 point)\n\n2. Q (1 point)\nAnswer: a', 1, /space after/],
		['1. Q (1 point)\nAnswer: a\n\n%% hidden\n2. Q', 4, /never closed/],
		['1. Q (1 point)\n~~~\ncode\n2. Q', 2, /never closed/],
		['1. Q ![](https://example.com/a.png) (1 point)\nAnswer: a', 1, /from the web/],
		['1. Q ![[Other note]] (1 point)\nAnswer: a', 1, /Only pictures/],
		['1. Q (1 point)\nAnswer: a\n\n2. Q (1 point)\nAnswer: b\n\n1. Z (1 point)', 7, /goes back/],
		['1. Q (1 point)\n- [x] a ✓\n- [ ] b', 2, /show students/],
		['1. Q (1 point)\n' + 'abcdefghi'.split('').map((c) => '- [ ] ' + c).join('\n') + '\nAnswer: A', 1, /The most is 8/],
	];
	for (const [source, line, message] of cases) {
		const found = errorsOf(parse(source));
		assert.ok(
			found.some((p) => p.line === line && message.test(p.message)),
			JSON.stringify(source) + ' gave ' + JSON.stringify(found),
		);
	}
});

test('random text never crashes the parser', () => {
	const pieces = ['1. ', '2) ', 'A) ', '- [x] ', '- [ ] ', 'Answer: ', 'Lines: ', '| a | b |', '|--|--|', '%%', '<!--', '-->', '```', '$', '$$', '**', '==', '_', '![[a.png]]', '![](', '[[', ']]', '(2 points)', '(', '\n', '\n', '\n\n', ' ', '\t', '#', '## ', 'ก', 'é', '&', '<', '\\', '---', '> ', 'Page break', '^id', '[^1]'];
	let x = 7;
	for (let i = 0; i < 4000; i++) {
		let s = '';
		for (let k = 0; k < 30; k++) {
			x = (x * 1103515245 + 12345) % 2147483648;
			s += pieces[x % pieces.length];
		}
		for (const p of parse(s).problems) assert.ok(p.line >= 1 && p.line <= s.split('\n').length + 1);
	}
});

test('very long lines and many marks are read quickly', () => {
	const start = Date.now();
	parse('1. ' + '*a _b '.repeat(3000) + '(2 points)\nAnswer: x');
	parse('1. ' + '$'.repeat(3000) + '\nAnswer: ' + '['.repeat(3000));
	assert.ok(Date.now() - start < 5000, 'took ' + (Date.now() - start) + ' ms');
});

test('numbered answers without spaces in front stay out of the paper', () => {
	const t = good('5. Name three gases. (3 points)\nAnswer:\n1. Oxygen\n2. Nitrogen\n3. Argon\n\n6. Next? (1 point)\nAnswer: yes');
	assert.equal(questionsOf(t).length, 2);
	assert.equal(questionsOf(t)[0]?.answer.length, 1);
	assert.match(t.problems.map((p) => p.message).join(), /part of the answer/);
	const first = good('1. Name two gases. (3 points)\nAnswer:\n1. Oxygen\n2. Nitrogen\n\n2. Next? (1 point)\nAnswer: yes');
	assert.equal(questionsOf(first).length, 2);
	const inline = good('3. Name two gases. (3 points)\nAnswer: any two of\n1. Oxygen\n2. Nitrogen\n\n4. Next? (1 point)\nAnswer: yes');
	assert.equal(questionsOf(inline).length, 2);
	assert.match(errors('1. Q (1 point)\nAnswer: x\n1. Oxygen')[0] ?? '', /^3: Is this a new question/);
});

test('every number written as 1. works, and numbers may start again in a new part', () => {
	assert.equal(questionsOf(good('1. a (1 point)\nAnswer: x\n\n1. b (1 point)\nAnswer: y')).length, 2);
	assert.equal(questionsOf(good('## P\n1. a (1 point)\nAnswer: x\n2. b (1 point)\nAnswer: x\n## R\n1. c (1 point)\nAnswer: y')).length, 3);
});

test('parts for teachers are left out with a warning', () => {
	const t = good('# Solutions\n\n1. a (1 point)\nAnswer: x\n\n## Answer key\n\n1. secret\n\n### More\n2. secret\n\n## Part 2\n\n2. b (1 point)\nAnswer: y');
	assert.equal(questionsOf(t).length, 2);
	assert.ok(!JSON.stringify([t.title, t.intro, t.sections]).includes('secret'));
	assert.equal(plainText(t.title), 'Solutions');
	assert.match(t.problems[0]?.message ?? '', /for teachers/);
});

test('comments, front matter, tags and block ids are not printed', () => {
	const t = good('---\ntitle: x\nhidden: secret\n---\n#exam #secret\nHello <!-- secret -->you\n\n1. Q %%secret%%text (1 point) ^secret\nAnswer: a\n%%\n2. secret\n%%');
	assert.ok(!JSON.stringify([t.title, t.intro, t.sections]).includes('secret'));
	assert.equal(questionsOf(t).length, 1);
	assert.equal(questionsOf(t)[0]?.line, 8);
});

test('a blank called Answer is for students', () => {
	const q = one('1. How long is it? (1 point)\nAnswer: ________ cm\nAnswer: 5');
	assert.match(JSON.stringify(q.stem), /________ cm/);
	assert.match(JSON.stringify(q.answer), /"5"/);
});

test('true and false, with an explanation for the key', () => {
	const q = one('1. Q (1 point)\nAnswer: False. It is a star.');
	assert.equal(q.truth, false);
	assert.match(JSON.stringify(q.note), /It is a star/);
	assert.equal(one('1. Q (1 point)\nAnswer: **T**').truth, true);
	assert.equal(one('1. Q (1 point)\nAnswer: True north').kind, 'short');
});

test('bold or highlighted right options do not show the answer', () => {
	const t = good('1. Q (1 point)\n- [x] **right**\n- [ ] wrong');
	assert.deepEqual(questionsOf(t)[0]?.options[0]?.inlines, [{ kind: 'text', text: 'right' }]);
	assert.match(t.problems[0]?.message ?? '', /show the answer/);
	assert.deepEqual(one('1. Q (1 point)\n- [x] ==right==\n- [ ] wrong').options[0]?.inlines, [{ kind: 'text', text: 'right' }]);
	assert.match(good('1. Q (1 point)\n- [x] *Homo sapiens*\n- [ ] Homo Sapiens').problems[0]?.message ?? '', /Check that/);
});

test('inline text', () => {
	assert.equal(plain('The ____ is __bold__ and 2 * 3 * 4, snake_case_name'), 'The ____ is bold and 2 * 3 * 4, snake_case_name');
	assert.equal(plain('a **b *c* d** e'), 'a b c d e');
	assert.equal(plain('[[Note|shown]] [[Plain]] [text](https://x.y/a_(b)) x[^1]'), 'shown Plain text x');
	assert.equal(plain('\\*not italic\\* H<sub>2</sub>O a<br>b'), '*not italic* H2O a b');
	assert.equal(plain('$5 and $10, $x_1*y*z$'), '$5 and $10, $x_1*y*z$');
	assert.deepEqual(parseInline('![[a b.png|300x200]]', 4), [{ kind: 'image', src: 'a b.png', line: 4, width: 300, height: 200 }]);
	assert.deepEqual(parseInline('![the answer is B](<img/a b.png>)', 4), [{ kind: 'image', src: 'img/a b.png', line: 4 }]);
});

test('math gives one warning with its lines', () => {
	const t = good('1. Solve $x^2=4$ (1 point)\nAnswer: 2\n\n2. It costs $5 or $6 (1 point)\nAnswer: $\\pm 2$');
	const math = t.problems.filter((p) => p.message.startsWith('Math'));
	assert.equal(math.length, 1);
	assert.match(math[0]?.message ?? '', /Lines with math: 1, 5\./);
	assert.equal(math[0]?.level, 'warning');
});

test('tables, code, lists, quotes and page breaks inside a question', () => {
	const q = one('1. Look (1 point)\n\n   | a \\| b | c |\n   |---|:-:|\n   | 1 | 2 |\n\n   - item\n   > quote\n\n   ```js\n   1. not a question\n   ```\n   Page break\n   After\n   Answer: a');
	assert.deepEqual(
		q.stem.map((b) => b.kind),
		['para', 'table', 'para', 'para', 'code', 'pagebreak', 'para'],
	);
	const table = q.stem[1];
	assert.ok(table?.kind === 'table');
	assert.equal(plainText(table.rows[0]?.[0] ?? []), 'a | b');
	assert.deepEqual(table.align, ['left', 'center']);
});

test('page breaks between questions belong to the place, not the question', () => {
	const t = good('1. a (1 point)\nAnswer: x\n\nPage break\n\n2. b (1 point)\nAnswer: x\n\nPage break\n\n## Next\n3. c (1 point)\nAnswer: x');
	assert.deepEqual(t.sections.map((s) => s.breaks), [[1], [0]]);
});
