import {
	AlignmentType,
	BorderStyle,
	Document,
	Footer,
	Header,
	HeightRule,
	ImageRun,
	LeaderType,
	Packer,
	PageNumber,
	Paragraph,
	Table,
	TableCell,
	TableLayoutType,
	TableRow,
	TabStopType,
	TextRun,
	VerticalAlignTable,
	WidthType,
} from 'docx';
import type { IParagraphOptions, ITableBordersOptions, ParagraphChild } from 'docx';
import { plainText } from '../core/inline';
import { LETTERS } from '../core/parse';
import { questionsOn, rightAnswer } from '../core/shuffle';
import type { Paper } from '../core/shuffle';
import type { Block, Inline, Test } from '../core/types';
import type { StudentPaper, StudentQuestion } from './student';

export type PaperSize = 'a4' | 'letter';

export interface Picture {
	data: Uint8Array;
	type: 'png' | 'jpg';
	width: number;
	height: number;
}

/** Pictures by the link text used in the note. */
export type Pictures = ReadonlyMap<string, Picture>;

const PAGE = {
	a4: { width: 11906, height: 16838 },
	letter: { width: 12240, height: 15840 },
};
const MARGIN = 1134;
const INDENT = 567;
/** Twentieths of a point in one CSS pixel. */
const TWIPS_PER_PX = 15;
const NONE = { style: BorderStyle.NONE, size: 0, color: 'auto' };
const LINE = { style: BorderStyle.SINGLE, size: 6, color: '444444' };
const NO_BORDERS: ITableBordersOptions = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

type FileChild = Paragraph | Table;

interface Context {
	pictures: Pictures;
	/** Room for text, in twentieths of a point. */
	width: number;
	/** Tallest picture, in pixels. */
	maxHeight: number;
	/** Pictures on student papers get a neutral description, because the real one could name the answer. */
	pictureLabel: string;
}

function textWidth(size: PaperSize): number {
	return PAGE[size].width - 2 * MARGIN;
}

function run(node: Inline, ctx: Context, extra: { bold?: boolean; italics?: boolean } = {}): ParagraphChild {
	if (node.kind === 'break') return new TextRun({ break: 1 });
	if (node.kind === 'image') {
		const picture = ctx.pictures.get(node.src);
		if (!picture) throw new Error('Line ' + node.line + ': the picture "' + node.src + '" could not be loaded.');
		const ratio = picture.height / picture.width;
		let width = node.width ?? (node.height ? node.height / ratio : picture.width);
		let height = node.height ?? width * ratio;
		const fit = Math.min(1, ctx.width / TWIPS_PER_PX / width, ctx.maxHeight / height);
		width = Math.max(1, Math.floor(width * fit));
		height = Math.max(1, Math.floor(height * fit));
		return new ImageRun({
			type: picture.type,
			data: picture.data,
			transformation: { width, height },
			altText: { name: 'Picture', title: 'Picture', description: ctx.pictureLabel },
		});
	}
	return new TextRun({
		text: clean(node.text),
		bold: node.bold ?? extra.bold,
		italics: node.italic ?? extra.italics,
		...(node.underline ? { underline: {} } : {}),
		strike: node.strike,
		...(node.highlight ? { highlight: 'yellow' as const } : {}),
		superScript: node.sup,
		subScript: node.sub,
		...(node.code ? { font: 'Courier New' } : {}),
	});
}

/** XML has no way to write most control characters, and Word refuses a file that has them. */
export function clean(text: string): string {
	return [...text]
		.filter((ch) => {
			const code = ch.codePointAt(0) ?? 0;
			return ch === '\t' || (code >= 32 && code !== 127 && !(code >= 0xd800 && code <= 0xdfff) && code !== 0xfffe && code !== 0xffff);
		})
		.join('');
}

/** The same page with less room, for text that is moved to the right. */
function narrower(ctx: Context, by: number, maxHeight = ctx.maxHeight): Context {
	return { ...ctx, width: Math.max(600, ctx.width - by), maxHeight };
}

