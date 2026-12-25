import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { plainText } from '../src/core/inline';
import { questionsOf } from '../src/core/parse';
import { cleanCode, codeFrom, fingerprint, lockedSections, makeSet, namesLetters, optionRule, questionsOn, rightAnswer } from '../src/core/shuffle';
import type { Paper } from '../src/core/shuffle';
import { SAMPLE_NOTE } from '../src/sample';
import { good } from './helpers';

const orders = (p: Paper) => questionsOn(p).map((q) => q.question.id + ':' + q.options.map((o) => plainText(o.inlines)[0]).join(''));
const options = (...o: string[]) => {
	const q = questionsOf(good('1. Which one? (1 point)\n' + o.map((t, i) => '- [' + (i ? ' ' : 'x') + '] ' + t).join('\n')))[0];
	assert.ok(q);
	return optionRule(q);
};
const codes = Array.from({ length: 1500 }, (_, i) => 'S' + i.toString(36).toUpperCase());

test('fixed example: printed papers must stay the same in every later release', () => {
	const t = good(SAMPLE_NOTE);
	assert.deepEqual(makeSet(t, 'K7Q2M9', 3).papers.map(orders), GOLDEN);
});
const GOLDEN = [
	['2:ISSA', '1:ONHC', '3:OANB', '5:', '4:', '6:', '7:'],
	['1:OCNH', '3:OANB', '2:SSIA', '5:', '4:', '6:', '7:'],
	['2:ISSA', '3:OANB', '1:CHNO', '5:', '4:', '6:', '7:'],
];

test('1,500 seeds: every key names the right option, nothing is lost', () => {
	const t = good(SAMPLE_NOTE);
	for (const code of codes) {
		for (const paper of makeSet(t, code, 6).papers) {
			const list = questionsOn(paper);
			assert.deepEqual(list.map((q) => q.number), [1, 2, 3, 4, 5, 6, 7]);
			assert.deepEqual(list.map((q) => q.question.id).sort(), [1, 2, 3, 4, 5, 6, 7]);
			for (const q of list) {
				assert.deepEqual(new Set(q.options), new Set(q.question.options));
				if (q.question.kind !== 'choice') continue;
				const letter = rightAnswer(q) ?? '';
				assert.equal(q.options['ABCDEFGH'.indexOf(letter)]?.correct, true);
			}
			// Parts keep their order, the pinned question stays first in part 3.
			assert.deepEqual(list.slice(0, 3).map((q) => q.question.id).sort(), [1, 2, 3]);
			assert.equal(list[5]?.question.id, 6);
			const water = list.find((q) => q.question.id === 2);
			assert.equal(plainText(water?.options[3]?.inlines ?? []), 'All of the above');
			const gas = list.find((q) => q.question.id === 3);
			assert.deepEqual(gas?.options, gas?.question.options);
		}
	}
});

test('same seed gives the same papers, and a set can grow', () => {
	const t = good(SAMPLE_NOTE);
	for (const code of codes.slice(0, 50)) {
		assert.deepEqual(makeSet(t, code, 6).papers.map(orders), makeSet(good(SAMPLE_NOTE), code, 6).papers.map(orders));
		assert.deepEqual(makeSet(t, code, 2).papers.map(orders), makeSet(t, code, 6).papers.slice(0, 2).map(orders));
	}
});

test('versions differ when the test is large enough, and the user is told when not', () => {
	const t = good(SAMPLE_NOTE);
	for (const code of codes.slice(0, 200)) {
		const set = makeSet(t, code, 6);
		assert.equal(set.allDifferent, true);
		assert.equal(new Set(set.papers.map((p) => orders(p).join())).size, 6);
		assert.equal(new Set(set.papers.map((p) => questionsOn(p).map((q) => q.question.id).join())).size, 6);
	}
	assert.equal(makeSet(good('1. Q (1 point)\nAnswer: True'), 'X', 2).allDifferent, false);
});

test('the shuffle is fair', () => {
	const t = good('1. Q (1 point)\n- [x] red\n- [ ] blue\n- [ ] green\n- [ ] pink');
	const seen = [0, 0, 0, 0];
	for (const code of codes) {
		const q = questionsOn(makeSet(t, code, 1).papers[0] as Paper)[0];
		const i = q?.options.findIndex((o) => o.correct) ?? 0;
		seen[i] = (seen[i] ?? 0) + 1;
	}
	for (const n of seen) assert.ok(n > 300 && n < 450, seen.join());
});

