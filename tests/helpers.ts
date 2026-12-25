import { DOMParser } from '@xmldom/xmldom';
import type { Element } from '@xmldom/xmldom';
import { strict as assert } from 'node:assert';
import { strFromU8, unzipSync } from 'fflate';
import { errorsOf, parseTest } from '../src/core/parse';
import type { Picture } from '../src/docx/render';
import type { Test } from '../src/core/types';

export function parse(source: string): Test {
	return parseTest(source, 'My test');
}

export function good(source: string): Test {
	const test = parse(source);
	assert.deepEqual(errorsOf(test), []);
	return test;
}

/** Unzips a docx and parses every XML part, which fails on broken XML. */
export function open(data: ArrayBuffer): { parts: Map<string, string>; body: Element; names: string[] } {
	const zip = unzipSync(new Uint8Array(data));
	const parts = new Map<string, string>();
	const strict = new DOMParser({
		onError: (level, message) => {
			throw new Error(level + ': ' + message);
		},
	});
	let body: Element | null = null;
	for (const [name, bytes] of Object.entries(zip)) {
		if (!/\.(xml|rels)$/.test(name)) continue;
		const xml = strFromU8(bytes);
		parts.set(name, xml);
		const doc = strict.parseFromString(xml, 'text/xml');
		if (name === 'word/document.xml') body = doc.getElementsByTagName('w:body')[0] ?? null;
	}
	assert.ok(parts.has('[Content_Types].xml'));
	assert.ok(body);
	return { parts, body, names: Object.keys(zip) };
}

export function textOf(node: Element): string {
	let out = '';
	for (const child of Array.from(node.childNodes)) {
		const el = child as Element;
		if (el.nodeName === 'w:t') out += el.textContent ?? '';
		else if (el.nodeName === 'w:tab') out += '\t';
		else if (el.nodeName === 'w:br') out += '\n';
		else if (el.nodeName !== 'w:pPr' && el.childNodes) out += textOf(el);
	}
	return out;
}

export function paragraphs(node: Element): string[] {
	return Array.from(node.getElementsByTagName('w:p')).map(textOf);
}

export interface PrintedQuestion {
	number: number;
	text: string;
	options: Map<string, string>;
	trueFalse: boolean;
}

/** Reads questions back from the text of a student file, the way a student would. */
export function printedQuestions(body: Element): PrintedQuestion[] {
	const out: PrintedQuestion[] = [];
	for (const line of paragraphs(body)) {
		const q = /^(\d+)\.\t([\s\S]*)$/.exec(line);
		const o = /^([A-H])\.\t([\s\S]*)$/.exec(line);
		if (q) out.push({ number: Number(q[1]), text: q[2] ?? '', options: new Map(), trueFalse: false });
		else if (o) out.at(-1)?.options.set(o[1] ?? '', o[2] ?? '');
		else if (line.startsWith('Circle one:')) (out.at(-1) as PrintedQuestion).trueFalse = true;
	}
	return out;
}

/** Rows of the table in a key or a marking grid. */
export function tableRows(body: Element, index = 0): string[][] {
	const table = Array.from(body.getElementsByTagName('w:tbl'))[index] as Element;
	return Array.from(table.childNodes)
		.filter((n) => n.nodeName === 'w:tr')
		.map((r) => Array.from(r.childNodes).filter((n) => n.nodeName === 'w:tc').map((c) => paragraphs(c as Element).join('\n')));
}

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
export const picture = (width = 200, height = 100): Picture => ({ data: new Uint8Array(PNG), type: 'png', width, height });
export const NO_PICTURES = new Map<string, Picture>();