function runs(inlines: Inline[], ctx: Context, extra?: { bold?: boolean; italics?: boolean }): ParagraphChild[] {
	return inlines.map((n) => run(n, ctx, extra));
}

function columnWidths(rows: Inline[][][], total: number): number[] {
	const count = rows[0]?.length ?? 1;
	const weights = Array.from({ length: count }, (_, c) => {
		const lengths = rows.map((r) => ((r[c] ?? []).some((n) => n.kind === 'image') ? 18 : plainText(r[c] ?? []).length));
		return Math.min(40, Math.max(6, ...lengths));
	});
	const sum = weights.reduce((a, b) => a + b, 0);
	return weights.map((w) => Math.floor((total * w) / sum));
}

interface BlockOptions {
	left: number;
	keepNext: boolean;
}

/** Adds blocks to a page and remembers a page break until there is something to put it on. */
class Writer {
	readonly children: FileChild[] = [];
	private breakNext = false;

	constructor(readonly ctx: Context) {}

	pageBreak(): void {
		if (this.children.length) this.breakNext = true;
	}

	para(options: IParagraphOptions): void {
		this.children.push(new Paragraph({ ...options, ...(this.breakNext ? { pageBreakBefore: true } : {}) }));
		this.breakNext = false;
	}

	/** Word joins two tables that touch, and a table cannot carry a page break, so a thin line goes between. */
	table(table: Table, keepNext = false): void {
		if (this.breakNext || this.children.at(-1) instanceof Table) this.gap(keepNext);
		this.children.push(table);
	}

	gap(keepNext = false): void {
		this.para({ children: [], keepNext, spacing: { before: 0, after: 0, line: 120, lineRule: 'exact' } });
	}

	blocks(blocks: Block[], { left, keepNext }: BlockOptions): void {
		for (const b of blocks) {
			if (b.kind === 'pagebreak') this.pageBreak();
			else if (b.kind === 'para')
				this.para({
					children: runs(b.inlines, narrower(this.ctx, left + b.indent * 284)),
					indent: { left: left + b.indent * 284 },
					spacing: { after: 80 },
					keepNext,
					keepLines: keepNext,
				});
			else if (b.kind === 'code')
				b.lines.forEach((line, i) =>
					this.para({
						children: [new TextRun({ text: clean(line), font: 'Courier New', size: 20 })],
						indent: { left: left + 142 },
						spacing: { after: i === b.lines.length - 1 ? 80 : 0 },
						keepNext,
					}),
				);
			else {
				this.table(this.gridTable(b, left, keepNext), keepNext);
				this.gap(keepNext);
			}
		}
	}

	private gridTable(b: Extract<Block, { kind: 'table' }>, left: number, keepNext: boolean): Table {
		const total = this.ctx.width - left;
		const widths = columnWidths(b.rows, total);
		return new Table({
			layout: TableLayoutType.FIXED,
			width: { size: widths.reduce((a, w) => a + w, 0), type: WidthType.DXA },
			indent: { size: left, type: WidthType.DXA },
			columnWidths: widths,
			borders: { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE },
			rows: b.rows.map(
				(cells, r) =>
					new TableRow({
						cantSplit: true,
						tableHeader: r === 0,
						children: cells.map((cell, c) => {
							const width = widths[c] ?? 1000;
							const inner: Context = { ...this.ctx, width: Math.max(300, width - 200), maxHeight: 300 };
							return new TableCell({
								width: { size: width, type: WidthType.DXA },
								margins: { top: 50, bottom: 50, left: 100, right: 100 },
								children: [
									new Paragraph({
										children: runs(cell, inner, r === 0 ? { bold: true } : {}),
										alignment: { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[b.align[c] ?? 'left'],
										keepNext,
									}),
								],
							});
						}),
					}),
			),
		});
	}
}

function makeDocument(title: string, size: PaperSize, children: FileChild[], running: string): Document {
	const width = textWidth(size);
	const small = 18;
	return new Document({
		title: clean(title),
		creator: 'Paper Sets',
		lastModifiedBy: 'Paper Sets',
		description: '',
		styles: {
			default: {
				document: {
					run: { font: { ascii: 'Arial', hAnsi: 'Arial', cs: 'Tahoma' }, size: 22, sizeComplexScript: 22 },
				},
			},
		},
		sections: [
			{
				properties: {
					page: { size: PAGE[size], margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, header: 500, footer: 500 } },
				},
				headers: {
					default: new Header({
						children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: clean(running), size: small })] })],
					}),
				},
				footers: {
					default: new Footer({
						children: [
							new Paragraph({
								tabStops: [{ type: TabStopType.RIGHT, position: width }],
								children: [
									new TextRun({ text: clean(title) + '\t', size: small }),
									new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], size: small }),
								],
							}),
						],
					}),
				},
				children,
			},
		],
	});
}

