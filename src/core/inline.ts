import type { ImageNode, Inline, TextNode } from './types';

type Style = Omit<TextNode, 'kind' | 'text'>;

const ESCAPABLE = /[\\`*_{}[\]()#+\-.!~=|<>$%^&"':;,/?@]/;
const HTML_STYLES: Record<string, Style> = {
	sup: { sup: true },
	sub: { sub: true },
	u: { underline: true },
	b: { bold: true },
	strong: { bold: true },
	i: { italic: true },
	em: { italic: true },
	mark: { highlight: true },
	s: { strike: true },
	del: { strike: true },
};
const DELIMITERS: [string, Style][] = [
	['***', { bold: true, italic: true }],
	['**', { bold: true }],
	['__', { bold: true }],
	['~~', { strike: true }],
	['==', { highlight: true }],
	['*', { italic: true }],
	['_', { italic: true }],
];

/** Length of the math source that starts at i, or 0. Follows Obsidian: "$5 and $10" is not math. */
export function mathLength(text: string, i: number): number {
	if (text[i] !== '$' || text[i - 1] === '\\') return 0;
	if (text[i + 1] === '$') {
		const end = text.indexOf('$$', i + 2);
		return end > i + 2 ? end + 2 - i : 0;
	}
	const first = text[i + 1];
	if (first === undefined || /\s/.test(first)) return 0;
	for (let j = i + 2; j < text.length; j++) {
		if (text[j] !== '$' || text[j - 1] === '\\') continue;
		if (/\s/.test(text[j - 1] ?? '')) continue;
		if (/\d/.test(text[j + 1] ?? '')) continue;
		return j + 1 - i;
	}
	return 0;
}

export function hasMath(text: string): boolean {
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '`') {
			const end = text.indexOf('`', i + 1);
			if (end > 0) {
				i = end;
				continue;
			}
		}
		if (mathLength(text, i) > 0) return true;
	}
	return false;
}

