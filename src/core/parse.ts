import { hasMath, parseInline, plainText } from './inline';
import type { Align, Block, Inline, Option, Problem, Question, Section, Test } from './types';

export const LETTERS = 'ABCDEFGH';
const MAX_LINES = 40;
const DEFAULT_LINES = 3;
const BYTE_ORDER_MARK = 0xfeff;

interface Line {
	n: number;
	text: string;
	/** Inside a code block, so nothing on this line has a special meaning. */
	verbatim: boolean;
}

interface OptionDraft {
	lines: Line[];
	correct: boolean;
	letter: string | null;
	box: boolean;
}

interface QuestionDraft {
	line: number;
	/** The number typed in the note. */
	label: number;
	stem: Line[];
	options: OptionDraft[];
	answer: Line[] | null;
	note: Line[] | null;
	lines: number | null;
	mode: 'stem' | 'options' | 'answer' | 'note';
	/** Set when a page break was written at the end of the question. */
	breakAfter: boolean;
	/** Last number of a numbered list inside the answer. */
	listNumber: number | null;
}

const QUESTION = /^(\d{1,3})[.)](?:\s+(.*))?$/;
const TIGHT_QUESTION = /^\d{1,3}[.)][^\s\d.)]/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const BOX = /^\s*(?:[-*+]|\d{1,3}[.)])\s+\[(.)\](?:\s+(.*))?$/;
const LETTERED = /^\s*(?:[-*+]\s+)?\(?([A-Ha-h])[.)](?:\s+(.*))?$/;
const ANSWER =
	/^[\s>+-]*([*_=]*)(?:(?:correct|right|model|sample)\s+)?(?:answers?|ans|solution|คำตอบ|เฉลย)(?:\s*\([^)]*\))?([*_=]*)\s*[:：](.*)$/i;
const NOTE =
	/^[\s>+-]*([*_=]*)(?:explanation|marking|marking notes?|mark scheme|rubric|teacher notes?|for teachers?)([*_=]*)\s*[:：](.*)$/i;