async function pack(doc: Document): Promise<ArrayBuffer> {
	return Packer.toArrayBuffer(doc);
}

export function points(n: number): string {
	return n + (n === 1 ? ' point' : ' points');
}

function heading(w: Writer, inlines: Inline[], size: number, before: number): void {
	const plain = inlines.map((n) => (n.kind === 'text' ? { ...n, bold: true } : n));
	w.para({
		children: plain.map((n) => (n.kind === 'text' ? new TextRun({ text: clean(n.text), bold: true, italics: n.italic, superScript: n.sup, subScript: n.sub, size }) : run(n, w.ctx))),
		spacing: { before, after: 100 },
		keepNext: true,
	});
}

/** Name, date, class and points, with room to write. */
function nameTable(width: number, total: number): Table {
	const labels = Math.round(width * 0.1);
	const wide = Math.round(width * 0.46);
	const widths = [labels, wide, labels, width - 2 * labels - wide];
	const cell = (text: string, index: number, field: boolean) =>
		new TableCell({
			width: { size: widths[index] ?? 0, type: WidthType.DXA },
			verticalAlign: VerticalAlignTable.BOTTOM,
			margins: { left: index === 2 ? 160 : 0, right: 0, top: 0, bottom: 20 },
			borders: { top: NONE, left: NONE, right: NONE, bottom: field ? LINE : NONE },
			children: [new Paragraph({ alignment: field ? AlignmentType.RIGHT : AlignmentType.LEFT, children: [new TextRun(text)] })],
		});
	const row = (a: string, b: string, value: string) =>
		new TableRow({
			height: { value: 480, rule: HeightRule.ATLEAST },
			cantSplit: true,
			children: [cell(a, 0, false), cell('', 1, true), cell(b, 2, false), cell(value, 3, true)],
		});
	return new Table({
		layout: TableLayoutType.FIXED,
		width: { size: width, type: WidthType.DXA },
		columnWidths: widths,
		borders: NO_BORDERS,
		rows: [row('Name', 'Date', ''), row('Class', 'Points', '/ ' + total)],
	});
}

/** Rough number of text lines, to decide if a question can stay on one page. */
function estimateLines(q: StudentQuestion, ctx: Context): number {
	const inline = (inlines: Inline[]) =>
		inlines.reduce((sum, n) => {
			if (n.kind === 'break') return sum + 1;
			if (n.kind === 'image') return sum + Math.min(ctx.maxHeight, n.height ?? ctx.pictures.get(n.src)?.height ?? 0) / 18;
			return sum + n.text.length / 85;
		}, 1);
	const block = (b: Block): number =>
		b.kind === 'para' ? inline(b.inlines) : b.kind === 'code' ? b.lines.length : b.kind === 'table' ? b.rows.reduce((s, r) => s + Math.max(...r.map(inline)) * 1.3, 0) : 0;
	return q.stem.reduce((s, b) => s + block(b), 0) + q.options.reduce((s, o) => s + inline(o), 0) + q.lines * 1.8;
}

