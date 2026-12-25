/** Everything the parser reads from a note, and what the shuffler makes of it. */

export interface TextNode {
	kind: 'text';
	text: string;
	bold?: boolean;
	italic?: boolean;
	underline?: boolean;
	strike?: boolean;
	highlight?: boolean;
	code?: boolean;
	sup?: boolean;
	sub?: boolean;
}

export interface BreakNode {
	kind: 'break';
}

export interface ImageNode {
	kind: 'image';
	/** Vault link or path as written in the note. */
	src: string;
	line: number;
	width?: number;
	height?: number;
}

export type Inline = TextNode | BreakNode | ImageNode;

export type Align = 'left' | 'center' | 'right';

export type Block =
	| { kind: 'para'; inlines: Inline[]; indent: number }
	| { kind: 'code'; lines: string[] }
	| { kind: 'table'; align: Align[]; rows: Inline[][][] }
	| { kind: 'pagebreak' };

export interface Option {
	inlines: Inline[];
	correct: boolean;
	line: number;
}

export type QuestionKind = 'choice' | 'truefalse' | 'short';

export interface Question {
	/** Position in the note, counted from 1. The student paper without shuffling uses the same number. */
	id: number;
	line: number;
	kind: QuestionKind;
	points: number;
	pinned: boolean;
	keepOptions: boolean;
	stem: Block[];
	options: Option[];
	/** Empty lines to write on, for short answers. */
	lines: number;
	/** Teacher only. */
	answer: Block[];
	/** Teacher only. Right answer of a true/false question. */
	truth?: boolean;
	/** Teacher only. */
	note: Block[];
}

export interface Section {
	title: Inline[] | null;
	intro: Block[];
	questions: Question[];
	/** A page break goes before the question at each of these positions (0 is the first question). */
	breaks: number[];
}

export interface Problem {
	level: 'error' | 'warning';
	line: number;
	message: string;
}

export interface Test {
	title: Inline[];
	intro: Block[];
	sections: Section[];
	total: number;
	problems: Problem[];
}