function isWord(ch: string | undefined): boolean {
	return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

/** Length of a piece that must be copied whole while looking for a closing mark. */
function opaqueLength(text: string, i: number): number {
	if (text[i] === '\\') return 2;
	if (text[i] === '`') {
		const end = text.indexOf('`', i + 1);
		return end > 0 ? end + 1 - i : 1;
	}
	return mathLength(text, i);
}

function findClosing(text: string, from: number, mark: string): number {
	for (let i = from; i < text.length; ) {
		const skip = opaqueLength(text, i);
		if (skip > 0) {
			i += skip;
			continue;
		}
		if (text.startsWith(mark, i)) {
			const before = text[i - 1] ?? ' ';
			const after = text[i + mark.length];
			const single = mark.length === 1;
			const partOfLonger = single && (after === mark || text[i - 1] === mark);
			if (partOfLonger) {
				i += after === mark ? 2 : 1;
				continue;
			}
			if (i > from && !/\s/.test(before) && !(mark[0] === '_' && isWord(after))) return i;
		}
		i++;
	}
	return -1;
}

function imageSize(spec: string | undefined): { width?: number; height?: number } {
	const m = /^\s*(\d{1,4})(?:x(\d{1,4}))?\s*$/.exec(spec ?? '');
	if (!m) return {};
	const width = Number(m[1]);
	const height = m[2] ? Number(m[2]) : 0;
	return { ...(width > 0 ? { width } : {}), ...(height > 0 ? { height } : {}) };
}

function image(src: string, line: number, sizeSpec: string | undefined): ImageNode {
	return { kind: 'image', src: src.trim(), line, ...imageSize(sizeSpec) };
}

/** Reads one line of Markdown. Link targets, picture descriptions and picture names are never turned into text. */
export function parseInline(text: string, line: number, style: Style = {}): Inline[] {
	const out: Inline[] = [];
	let buffer = '';
	const flush = () => {
		if (buffer) out.push({ kind: 'text', text: buffer, ...style });
		buffer = '';
	};
	let i = 0;
	while (i < text.length) {
		const ch = text[i] ?? '';
		const rest = text.slice(i);

		if (ch === '\\' && ESCAPABLE.test(text[i + 1] ?? '')) {
			buffer += text[i + 1];
			i += 2;
			continue;
		}
		const math = mathLength(text, i);
		if (math > 0) {
			buffer += text.slice(i, i + math);
			i += math;
			continue;
		}
		if (ch === '`') {
			const m = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(rest);
			if (m) {
				flush();
				out.push({ kind: 'text', text: (m[2] ?? '').trim(), ...style, code: true });
				i += m[0].length;
				continue;
			}
		}
		if (ch === '!') {
			const wiki = /^!\[\[([^\]|]+)((?:\|[^\]|]*)*)\]\]/.exec(rest);
			if (wiki) {
				flush();
				out.push(image(wiki[1] ?? '', line, (wiki[2] ?? '').split('|').pop()));
				i += wiki[0].length;
				continue;
			}
			const md = /^!\[([^\]]*)\]\(\s*(?:<([^>]*)>|((?:[^()\s]|\([^()\s]*\))*))(?:\s+["'][^)]*["'])?\s*\)/.exec(rest);
			if (md) {
				flush();
				out.push(image(md[2] ?? md[3] ?? '', line, (md[1] ?? '').split('|').pop()));
				i += md[0].length;
				continue;
			}
		}
		if (ch === '[') {
			const wiki = /^\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/.exec(rest);
			if (wiki) {
				buffer += wiki[2] ?? wiki[1] ?? '';
				i += wiki[0].length;
				continue;
			}
			const foot = /^\[\^[^\]]+\]/.exec(rest);
			if (foot) {
				i += foot[0].length;
				continue;
			}
			const link = /^\[([^\]]+)\]\(\s*(?:<[^>]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+["'][^)]*["'])?\s*\)/.exec(rest);
			if (link) {
				flush();
				out.push(...parseInline(link[1] ?? '', line, style));
				i += link[0].length;
				continue;
			}
		}
		if (ch === '<') {
			const br = /^<br\s*\/?>/i.exec(rest);
			if (br) {
				flush();
				out.push({ kind: 'break' });
				i += br[0].length;
				continue;
			}
			const open = /^<(sup|sub|u|b|strong|i|em|mark|s|del)>/i.exec(rest);
			if (open) {
				const tag = (open[1] ?? '').toLowerCase();
				const close = rest.toLowerCase().indexOf('</' + tag + '>');
				if (close > 0) {
					flush();
					out.push(...parseInline(rest.slice(open[0].length, close), line, { ...style, ...HTML_STYLES[tag] }));
					i += close + tag.length + 3;
					continue;
				}
			}
		}
		if (ch === '_') {
			// Blanks such as "The ____ is red" stay as they are.
			const blank = /^_{3,}/.exec(rest);
			if (blank) {
				buffer += blank[0];
				i += blank[0].length;
				continue;
			}
		}
		let matched = false;
		for (const [mark, extra] of DELIMITERS) {
			if (!text.startsWith(mark, i)) continue;
			const next = text[i + mark.length];
			if (next === undefined || /\s/.test(next)) continue;
			if (mark[0] === '_' && isWord(text[i - 1])) continue;
			const end = findClosing(text, i + mark.length, mark);
			if (end < 0) continue;
			flush();
			out.push(...parseInline(text.slice(i + mark.length, end), line, { ...style, ...extra }));
			i = end + mark.length;
			matched = true;
			break;
		}
		if (matched) continue;
		buffer += ch;
		i++;
	}
	flush();
	return out;
}

export function plainText(inlines: Inline[]): string {
	return inlines
		.map((n) => (n.kind === 'text' ? n.text : n.kind === 'break' ? ' ' : ''))
		.join('')
		.replace(/\s+/g, ' ')
		.trim();
}