function studentQuestion(w: Writer, q: StudentQuestion): void {
	const keep = estimateLines(q, w.ctx) < 38;
	const [first, ...rest] = q.stem;
	const lead = first?.kind === 'para' ? first : null;
	const others = lead ? rest : q.stem;
	const hasEnd = q.options.length > 0 || q.choice === 'truefalse' || q.lines > 0;
	const mark = [new TextRun({ text: '  (' + points(q.points) + (q.several ? ', choose all that are right' : '') + ')', italics: true })];
	w.para({
		children: [new TextRun({ text: q.number + '.\t', bold: true }), ...(lead ? runs(lead.inlines, narrower(w.ctx, INDENT)) : []), ...mark],
		indent: { left: INDENT, hanging: INDENT },
		tabStops: [{ type: TabStopType.LEFT, position: INDENT }],
		spacing: { before: 240, after: 80 },
		keepNext: others.length > 0 || hasEnd,
		keepLines: keep,
	});
	others.forEach((b, i) => w.blocks([b], { left: INDENT, keepNext: keep && (hasEnd || i < others.length - 1) }));
	q.options.forEach((o, i) =>
		w.para({
			children: [new TextRun((LETTERS[i] ?? '?') + '.\t'), ...runs(o, narrower(w.ctx, INDENT * 2, 200))],
			indent: { left: INDENT * 2, hanging: INDENT },
			tabStops: [{ type: TabStopType.LEFT, position: INDENT * 2 }],
			spacing: { after: 60 },
			keepNext: keep && i < q.options.length - 1,
			keepLines: true,
		}),
	);
	if (q.choice === 'truefalse')
		w.para({ children: [new TextRun('Circle one:   True   /   False')], indent: { left: INDENT }, spacing: { after: 60 } });
	for (let i = 0; i < q.lines; i++)
		w.para({
			children: [new TextRun('\t')],
			indent: { left: INDENT },
			tabStops: [{ type: TabStopType.RIGHT, position: w.ctx.width, leader: LeaderType.UNDERSCORE }],
			spacing: { before: 140, after: 0 },
			keepNext: keep && i < q.lines - 1,
		});
}

export function renderStudent(paper: StudentPaper, pictures: Pictures, size: PaperSize): Promise<ArrayBuffer> {
	const width = textWidth(size);
	const w = new Writer({ pictures, width, maxHeight: 560, pictureLabel: 'Picture for this question' });
	heading(w, paper.title, 32, 0);
	if (paper.letter) w.para({ children: [new TextRun({ text: 'Version ' + paper.letter, bold: true, size: 26 })], spacing: { after: 80 } });
	w.table(nameTable(width, paper.total));
	w.para({ children: [], spacing: { before: 0, after: 60 } });
	w.blocks(paper.intro, { left: 0, keepNext: false });
	for (const s of paper.sections) {
		if (s.breaks.includes(0)) w.pageBreak();
		if (s.title) heading(w, s.title, 26, 320);
		w.blocks(s.intro, { left: 0, keepNext: true });
		s.questions.forEach((q, i) => {
			if (i > 0 && s.breaks.includes(i)) w.pageBreak();
			studentQuestion(w, q);
		});
	}
	return pack(makeDocument(plainText(paper.title), size, w.children, paper.letter ? 'Version ' + paper.letter : ''));
}

// Teacher files

function teacherTop(w: Writer, test: Test, what: string, details: string[]): void {
	heading(w, [{ kind: 'text', text: what }], 32, 0);
	w.para({ children: [...runs(test.title, w.ctx, { bold: true })], spacing: { after: 40 } });
	w.para({ children: [new TextRun(details.join('     '))], spacing: { after: 160 } });
}