const PLAIN_NOTE = /^[\s>+-]*([*_=]*)notes?([*_=]*)\s*[:：](.*)$/i;
const LINES = /^\s*(?:[-*+]\s+)?lines\s*:\s*(.*?)\s*$/i;
const PAGE_BREAK = /^\s*(?:page\s?break|\\pagebreak|\\newpage|<div[^>]*page-break-(?:after|before)[^>]*>\s*(?:<\/div>)?)\s*$/i;
const RULE = /^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/;
const ANSWER_MARK = /(?:✓|✔|✅|☑|\((?:correct|right|answer|right answer|correct answer)\)|<-+|←)\s*$/i;
const TEACHER_HEADING =
	/^(?:the\s+)?(?:(?:correct|model)\s+)?(?:(?:answers?(?:\s+(?:key|sheet))?|solutions?)(?:\s+(?:and|&)\s+.*)?|key|mark(?:ing)?\s+(?:scheme|notes?|guide|key)|rubric|(?:notes?\s+for\s+)?teachers?(?:['’]?s?)?(?:\s+notes?)?|เฉลย|คำตอบ)(?:\s*[:(].*)?$/i;

/** "B", "(b)", "A and C" or "A, C" as a list of letters. */
export function lettersOf(text: string): string[] | null {
	const t = text.trim().replace(/[.]$/, '');
	if (!/^\(?[A-H]\)?(?:\s*(?:,|&|\+|\/|;|\band\b)\s*(?:and\s+)?\(?[A-H]\)?)*$/i.test(t)) return null;
	const found = t
		.replace(/\band\b/gi, ' ')
		.toUpperCase()
		.match(/[A-H]/g);
	return found ? [...new Set(found)].sort() : null;
}

/** The text after "Answer:", without the bold or highlight marks that were around the whole line. */
function labelValue(m: RegExpExecArray): string {
	const mark = m[1] ?? '';
	let value = (m[3] ?? '').trim();
	if (mark && !m[2]) {
		if (value.startsWith(mark)) value = value.slice(mark.length);
		else if (value.endsWith(mark)) value = value.slice(0, -mark.length);
	}
	return value.trim();
}

/** Removes front matter and comments but keeps line numbers. */
function prepare(source: string, problems: Problem[]): Line[] {
	const text0 = source.charCodeAt(0) === BYTE_ORDER_MARK ? source.slice(1) : source;
	const raw = text0.split(/\r\n|\r|\n/);
	const out: Line[] = [];
	let start = 0;
	if (/^---\s*$/.test(raw[0] ?? '')) {
		const end = raw.findIndex((l, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(l));
		if (end > 0) start = end + 1;
	}
	let fence: { mark: string; line: number } | null = null;
	let comment: { close: string; line: number } | null = null;
	for (let i = start; i < raw.length; i++) {
		const n = i + 1;
		let text = raw[i] ?? '';
		if (fence) {
			out.push({ n, text, verbatim: true });
			const closing = /^\s*([`~]{3,})\s*$/.exec(text)?.[1] ?? '';
			if (closing.startsWith(fence.mark)) fence = null;
			continue;
		}
		let kept = '';
		const hadText = text.trim() !== '';
		while (text) {
			if (comment) {
				const end = text.indexOf(comment.close);
				if (end < 0) break;
				text = text.slice(end + comment.close.length);
				comment = null;
				continue;
			}
			const a = text.indexOf('%%');
			const b = text.indexOf('<!--');
			const at = a < 0 ? b : b < 0 ? a : Math.min(a, b);
			if (at < 0) {
				kept += text;
				break;
			}
			kept += text.slice(0, at);
			comment = at === a ? { close: '%%', line: n } : { close: '-->', line: n };
			text = text.slice(at + (at === a ? 2 : 4));
		}
		// A line that held only a comment disappears, so it does not split a paragraph.
		if (hadText && kept.trim() === '') continue;
		const open = /^\s*(?:>\s*)*(`{3,}(?=[^`]*$)|~{3,})/.exec(kept);
		if (open) {
			fence = { mark: open[1] ?? '', line: n };
			out.push({ n, text: kept, verbatim: true });
			continue;
		}
		// Block ids ("^abc123") are for links inside the vault.
		out.push({ n, text: kept.replace(/\s+\^[A-Za-z0-9-]+\s*$/, ''), verbatim: false });
	}
	if (comment)
		problems.push({
			level: 'error',
			line: comment.line,
			message: 'This comment is never closed, so the rest of the note would be lost. Add the closing ' + comment.close + '.',
		});
	if (fence)
		problems.push({
			level: 'error',
			line: fence.line,
			message: 'This code block is never closed, so the rest of the note would be lost. Add the closing ' + fence.mark + '.',
		});
	return out;
}

function splitRow(text: string): string[] {
	const cells: string[] = [];
	let cell = '';
	const t = text.trim().replace(/^\|/, '');
	for (let i = 0; i < t.length; i++) {
		// "![[leaf.png|200]]" is one piece, even when the line in it has no backslash.
		const link = t[i] === '[' ? /^\[\[[^\]]*\]\]/.exec(t.slice(i)) : null;
		if (link) {
			cell += link[0].replace(/\\\|/g, '|');
			i += link[0].length - 1;
		} else if (t[i] === '\\' && t[i + 1] === '|') {
			cell += '|';
			i++;
		} else if (t[i] === '|') {
			cells.push(cell.trim());
			cell = '';
		} else cell += t[i];
	}
	if (cell.trim() !== '') cells.push(cell.trim());
	return cells;
}

const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

function dedent(lines: Line[]): Line[] {
	const widths = lines.filter((l) => l.text.trim()).map((l) => (/^[ \t]*/.exec(l.text)?.[0] ?? '').replace(/\t/g, '    ').length);
	const min = widths.length ? Math.min(...widths) : 0;
	if (min === 0) return lines;
	return lines.map((l) => ({ ...l, text: l.text.replace(/^[ \t]*/, (ws) => ws.replace(/\t/g, '    ').slice(min)) }));
}

/** Turns lines into paragraphs, tables, code blocks and page breaks. */
function parseBlocks(input: Line[], warn: (line: number, message: string) => void): Block[] {
	const blocks: Block[] = [];
	let para: Inline[] | null = null;
	for (let i = 0; i < input.length; i++) {
		const line = input[i];
		if (!line) continue;
		if (line.verbatim) {
			para = null;
			const code: Line[] = [];
			while (input[i + 1]?.verbatim) {
				i++;
				const next = input[i];
				if (!next || /^\s*(?:`{3,}|~{3,})\s*$/.test(next.text)) break;
				code.push(next);
			}
			blocks.push({ kind: 'code', lines: dedent(code).map((l) => l.text.replace(/\t/g, '    ')) });
			continue;
		}
		let text = line.text;
		if (!text.trim() || RULE.test(text)) {
			para = null;
			continue;
		}
		if (PAGE_BREAK.test(text)) {
			para = null;
			blocks.push({ kind: 'pagebreak' });
			continue;
		}
		const nextText = input[i + 1]?.text ?? '';
		if (text.includes('|') && nextText.includes('-') && SEPARATOR.test(nextText) && splitRow(text).length === splitRow(nextText).length) {
			para = null;
			const align = splitRow(nextText).map<Align>((c) => (/^:-*:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left'));
			const rows = [splitRow(text).map((c) => parseInline(c, line.n))];
			i++;
			while (input[i + 1]?.text.includes('|') && !input[i + 1]?.verbatim) {
				i++;
				const row = input[i];
				if (!row) break;
				const cells = splitRow(row.text);
				if (cells.length > align.length) warn(row.n, 'This table row has more cells than the first row. The extra cells are left out.');
				rows.push(align.map((_, c) => parseInline(cells[c] ?? '', row.n)));
			}
			blocks.push({ kind: 'table', align, rows });
			continue;
		}
		let indent = 0;
		const quote = /^\s*((?:>\s?)+)(.*)$/.exec(text);
		if (quote) {
			indent = 1;
			text = (quote[2] ?? '').replace(/^\s*\[![^\]]+\][+-]?\s*/, '');
			if (!text.trim()) {
				para = null;
				continue;
			}
		}
		const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(text);
		if (bullet) {
			para = null;
			const depth = Math.min(4, Math.floor((bullet[1] ?? '').replace(/\t/g, '    ').length / 2));
			blocks.push({
				kind: 'para',
				indent: 1 + depth,
				inlines: [{ kind: 'text', text: '• ' }, ...parseInline(bullet[2] ?? '', line.n)],
			});
			continue;
		}
		const inlines = parseInline(text.trim(), line.n);
		if (para) para.push({ kind: 'break' }, ...inlines);
		else {
			para = inlines;
			blocks.push({ kind: 'para', inlines: para, indent });
		}
	}
	return blocks;
}

interface Marker {
	points?: number;
	pinned?: boolean;
	keepOptions?: boolean;
	bad?: boolean;
}

function readMarker(content: string): Marker | null {
	const parts = content.split(',').map((p) => p.trim().toLowerCase());
	const out: Marker = {};
	let known = 0;
	for (const part of parts) {
		const pts = /^(\d{1,4}(?:\.\d{1,2})?)\s*(?:points?|pts?\.?|marks?|คะแนน)$/.exec(part);
		if (pts) {
			out.points = Number(pts[1]);
			known++;
		} else if (/^pin(?:ned)?$/.test(part)) {
			out.pinned = true;
			known++;
		} else if (/^(?:keep|fixed)\s+(?:the\s+)?(?:options?|order|options?\s+order)$/.test(part)) {
			out.keepOptions = true;
			known++;
		}
	}
	if (known === parts.length) return out;
	const looksLikePoints =
		/^(?:[-+]?\d|half|one|two|three|four|five|six|seven|eight|nine|ten|\?)/.test(parts[0] ?? '') &&
		/(?:points?|pts?\.?|marks?)$/.test(parts.at(-1) ?? '') &&
		content.trim().split(/\s+/).length <= 3;
	return known > 0 || looksLikePoints ? { bad: true } : null;
}

interface Found {
	marker: Marker;
	raw: string;
}

/** Takes "(2 points, pinned)" off the start or the end of a line. */
function takeMarkers(text: string, atStart: boolean): { text: string; found: Found[] } {
	const found: Found[] = [];
	let t = text;
	for (;;) {
		const tail: RegExpExecArray | null = /\s*[*_]*[([]([^()[\]]{1,60})[)\]][*_]*\s*[.:]?\s*$/.exec(t);
		const marker: Marker | null = tail ? readMarker(tail[1] ?? '') : null;
		if (!tail || !marker) break;
		found.push({ marker, raw: (tail[1] ?? '').trim() });
		t = t.slice(0, tail.index);
	}
	if (atStart) {
		const head = /^\s*[*_]*[([]([^()[\]]{1,60})[)\]][*_]*\s*/.exec(t);
		const marker = head ? readMarker(head[1] ?? '') : null;
		if (head && marker) {
			found.push({ marker, raw: (head[1] ?? '').trim() });
			t = t.slice(head[0].length);
		}
	}
	return { text: t, found };
}

export function eachImage(blocks: Block[], visit: (src: string, line: number) => void): void {
	const walk = (inlines: Inline[]) => {
		for (const n of inlines) if (n.kind === 'image') visit(n.src, n.line);
	};
	for (const b of blocks) {
		if (b.kind === 'para') walk(b.inlines);
		else if (b.kind === 'table') for (const row of b.rows) for (const cell of row) walk(cell);
	}
}

const PICTURE = /\.(?:png|jpe?g|gif|bmp|webp|svg|avif)$/i;

function isPicturePath(src: string): boolean {
	return PICTURE.test(src.split(/[#?]/)[0] ?? '');
}

class Parser {
	private readonly problems: Problem[] = [];
	private readonly sections: Section[] = [];
	private section: Section | null = null;
	private sectionIntro: Line[] = [];
	private readonly intro: Line[] = [];
	private title: Inline[] | null = null;
	private draft: QuestionDraft | null = null;
	private pendingBreak = false;
	private count = 0;
	private renumbered = false;

	constructor(
		private readonly source: string,
		private readonly fallbackTitle: string,
	) {}

	private error(line: number, message: string): void {
		this.problems.push({ level: 'error', line, message });
	}

	private warn(line: number, message: string): void {
		this.problems.push({ level: 'warning', line, message });
	}

	private blocks(lines: Line[]): Block[] {
		return parseBlocks(lines, (line, message) => this.warn(line, message));
	}

	parse(): Test {
		const lines = prepare(this.source, this.problems);
		let skipLevel = 0;
		let blankBefore = true;
		for (const line of lines) {
			const heading = line.verbatim ? null : HEADING.exec(line.text);
			if (skipLevel > 0) {
				if (!heading || (heading[1] ?? '').length > skipLevel) continue;
				skipLevel = 0;
			}
			if (heading) {
				const level = (heading[1] ?? '').length;
				const inlines = parseInline(heading[2] ?? '', line.n);
				const text = plainText(inlines);
				const isTitle = level === 1 && !this.title && !this.section && !this.draft && this.count === 0;
				if (isTitle) this.title = inlines;
				else if (TEACHER_HEADING.test(text)) {
					this.closeSection();
					skipLevel = level;
					this.warn(
						line.n,
						'The part "' + text + '" looks like it is for teachers, so it is left out of every file. If students need it, change the heading.',
					);
				} else {
					this.closeSection();
					this.section = { title: inlines, intro: [], questions: [], breaks: [] };
					if (this.pendingBreak) {
						this.section.breaks.push(0);
						this.pendingBreak = false;
					}
				}
				blankBefore = true;
				continue;
			}
			this.readLine(line, blankBefore);
			blankBefore = !line.verbatim && line.text.trim() === '';
		}
		this.closeSection();
		return this.finish(lines);
	}

	/** Decides if a line that starts with a number is a new question. Returns false when it is something else. */
	private startsQuestion(n: number, label: number, blankBefore: boolean): boolean {
		const d = this.draft;
		if (!d) return true;
		if (d.mode === 'answer' || d.mode === 'note') {
			const inList = d.listNumber !== null && label === d.listNumber + 1 && !blankBefore;
			const emptyAnswer = d.mode === 'answer' && d.listNumber === null && !(d.answer ?? []).some((l) => l.text.trim());
			const opensList = label === 1 && (emptyAnswer || (d.label > 1 && !blankBefore));
			if (inList || opensList) {
				d.listNumber = label;
				this.warn(n, 'This numbered line is read as part of the answer to the question above, so students do not see it.');
				return false;
			}
			if (label === 1 && d.label === 1 && !blankBefore) {
				this.error(n, 'Is this a new question or part of the answer above? Put an empty line before a new question. Put spaces before a line that belongs to the answer.');
				return false;
			}
		}
		if (label < d.label) {
			this.error(
				n,
				'The number goes back from ' + d.label + ' to ' + label + '. If this line belongs to the question above, put spaces before it. If it is a new question, give it the next number.',
			);
			return false;
		}
		return true;
	}

	private readLine(line: Line, blankBefore: boolean): void {
		const { text, n } = line;
		const d = this.draft;
		if (line.verbatim) {
			this.addText(line, blankBefore);
			return;
		}
		if (/^\s*\[\^[^\]]+\]:/.test(text)) {
			this.warn(n, 'Footnotes are not supported. This line is left out of every file.');
			return;
		}
		const box = BOX.exec(text);
		const q = box ? null : QUESTION.exec(text);
		if (q) {
			const label = Number(q[1]);
			if (this.startsQuestion(n, label, blankBefore)) {
				this.closeQuestion();
				this.openQuestion(n, label, q[2] ?? '');
			} else if (d?.mode === 'answer') d.answer?.push(line);
			else if (d?.mode === 'note') d.note?.push(line);
			return;
		}
		if (TIGHT_QUESTION.test(text) && !box) {
			this.error(n, 'Put a space after the question number.');
			return;
		}
		if (!text.trim()) {
			this.addText(line, blankBefore);
			return;
		}
		const answer = ANSWER.exec(text);
		if (!d) {
			if (box) this.error(n, 'This option has no question above it. Start the question with a number, like "1. ".');
			else if (answer) this.error(n, 'This answer has no question above it. Start the question with a number, like "1. ".');
			else this.addText(line, blankBefore);
			return;
		}

		const rows = LINES.exec(text);
		if (rows) {
			if (!/^\d+$/.test(rows[1] ?? '') || Number(rows[1]) > MAX_LINES)
				this.error(n, 'Lines must be a whole number from 0 to ' + MAX_LINES + ', like "Lines: 4".');
			else if (d.lines !== null) this.error(n, 'This question already has a Lines row.');
			else d.lines = Number(rows[1]);
			return;
		}

		// "Answer: ______" is a blank for students, not an answer.
		if (answer && !/^[_.…\s-]{3,}/.test((answer[3] ?? '').trim())) {
			if (d.answer) this.error(n, 'This question already has an answer. Keep one Answer line for each question.');
			else {
				const value = labelValue(answer);
				d.answer = value ? [{ ...line, text: value }] : [];
			}
			d.mode = 'answer';
			return;
		}
		const plainNote = PLAIN_NOTE.exec(text);
		const note = NOTE.exec(text) ?? (d.mode === 'stem' ? null : plainNote);
		if (note) {
			d.note ??= [];
			const value = labelValue(note);
			if (value) d.note.push({ ...line, text: value });
			d.mode = 'note';
			return;
		}
		if (plainNote) this.warn(n, 'This note is printed on the paper. Write "Marking note:" if it is only for teachers.');

		if (d.mode === 'stem' || d.mode === 'options') {
			if (box) {
				const mark = box[1] ?? ' ';
				if (mark !== ' ' && mark.toLowerCase() !== 'x')
					this.error(n, 'Use [x] for the right option and [ ] for the others. This line has [' + mark + '].');
				d.options.push({ box: true, correct: mark.toLowerCase() === 'x', letter: null, lines: [{ ...line, text: box[2] ?? '' }] });
				d.mode = 'options';
				return;
			}
			const lettered = LETTERED.exec(text);
			if (lettered && !d.options.some((o) => o.box)) {
				const letter = (lettered[1] ?? '').toUpperCase();
				const expected = LETTERS[d.options.length];
				if (letter === expected) {
					d.options.push({ box: false, correct: false, letter, lines: [{ ...line, text: lettered[2] ?? '' }] });
					d.mode = 'options';
					return;
				}
				if (d.options.length > 0) {
					this.error(n, expected ? 'Expected option ' + expected + ' here, but found ' + letter + '.' : 'A question can have at most ' + LETTERS.length + ' options.');
					return;
				}
			}
		} else if (box) {
			this.error(n, 'This option comes after the Answer line. Put the options first.');
			return;
		}
		if (PAGE_BREAK.test(text) && d.mode !== 'stem') {
			d.breakAfter = true;
			return;
		}
		this.addText(line, blankBefore);
	}

	private addText(line: Line, blankBefore: boolean): void {
		const d = this.draft;
		if (!d) {
			// A line with only tags is for the vault.
			if (!line.verbatim && /^\s*(?:#[^\s#]+\s*)+$/.test(line.text)) return;
			(this.section ? this.sectionIntro : this.intro).push(line);
			return;
		}
		const blank = !line.verbatim && line.text.trim() === '';
		if (d.mode === 'stem') {
			d.stem.push(line);
			return;
		}
		if (!line.verbatim && RULE.test(line.text)) return;
		if (d.mode === 'options') {
			if (blank) return;
			if (!line.verbatim && /^\s/.test(line.text) && !blankBefore) {
				d.options.at(-1)?.lines.push(line);
				return;
			}
			this.error(
				line.n,
				'This text comes after the options. Move it above the options, or start a new section with ## if it is for the next questions.',
			);
			return;
		}
		if (!blank && blankBefore && !/^\s/.test(line.text))
			this.warn(
				line.n,
				'This text comes after an Answer or Note line, so it goes in the answer key and not on the paper. If students need it, start a new section with ## above it.',
			);
		(d.mode === 'answer' ? d.answer : d.note)?.push(line);
	}

	private openQuestion(n: number, label: number, text: string): void {
		this.draft = {
			line: n,
			label,
			stem: [{ n, text, verbatim: false }],
			options: [],
			answer: null,
			note: null,
			lines: null,
			mode: 'stem',
			breakAfter: false,
			listNumber: null,
		};
	}

	private closeSection(): void {
		this.closeQuestion();
		const s = this.section;
		if (s) {
			s.intro = this.blocks(dedent(this.sectionIntro));
			// A break after the last question belongs before the next section.
			const end = s.questions.length;
			if (end > 0 && s.breaks.includes(end)) {
				s.breaks = s.breaks.filter((b) => b !== end);
				this.pendingBreak = true;
			}
			this.sections.push(s);
		}
		this.section = null;
		this.sectionIntro = [];
	}

	private closeQuestion(): void {
		const d = this.draft;
		if (!d) return;
		this.draft = null;
		this.section ??= { title: null, intro: [], questions: [], breaks: [] };
		const section = this.section;
		const id = ++this.count;
		const name = 'Question ' + id;
		if (d.label !== id) this.renumbered = true;

		let points: number | null = null;
		let badPoints = false;
		let pinned = false;
		let keepOptions = false;
		d.stem = d.stem.map((l, i) => {
			if (l.verbatim || l.text.trim().startsWith('|')) return l;
			const { text, found } = takeMarkers(l.text, i === 0);
			for (const { marker, raw } of found) {
				if (marker.bad) {
					badPoints = true;
					this.error(l.n, 'Cannot read "(' + raw + ')". Write points like "(2 points)" or "(2 points, pinned)".');
				}
				if (marker.points !== undefined) {
					if (points !== null) this.error(l.n, name + ' has points twice. Keep one.');
					points = marker.points;
				}
				pinned ||= marker.pinned ?? false;
				keepOptions ||= marker.keepOptions ?? false;
			}
			return { ...l, text };
		});
		if (points === null && !badPoints)
			this.warn(d.line, name + ' has no points, so it counts as 1 point. Add "(2 points)" at the end of the question to change it.');

		const first = d.stem[0];
		const rest = dedent(d.stem.slice(1));
		const stem = this.blocks(first && first.text.trim() ? [first, ...rest] : rest);
		while (stem.at(-1)?.kind === 'pagebreak') {
			stem.pop();
			d.breakAfter = true;
		}
		if (stem.length === 0) this.error(d.line, name + ' has no text.');

		const options = this.readOptions(d, name);
		const answerLines = d.answer ?? [];
		const answerLine = answerLines[0]?.n ?? d.line;
		const answerFirst = (answerLines[0]?.text ?? '').trim();
		let answer = this.blocks(dedent(answerLines));
		let note = this.blocks(dedent(d.note ?? []));
		let kind: Question['kind'] = 'short';
		let truth: boolean | undefined;

		if (options.length > 0) {
			kind = 'choice';
			if (options.length === 1) this.error(d.line, name + ' has only one option. Add at least one more.');
			if (options.length > LETTERS.length) this.error(d.line, name + ' has ' + options.length + ' options. The most is ' + LETTERS.length + '.');
			const picked = this.pickByAnswer(answerFirst, options);
			const marked = options.filter((o) => o.correct);
			if (picked) {
				if (marked.length > 0 && (marked.length !== picked.length || marked.some((o) => !picked.includes(o))))
					this.error(answerLine, 'The Answer line of question ' + id + ' does not match the option marked [x].');
				for (const o of picked) o.correct = true;
				// The rest of the answer is an explanation for the teacher.
				answer = this.blocks(dedent(answerLines.slice(1)));
			} else if (lettersOf(answerFirst)) {
				this.error(answerLine, 'The Answer line of question ' + id + ' names an option that is not there.');
			}
			if (!options.some((o) => o.correct)) {
				this.error(
					d.line,
					d.options.some((o) => o.box)
						? name + ' has no right option. Mark it with [x].'
						: name + ' has options, but no Answer line that names one of them, like "Answer: B". For parts of a question use (i), (ii), (iii).',
				);
			} else if (options.length > 1 && options.every((o) => o.correct)) {
				this.warn(d.line, 'Every option of question ' + id + ' is marked as right.');
			}
			if (d.lines !== null) this.warn(d.line, name + ' has options, so its Lines row is not used.');
			this.checkOptions(options, id);
			note = [...answer, ...note];
			answer = [];
		} else {
			const tf = /^(true|false|t|f)\b\s*(?:[.,;:!–-]+\s*(.*))?$/i.exec(answerFirst.replace(/^[*_=]+|[*_=]+$/g, ''));
			if (tf && !(tf[1]?.length === 1 && tf[2])) {
				kind = 'truefalse';
				truth = /^t/i.test(tf[1] ?? '');
				const more = answerLines.slice(1);
				if (tf[2]) more.unshift({ n: answerLine, text: tf[2], verbatim: false });
				note = [...this.blocks(dedent(more)), ...note];
				answer = [];
				if (d.lines !== null) this.warn(d.line, name + ' is true or false, so its Lines row is not used.');
			} else {
				if (lettersOf(answerFirst) && answerLines.filter((l) => LETTERED.test(l.text)).length >= 2)
					this.error(answerLine, 'The options of question ' + id + ' come after the Answer line. Put the options first.');
				if (answer.length === 0) this.warn(d.line, name + ' has no answer. The answer key will say so. Add an "Answer:" line.');
			}
		}

		section.questions.push({
			id,
			line: d.line,
			kind,
			points: points ?? 1,
			pinned,
			keepOptions,
			stem,
			options,
			lines: d.lines ?? DEFAULT_LINES,
			answer: answer.filter((b) => b.kind !== 'pagebreak'),
			note: note.filter((b) => b.kind !== 'pagebreak'),
			...(truth === undefined ? {} : { truth }),
		});
		if (d.breakAfter) section.breaks.push(section.questions.length);
	}

	private readOptions(d: QuestionDraft, name: string): Option[] {
		// "- [ ] A) Oxygen": the plugin prints its own letters, so typed ones come off when they run A, B, C.
		const typed = d.options.map((o) => LETTERED.exec(o.lines[0]?.text ?? ''));
		const strip = d.options.length > 1 && d.options.every((o, i) => o.box && typed[i]?.[1]?.toUpperCase() === LETTERS[i]);
		return d.options.map((o, i) => {
			const line = o.lines[0]?.n ?? d.line;
			const inlines: Inline[] = [];
			o.lines.forEach((l, k) => {
				if (k > 0) inlines.push({ kind: 'break' });
				inlines.push(...parseInline((strip && k === 0 ? (typed[i]?.[2] ?? '') : l.text).trim(), l.n));
			});
			if (!plainText(inlines) && !inlines.some((x) => x.kind === 'image')) this.error(line, name + ' has an empty option.');
			if (ANSWER_MARK.test(plainText(inlines)))
				this.error(line, 'This option has a mark that would show students the answer. Remove it and use [x] in front of the right option.');
			return { inlines, correct: o.correct, line };
		});
	}

	private pickByAnswer(answer: string, options: Option[]): Option[] | null {
		if (!answer) return null;
		const clean = answer.replace(/^[*_=]+|[*_=]+$/g, '').trim();
		const wanted = plainText(parseInline(clean, 0)).toLowerCase();
		const same = options.filter((o) => plainText(o.inlines).toLowerCase() === wanted);
		if (same.length === 1) return same;
		const one = /^\(?([A-H])[.):]\)?\s+\S/i.exec(clean);
		const letters = lettersOf(clean) ?? (one ? [(one[1] ?? '').toUpperCase()] : null);
		if (!letters) return null;
		const found = letters.map((l) => options[LETTERS.indexOf(l)]);
		return found.every((o): o is Option => o !== undefined) ? found : null;
	}

	/** Looks for anything on the paper that would show which option is right. */
	private checkOptions(options: Option[], id: number): void {
		const seen = new Map<string, Option>();
		for (const o of options) {
			// Teachers often highlight the right option. The paper must not show it.
			for (const n of o.inlines) if (n.kind === 'text') delete n.highlight;
			const key = JSON.stringify(o.inlines.map((n) => (n.kind === 'image' ? [n.src] : n.kind === 'text' ? { ...n } : ' ')));
			const twin = seen.get(key);
			if (twin && twin.correct !== o.correct) this.error(o.line, 'Question ' + id + ' has the same option twice, once right and once wrong.');
			else if (twin) this.warn(o.line, 'Question ' + id + ' has the same option twice.');
			seen.set(key, o);
		}
		const right = options.filter((o) => o.correct);
		const wrong = options.filter((o) => !o.correct);
		if (!right.length || !wrong.length) return;
		const line = right[0]?.line ?? 0;
		const texts = (o: Option) => o.inlines.filter((n) => n.kind === 'text' && n.text.trim() !== '');
		const marked = (o: Option) => texts(o).length > 0 && texts(o).every((n) => n.kind === 'text' && (n.bold === true || n.underline === true));
		const styled = (o: Option) => texts(o).some((n) => n.kind === 'text' && (n.bold ?? n.italic ?? n.underline ?? n.strike ?? n.code) === true);
		if (right.every(marked) && !wrong.some(marked)) {
			for (const o of right)
				for (const n of o.inlines)
					if (n.kind === 'text') {
						delete n.bold;
						delete n.underline;
					}
			this.warn(line, 'Only the right option of question ' + id + ' is bold or underlined. That would show the answer, so it is printed as plain text.');
		} else if ((right.every(styled) && !wrong.some(styled)) || (!right.some(styled) && wrong.every(styled))) {
			this.warn(line, 'The right option of question ' + id + ' is formatted in another way than the wrong ones. Check that this does not show the answer.');
		}
	}

	private finish(lines: Line[]): Test {
		const sections = this.sections.filter((s) => s.questions.length > 0 || s.intro.length > 0 || s.title);
		const title: Inline[] = this.title && plainText(this.title) ? this.title : [{ kind: 'text', text: this.fallbackTitle }];
		const intro = this.blocks(dedent(this.intro));
		if (this.count === 0)
			this.error(1, 'No questions found. A question starts with a number, like "1. What is water made of? (2 points)". The command "Create sample test note" shows the format.');

		const math = lines.filter((l) => !l.verbatim && (hasMath(l.text) || /^\s*\$\$/.test(l.text))).map((l) => l.n);
		if (math.length)
			this.warn(math[0] ?? 1, 'Math is not turned into formulas. The files show the typed text, such as $x^2$. Lines with math: ' + math.join(', ') + '.');

		const images = (blocks: Block[]) =>
			eachImage(blocks, (src, line) => {
				if (/^[a-z][a-z0-9+.-]*:/i.test(src)) this.error(line, 'Pictures from the web are not downloaded. Save the picture in your vault and use that one.');
				else if (!isPicturePath(src)) this.error(line, 'Only pictures can be embedded. "' + src + '" is not a PNG, JPG, GIF, BMP, WebP, AVIF or SVG picture.');
			});
		images(allBlocks({ title, intro, sections }, true));
		if (this.renumbered) {
			const naming = lines.find((l) => !l.verbatim && /\bquestions?\s+\d/i.test(l.text));
			if (naming)
				this.warn(naming.n, 'This line names a question number, but the numbers in your note are not 1, 2, 3 to the end. The paper counts without starting again, so check that the number still fits.');
		}
		const total = sections.flatMap((s) => s.questions).reduce((sum, q) => sum + q.points, 0);
		return {
			title,
			intro,
			sections,
			total: Math.round(total * 100) / 100,
			problems: this.problems.sort((a, b) => a.line - b.line || a.level.localeCompare(b.level)),
		};
	}
}

/** Every block of a test. Teacher-only blocks are included only when asked for. */
export function allBlocks(test: Pick<Test, 'title' | 'intro' | 'sections'>, withTeacher: boolean): Block[] {
	const para = (inlines: Inline[]): Block => ({ kind: 'para', inlines, indent: 0 });
	const out = [para(test.title), ...test.intro];
	for (const s of test.sections) {
		if (s.title) out.push(para(s.title));
		out.push(...s.intro);
		for (const q of s.questions) {
			out.push(...q.stem, ...q.options.map((o) => para(o.inlines)));
			if (withTeacher) out.push(...q.answer, ...q.note);
		}
	}
	return out;
}

export function parseTest(source: string, fallbackTitle: string): Test {
	return new Parser(source, fallbackTitle).parse();
}

export function questionsOf(test: Test): Question[] {
	return test.sections.flatMap((s) => s.questions);
}

export function errorsOf(test: Test): Problem[] {
	return test.problems.filter((p) => p.level === 'error');
}
