import { plainText } from './inline';
import { LETTERS, questionsOf } from './parse';
import type { Block, Option, Question, Section, Test } from './types';

export const VERSION_LETTERS = 'ABCDEF';
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 6;
const ATTEMPTS = 60;

/*
 * Printed papers depend on this file: the same set code must always give the same order.
 * Do not change the random generator, the seed text or the order of the draws.
 * tests/shuffle.test.ts holds a fixed example that fails if they change.
 */

function hashSeed(text: string): [number, number, number, number] {
	let h1 = 1779033703;
	let h2 = 3144134277;
	let h3 = 1013904242;
	let h4 = 2773480762;
	for (let i = 0; i < text.length; i++) {
		const k = text.charCodeAt(i);
		h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
		h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
		h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
		h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
	}
	h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
	h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
	h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
	h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
	return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

/** sfc32, a small seeded random generator. */
export function randomFrom(seed: string): () => number {
	let [a, b, c, d] = hashSeed(seed);
	const next = () => {
		a |= 0;
		b |= 0;
		c |= 0;
		d |= 0;
		const t = (((a + b) | 0) + d) | 0;
		d = (d + 1) | 0;
		a = b ^ (b >>> 9);
		b = (c + (c << 3)) | 0;
		c = (c << 21) | (c >>> 11);
		c = (c + t) | 0;
		return (t >>> 0) / 4294967296;
	};
	for (let i = 0; i < 12; i++) next();
	return next;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		const a = out[i] as T;
		out[i] = out[j] as T;
		out[j] = a;
	}
	return out;
}

export function codeFrom(bytes: Uint8Array): string {
	let code = '';
	for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[(bytes[i] ?? 0) % CODE_ALPHABET.length];
	return code;
}

export function cleanCode(typed: string): string {
	return typed
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, '')
		.slice(0, 12);
}

/** Changes when anything on the papers or in the keys changes. */
export function fingerprint(test: Test): string {
	const data = JSON.stringify([test.title, test.intro, test.sections], (key, value: unknown) => (key === 'line' ? undefined : value));
	return hashSeed(data)
		.map((n) => n.toString(16).padStart(8, '0'))
		.join('');
}

// Options that speak about the other options.

const LAST =
	/^(?:(?:all|none|any|both|neither|either|some|each)\s+(?:of\s+)?(?:the\s+)?(?:above|these|those|them|options?|answers?|choices?)(?:\s+(?:above|listed|given|options?|answers?|choices?))?(?:\s+(?:is|are|apply|applies|correct|right|true|false|wrong|incorrect))*|(?:all|none|both|neither)(?:\s+(?:is|are)\s+(?:correct|right|true|false|wrong|incorrect))?|no\s+correct\s+(?:answer|option)|ถูกทุกข้อ|ผิดทุกข้อ|ไม่มีข้อ(?:ใด)?ถูก(?:ต้อง)?|ไม่มีคำตอบที่ถูก(?:ต้อง)?)[.!]?$/i;
const SPEAKS_OF_OTHERS =
	/\b(?:the\s+above|above\s+(?:options?|answers?|choices?|statements?)|(?:options?|answers?|choices?|statements?)\s+(?:above|below)|(?:first|last|previous|preceding|following|other)\s+(?:one|two|three|four|options?|answers?|choices?)|(?:one|two|three|all|none|both|neither|some)\s+of\s+(?:the\s+(?:above|other)|these|them)|all\s+except)\b/i;