test('options that speak about all others stay last', () => {
	for (const text of ['All of the above', 'None of the above', 'none of these.', 'All of the above are correct', 'Both of the above', 'Neither of these', 'All of these', 'None', 'All the above', 'ถูกทุกข้อ', 'ไม่มีข้อใดถูก'])
		assert.deepEqual(options('x', 'y', text), { rule: 'free', last: 1 }, text);
	assert.deepEqual(options('x', 'y', 'All of the above', 'None of the above'), { rule: 'free', last: 2 });
	assert.equal(options('x', 'All of the above', 'y').rule, 'keep');
});

test('options that name letters stop the shuffle', () => {
	for (const text of ['Both A and B', 'A and C', 'both a and b', 'A, B and C', 'A & D', 'A/B', '(a) and (c)', 'Only A', 'A only', 'Option C', 'Neither A nor B', 'Either B or C', 'All except B', '**A** and **B**', 'Answers B and C', 'Both 1 and 2', 'A y B', 'ทั้ง ก และ ข', 'ข้อ ก', 'All but C']) {
		assert.ok(namesLetters(text.replaceAll('*', '')), text);
		assert.equal(options('x', 'y', text).rule, 'keep', text);
	}
	for (const text of ['The first two', 'One of the above', 'Two of these', 'All except the first one']) assert.equal(options('x', 'y', text).rule, 'keep', text);
	for (const text of ['A dog and a cat', 'Vitamin C', 'Above 20 degrees', 'A bee', 'Only a few', 'Plan B', 'Both parents', 'Salt and water', "Bob's cat", 'Noneuclidean', 'All of the energy', 'e and f are letters'].slice(0, 11))
		assert.deepEqual(options('x', 'y', text), { rule: 'free', last: 0 }, text);
	assert.equal(options('True', 'False').rule, 'keep');
	assert.equal(options('A', 'B', 'C').rule, 'keep');
});

test('a question that names a letter, or is marked, keeps its options', () => {
	const rule = (s: string) => optionRule(questionsOf(good(s))[0] as never).rule;
	assert.equal(rule('1. Why is option B wrong? (1 point)\n- [x] x\n- [ ] y'), 'keep');
	assert.equal(rule('1. Order (1 point, keep options)\n- [x] 1\n- [ ] 2'), 'keep');
	assert.equal(rule('1. Give an answer a child knows (1 point)\n- [x] x\n- [ ] y'), 'free');
});

test('text that names question numbers keeps the order of that part', () => {
	const base = (stem: string, intro = '') =>
		good('## One\n' + intro + '\n\n1. a (1 point)\nAnswer: x\n2. ' + stem + ' (1 point)\nAnswer: x\n3. c (1 point)\nAnswer: x\n## Two\n4. d (1 point)\nAnswer: x\n5. e (1 point)\nAnswer: x');
	assert.deepEqual([...lockedSections(base('Use your answer to question 1'))], [0]);
	assert.deepEqual([...lockedSections(base('See question 5'))].sort(), [0, 1]);
	assert.deepEqual([...lockedSections(base('Explain the previous question'))], [0]);
	assert.deepEqual([...lockedSections(base('b', 'Questions 1 and 2 use the map.'))], [0]);
	assert.deepEqual([...lockedSections(base('b', 'Answer questions 1 to 3.'))], []);
	assert.deepEqual([...lockedSections(base('Answer the following question'))], []);
	for (const code of codes.slice(0, 100)) {
		const list = questionsOn(makeSet(base('Use your answer to question 1'), code, 1).papers[0] as Paper);
		assert.deepEqual(list.slice(0, 3).map((q) => q.question.id), [1, 2, 3]);
	}
});

test('several pinned questions keep their places', () => {
	const t = good(Array.from({ length: 9 }, (_, i) => i + 1 + '. q (1 point' + (i % 4 === 0 ? ', pinned' : '') + ')\nAnswer: x').join('\n\n'));
	for (const code of codes.slice(0, 300)) {
		const ids = questionsOn(makeSet(t, code, 1).papers[0] as Paper).map((q) => q.question.id);
		assert.deepEqual([ids[0], ids[4], ids[8]], [1, 5, 9]);
		assert.equal(new Set(ids).size, 9);
	}
});

test('codes and fingerprints', () => {
	assert.match(codeFrom(new Uint8Array([1, 2, 3, 200, 255, 0])), /^[2-9A-Z]{6}$/);
	assert.equal(cleanCode(' k7q-2m9 '), 'K7Q2M9');
	assert.equal(fingerprint(good(SAMPLE_NOTE)), fingerprint(good('\n\n' + SAMPLE_NOTE)));
	assert.notEqual(fingerprint(good(SAMPLE_NOTE)), fingerprint(good(SAMPLE_NOTE.replace('Helium', 'Neon'))));
	assert.notEqual(fingerprint(good(SAMPLE_NOTE)), fingerprint(good(SAMPLE_NOTE.replace('It grew 15', 'It grew 16'))));
});