export function renderKey(test: Test, paper: Paper, pictures: Pictures, size: PaperSize): Promise<ArrayBuffer> {
	const width = textWidth(size);
	const ctx: Context = { pictures, width, maxHeight: 560, pictureLabel: 'Picture' };
	const w = new Writer(ctx);
	const version = paper.letter ? 'Version ' + paper.letter : '';
	teacherTop(w, test, 'Answer key' + (version ? ', version ' + paper.letter : ''), [
		'Total: ' + points(test.total),
		...(paper.code ? ['Set code: ' + paper.code] : []),
	]);
	const widths = [700, width - 700 - 900 - 1100, 900, 1100];
	const inner: Context = { ...ctx, width: (widths[1] ?? 0) - 200, maxHeight: 160 };
	const cell = (index: number, children: FileChild[]) =>
		new TableCell({
			width: { size: widths[index] ?? 0, type: WidthType.DXA },
			margins: { top: 60, bottom: 60, left: 100, right: 100 },
			children,
		});
	const text = (value: string, bold = false) => new Paragraph({ children: [new TextRun({ text: value, bold })] });
	const rows = [
		new TableRow({
			tableHeader: true,
			cantSplit: true,
			children: [cell(0, [text('No.', true)]), cell(1, [text('Answer', true)]), cell(2, [text('Points', true)]), cell(3, [text('In note', true)])],
		}),
	];
	for (const pq of questionsOn(paper)) {
		const q = pq.question;
		const c = new Writer(inner);
		if (q.kind === 'choice')
			pq.options.forEach((o, i) => {
				if (o.correct) c.para({ children: [new TextRun({ text: (LETTERS[i] ?? '?') + '. ', bold: true }), ...runs(o.inlines, inner)] });
			});
		else if (q.kind === 'truefalse') c.para({ children: [new TextRun({ text: rightAnswer(pq) ?? '', bold: true })] });
		else if (q.answer.length) c.blocks(q.answer, { left: 0, keepNext: false });
		else c.para({ children: [new TextRun({ text: 'No answer in the note. Mark by hand.', italics: true })] });
		if (q.note.length) {
			c.para({ children: [new TextRun({ text: 'Marking note:', italics: true })], spacing: { before: 60 } });
			c.blocks(q.note, { left: 0, keepNext: false });
		}
		// A table cell must end with a paragraph.
		if (c.children.at(-1) instanceof Table) c.gap();
		rows.push(new TableRow({ children: [cell(0, [text(String(pq.number), true)]), cell(1, c.children), cell(2, [text(String(q.points))]), cell(3, [text(String(q.id))])] }));
	}
	w.table(
		new Table({
			layout: TableLayoutType.FIXED,
			width: { size: width, type: WidthType.DXA },
			columnWidths: widths,
			borders: { top: LINE, bottom: LINE, left: LINE, right: LINE, insideHorizontal: LINE, insideVertical: LINE },
			rows,
		}),
	);
	w.para({ children: [new TextRun({ text: '"In note" is the number of the question in your note, counted from the top.', size: 18, italics: true })], spacing: { before: 100 } });
	return pack(makeDocument(plainText(test.title) + ' - answer key', size, w.children, ['Answer key', version].filter(Boolean).join(', ')));
}

/** Most questions the marking grid can hold on one page. */
export const GRID_LIMIT = 150;