const NAMES_LETTERS = [
	// "A and B", "A, B", "(a) or (c)", "B & D", "A y B"
	/(?:^|[^\p{L}\p{N}])\(?[A-H]\)?\s*(?:,|&|\+|\/|\band\b|\bor\b|\bnor\b|\by\b|\be\b|\bo\b|\bet\b|\bou\b|\bund\b|\boder\b)\s*(?:not\s+|and\s+|or\s+)?\(?[A-H]\)?(?![\p{L}\p{N}])/iu,
	// "Option C", "only A", "both (a)"
	/\b(?:only|both|neither|either|options?|answers?|choices?|letters?|all\s+but|all\s+except|not)\s+(?:\([A-H]\)|[B-H](?![\p{L}\p{N}'’]))/iu,
	/\b(?:[Oo]nly|[Bb]oth|[Nn]either|[Ee]ither|[Oo]ptions?|[Aa]nswers?|[Cc]hoices?|[Ll]etters?|[Bb]ut|[Ee]xcept|[Nn]ot)\s+A(?![\p{L}\p{N}'’])/u,
	// "A only"
	/(?:^|\s)\(?[A-H]\)?\s+(?:only|alone)\b/iu,
	// A single letter, for example a label on a diagram
	/^\(?[A-H]\)?[.]?$/i,
	// "1 and 2", "both 1 and 3"
	/\b(?:both|only|neither|options?)\s+\(?\d\)?\s*(?:,|&|and|or|nor)\s*\(?\d\)?/i,
	// Thai option letters
	/(?:^|\s|ข้อ|ทั้ง)\s*[กขคงจ]\s*(?:และ|หรือ|กับ|,)\s*(?:ข้อ\s*)?[กขคงจ](?=$|[\s.,)])/u,
	/ข้อ\s*[กขคงจ](?=$|[\s.,)])/u,
];

export function namesLetters(text: string): boolean {
	return NAMES_LETTERS.some((r) => r.test(text));
}

export type OptionRule = { rule: 'free'; last: number } | { rule: 'keep'; reason: string };

function blockText(blocks: Block[]): string {
	return blocks
		.map((b) => {
			if (b.kind === 'para') return plainText(b.inlines);
			if (b.kind === 'code') return b.lines.join(' ');
			if (b.kind === 'table') return b.rows.map((r) => r.map(plainText).join(' ')).join(' ');
			return '';
		})
		.join('\n');
}

/** Says which options may move. When in doubt the options stay in the order of the note. */
export function optionRule(q: Question): OptionRule {
	const texts = q.options.map((o) => plainText(o.inlines));
	if (q.keepOptions) return { rule: 'keep', reason: 'marked "keep options"' };
	if (texts.some(namesLetters)) return { rule: 'keep', reason: 'an option names a letter' };
	if (/\b(?:options?|answers?|choices?)\s+(?:\([A-Ha-h]\)|[A-H](?![\p{L}\p{N}'’]))/iu.test(blockText(q.stem).replace(/\banswers?\s+a\b/g, '')))
		return { rule: 'keep', reason: 'the question names an option by letter' };
	if (texts.length === 2 && ['true/false', 'false/true', 'yes/no', 'no/yes'].includes(texts.join('/').toLowerCase()))
		return { rule: 'keep', reason: 'true or false, or yes or no' };
	const last = texts.flatMap((t, i) => (LAST.test(t) ? [i] : []));
	if (!last.every((index, i) => index === texts.length - last.length + i))
		return { rule: 'keep', reason: 'an option such as "All of the above" is not at the end' };
	if (texts.some((t, i) => !last.includes(i) && SPEAKS_OF_OTHERS.test(t))) return { rule: 'keep', reason: 'an option speaks about the other options' };
	return { rule: 'free', last: last.length };
}

// Text that names question numbers.

function numberRanges(text: string): [number, number][] {
	const re = /(?:\bquestions?|\bq\.?|ข้อ)\s*(\d{1,3})(?:\s*(?:to|-|–|—|and|&|or|,|through|ถึง|และ)\s*(\d{1,3}))?/gi;
	return [...text.matchAll(re)].map((m) => [Number(m[1]), Number(m[2] ?? m[1])]);
}

const NEAR_QUESTION =
	/\b(?:previous|preceding|next|earlier)\s+(?:\w+\s+)?questions?\b|\bquestions?\s+(?:above|below|before)\b|ข้อที่แล้ว|ข้อก่อนหน้า/i;

/** Indexes of sections whose questions stay in order because some text names a question by its place. */
export function lockedSections(test: Test): Set<number> {
	const locked = new Set<number>();
	const sectionOf = new Map<number, number>();
	test.sections.forEach((s, i) => s.questions.forEach((q) => sectionOf.set(q.id, i)));

	// "Questions 4 to 6 use the map" locks a section only when it covers a part of it.
	const general = (text: string) => {
		for (const [from, to] of numberRanges(text))
			test.sections.forEach((s, i) => {
				const inside = s.questions.filter((q) => q.id >= from && q.id <= to).length;
				if (inside > 0 && inside < s.questions.length) locked.add(i);
			});
	};
	general(blockText(test.intro));
	test.sections.forEach((s, i) => {
		general((s.title ? plainText(s.title) : '') + '\n' + blockText(s.intro));
		for (const q of s.questions) {
			const text = blockText(q.stem) + '\n' + q.options.map((o) => plainText(o.inlines)).join('\n');
			if (NEAR_QUESTION.test(text)) locked.add(i);
			for (const range of numberRanges(text)) {
				locked.add(i);
				for (const n of range) {
					const other = sectionOf.get(n);
					if (other !== undefined) locked.add(other);
				}
			}
		}
	});
	return locked;
}

// Papers

export interface PaperQuestion {
	number: number;
	question: Question;
	options: Option[];
}

export interface PaperSection {
	section: Section;
	questions: PaperQuestion[];
}

export interface Paper {
	/** Null for the single paper in the order of the note. */
	letter: string | null;
	code: string | null;
	sections: PaperSection[];
}

export function plainPaper(test: Test): Paper {
	return {
		letter: null,
		code: null,
		sections: test.sections.map((section) => ({
			section,
			questions: section.questions.map((question) => ({ number: question.id, question, options: question.options })),
		})),
	};
}

function shuffleOnce(test: Test, letter: string, code: string, attempt: number, locked: Set<number>): Paper {
	const random = randomFrom('paper-sets/1/' + code + '/' + letter + '/' + attempt);
	let number = 0;
	const sections = test.sections.map((section, index) => {
		const order: Question[] = [...section.questions];
		if (!locked.has(index)) {
			const free = section.questions.flatMap((q, i) => (q.pinned ? [] : [i]));
			const mixed = shuffled(free, random);
			free.forEach((slot, i) => {
				order[slot] = section.questions[mixed[i] ?? slot] as Question;
			});
		}
		return {
			section,
			questions: order.map((question) => {
				const rule = optionRule(question);
				let options = question.options;
				if (rule.rule === 'free' && options.length > 0) {
					const movable = options.length - rule.last;
					options = [...shuffled(options.slice(0, movable), random), ...options.slice(movable)];
				}
				return { number: ++number, question, options };
			}),
		};
	});
	return { letter, code, sections };
}

function signature(paper: Paper): string {
	return JSON.stringify(paper.sections.map((s) => s.questions.map((q) => [q.question.id, ...q.options.map((o) => q.question.options.indexOf(o))])));
}

export interface PaperSet {
	papers: Paper[];
	/** False when the test is too small to give this many different papers. */
	allDifferent: boolean;
}

/**
 * Looks for a version with a new question order first. A short test may not have enough orders,
 * and then versions can share one and differ only in their options.
 * Version A never depends on how many versions are made, so a set can grow later.
 */
export function makeSet(test: Test, code: string, count: number): PaperSet {
	const locked = lockedSections(test);
	const seen = new Set<string>();
	const seenOrders = new Set<string>();
	const papers: Paper[] = [];
	let allDifferent = true;
	const orderOf = (paper: Paper) =>
		questionsOn(paper)
			.map((q) => q.question.id)
			.join();
	for (const letter of VERSION_LETTERS.slice(0, count)) {
		const tries = Array.from({ length: ATTEMPTS }, (_, attempt) => shuffleOnce(test, letter, code, attempt, locked));
		const fresh = tries.filter((p) => !seen.has(signature(p)));
		const paper = fresh.find((p) => !seenOrders.has(orderOf(p))) ?? fresh[0] ?? shuffleOnce(test, letter, code, 0, locked);
		if (!fresh.length) allDifferent = false;
		seen.add(signature(paper));
		seenOrders.add(orderOf(paper));
		papers.push(paper);
	}
	return { papers, allDifferent };
}

export function questionsOn(paper: Paper): PaperQuestion[] {
	return paper.sections.flatMap((s) => s.questions);
}

/** Letters of the right options on this paper, "True", "False", or null for written answers. */
export function rightAnswer(q: PaperQuestion): string | null {
	if (q.question.kind === 'choice') return q.options.flatMap((o, i) => (o.correct ? [LETTERS[i] ?? '?'] : [])).join(', ');
	if (q.question.kind === 'truefalse') return q.question.truth ? 'True' : 'False';
	return null;
}

/** Plain sentences about everything that will not be shuffled. */
export function keptInPlace(test: Test): string[] {
	const out: string[] = [];
	const locked = lockedSections(test);
	test.sections.forEach((s, i) => {
		if (locked.has(i) && s.questions.length > 1)
			out.push((s.title ? '"' + plainText(s.title) + '"' : 'The first part') + ': questions keep their order, because some text names a question by number or place.');
	});
	const pinned = questionsOf(test).filter((q) => q.pinned);
	if (pinned.length) out.push('Pinned: question ' + pinned.map((q) => q.id).join(', ') + '.');
	for (const q of questionsOf(test)) {
		if (q.kind !== 'choice') continue;
		const rule = optionRule(q);
		if (rule.rule === 'keep') out.push('Question ' + q.id + ': options keep their order (' + rule.reason + ').');
	}
	return out;
}