/** One page: a row for each question number, a column for each version. */
export function renderGrid(test: Test, papers: Paper[], pictures: Pictures, size: PaperSize): Promise<ArrayBuffer> {
	const width = textWidth(size);
	const w = new Writer({ pictures, width, maxHeight: 40, pictureLabel: 'Picture' });
	const lists = papers.map(questionsOn);
	const count = lists[0]?.length ?? 0;
	const samePoints = new Set(lists[0]?.map((q) => q.question.points)).size <= 1;
	const title = plainText(test.title);
	w.para({ children: [new TextRun({ text: 'Marking grid', bold: true, size: 30 })], spacing: { after: 20 } });
	w.para({ children: [new TextRun({ text: clean(title.length > 90 ? title.slice(0, 87) + '...' : title), bold: true })], spacing: { after: 20 } });
	w.para({
		children: [
			new TextRun({
				text:
					'Total: ' + points(test.total) + '     Set code: ' + (papers[0]?.code ?? '') +
					(samePoints ? '     Each question: ' + points(lists[0]?.[0]?.question.points ?? 0) : '     Points are in brackets.') +
					'     "key" means: see the answer key.',
				size: 18,
			}),
		],
		spacing: { after: 100 },
	});

	const parts = count <= 45 ? 1 : count <= 90 ? 2 : 3;
	const rowsPerPart = Math.ceil(count / parts);
	const room = PAGE[size].height - 2 * MARGIN - 1900;
	const height = Math.max(150, Math.min(420, Math.floor(room / (rowsPerPart + 1))));
	const font = Math.max(12, Math.min(20, Math.floor((height / 20) * 0.68 * 2)));
	const gapWidth = parts > 1 ? 200 : 0;
	const partWidth = Math.floor((width - gapWidth * (parts - 1)) / parts);
	const numberWidth = Math.min(700, Math.floor(partWidth * 0.16));
	const answerWidth = Math.floor((partWidth - numberWidth) / papers.length);
	const maxChars = Math.floor((answerWidth - 60) / (font * 10 * 0.58));

	const answer = (version: number, index: number): string => {
		const pq = lists[version]?.[index];
		if (!pq) return '';
		const end = samePoints ? '' : ' (' + pq.question.points + ')';
		const right = rightAnswer(pq);
		const written = pq.question.answer.length === 1 && pq.question.answer[0]?.kind === 'para' && pq.question.answer[0].inlines.every((n) => n.kind === 'text') ? plainText(pq.question.answer[0].inlines) : '';
		const choices = right === null ? [written || 'key', 'key'] : [right, right.replace(/^(T)rue$|^(F)alse$/, '$1$2'), right.replace(/, /g, ''), 'key'];
		return clean(choices.find((c) => (c + end).length <= maxChars) ?? choices.at(-1) ?? '') + end;
	};
	const cell = (text: string, cellWidth: number, bold: boolean, edges = true) =>
		new TableCell({
			width: { size: cellWidth, type: WidthType.DXA },
			verticalAlign: VerticalAlignTable.CENTER,
			margins: { top: 0, bottom: 0, left: 20, right: 20 },
			borders: edges ? { top: LINE, bottom: LINE, left: LINE, right: LINE } : { top: NONE, bottom: NONE, left: LINE, right: LINE },
			children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 }, children: [new TextRun({ text, bold, size: font, sizeComplexScript: font })] })],
		});
	const rowOf = (make: (part: number) => TableCell[]) =>
		new TableRow({
			cantSplit: true,
			height: { value: height, rule: HeightRule.EXACT },
			children: Array.from({ length: parts }, (_, part) => [...(part > 0 ? [cell('', gapWidth, false, false)] : []), ...make(part)]).flat(),
		});
	const rows = [rowOf(() => [cell('No.', numberWidth, true), ...papers.map((p) => cell(p.letter ?? '', answerWidth, true))])];
	for (let r = 0; r < rowsPerPart; r++)
		rows.push(
			rowOf((part) => {
				const index = part * rowsPerPart + r;
				const used = index < count;
				return [cell(used ? String(index + 1) : '', numberWidth, true), ...papers.map((_, v) => cell(used ? answer(v, index) : '', answerWidth, false))];
			}),
		);
	const partColumns = [numberWidth, ...papers.map(() => answerWidth)];
	const widths = Array.from({ length: parts }, (_, part) => [...(part > 0 ? [gapWidth] : []), ...partColumns]).flat();
	w.table(
		new Table({
			layout: TableLayoutType.FIXED,
			width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
			columnWidths: widths,
			rows,
		}),
	);
	// Word always needs a paragraph after a table. Keep it tiny so it stays on the page.
	w.gap();
	return pack(makeDocument(title + ' - marking grid', size, w.children, 'Marking grid'));
}
