import { allBlocks, eachImage, errorsOf } from './core/parse';
import { makeSet, plainPaper } from './core/shuffle';
import type { PaperSet } from './core/shuffle';
import type { Test } from './core/types';
import { renderGrid, renderKey, renderStudent } from './docx/render';
import type { PaperSize, Pictures } from './docx/render';
import { studentPaper } from './docx/student';

export interface OutputFile {
	name: string;
	data: ArrayBuffer;
}

/** The few file actions the plugin needs. The real one is the vault, tests use a list in memory. */
export interface Files {
	exists(path: string): boolean;
	createFolder(path: string): Promise<void>;
	/** Must fail when the file is already there. */
	create(path: string, data: ArrayBuffer): Promise<void>;
}

export class LockedError extends Error {
	constructor() {
		super('Shuffled versions are not unlocked yet.');
	}
}

export class ExportError extends Error {}

/** A name that works on Windows, Mac, Android and iOS. */
export function safeName(name: string): string {
	const cleaned = [...name]
		.map((ch) => ((ch.codePointAt(0) ?? 0) < 32 || '\\/:*?"<>|#^[]'.includes(ch) ? ' ' : ch))
		.join('')
		.replace(/\s+/g, ' ')
		.replace(/^[. ]+|[. ]+$/g, '')
		.slice(0, 100)
		.trim();
	return cleaned || 'Test';
}

export function paperName(base: string): string {
	return safeName(base) + ' - student paper.docx';
}

export function keyName(base: string): string {
	return safeName(base) + ' - answer key.docx';
}

export function setFolderName(base: string, code: string): string {
	return safeName(base) + ' - set ' + code;
}

/** Names of the files in a set, in the order they are made. */
export function setFileNames(base: string, set: PaperSet): string[] {
	const name = safeName(base);
	return [
		...set.papers.map((p) => name + ' - version ' + p.letter + '.docx'),
		...set.papers.map((p) => name + ' - version ' + p.letter + ' - answer key.docx'),
		name + ' - marking grid.docx',
	];
}

function assertReady(test: Test): void {
	if (errorsOf(test).length) throw new ExportError('Fix the problems in the note first.');
}

/** The pictures a file needs. The student paper never touches pictures that are only in answers. */
export function pictureSources(test: Test, withTeacher: boolean): { src: string; line: number }[] {
	const found = new Map<string, number>();
	eachImage(allBlocks(test, withTeacher), (src, line) => {
		if (!found.has(src)) found.set(src, line);
	});
	return [...found].map(([src, line]) => ({ src, line }));
}

export async function buildStudentPaper(test: Test, base: string, pictures: Pictures, size: PaperSize): Promise<OutputFile> {
	assertReady(test);
	return { name: paperName(base), data: await renderStudent(studentPaper(test, plainPaper(test)), pictures, size) };
}

export async function buildKey(test: Test, base: string, pictures: Pictures, size: PaperSize): Promise<OutputFile> {
	assertReady(test);
	return { name: keyName(base), data: await renderKey(test, plainPaper(test), pictures, size) };
}

/** Makes every file of a set in memory. Refuses when the license is locked. */
export async function buildSet(
	test: Test,
	base: string,
	code: string,
	count: number,
	pictures: Pictures,
	size: PaperSize,
	unlocked: boolean,
): Promise<OutputFile[]> {
	if (!unlocked) throw new LockedError();
	assertReady(test);
	const set = makeSet(test, code, count);
	const data: ArrayBuffer[] = [];
	for (const p of set.papers) data.push(await renderStudent(studentPaper(test, p), pictures, size));
	for (const p of set.papers) data.push(await renderKey(test, p, pictures, size));
	data.push(await renderGrid(test, set.papers, pictures, size));
	return setFileNames(base, set).map((name, i) => ({ name, data: data[i] as ArrayBuffer }));
}

function join(folder: string, name: string): string {
	return folder && folder !== '/' ? folder + '/' + name : name;
}

function numbered(name: string, n: number): string {
	if (n === 1) return name;
	return name.endsWith('.docx') ? name.slice(0, -5) + ' ' + n + '.docx' : name + ' ' + n;
}

function isTaken(error: unknown): boolean {
	return error instanceof Error && /exist/i.test(error.message);
}

async function ensureFolder(files: Files, folder: string): Promise<void> {
	let path = '';
	for (const part of folder.split('/').filter(Boolean)) {
		path = join(path, part);
		if (files.exists(path)) continue;
		try {
			await files.createFolder(path);
		} catch (error) {
			if (!isTaken(error)) throw error;
		}
	}
}

/**
 * Saves files next to each other and never replaces one. When a name is taken, all of them get the same number.
 * Returns the paths.
 */
export async function saveFiles(files: Files, folder: string, output: OutputFile[]): Promise<string[]> {
	await ensureFolder(files, folder);
	const saved: string[] = [];
	for (let n = 1; n < 1000; n++) {
		const paths = output.map((f) => join(folder, numbered(f.name, n)));
		if (paths.some((p) => files.exists(p))) continue;
		try {
			for (const [i, f] of output.entries()) {
				const path = paths[i] as string;
				await files.create(path, f.data);
				saved.push(path);
			}
			return saved;
		} catch (error) {
			// A file that the app does not list, for example one that differs only in capital letters.
			if (isTaken(error) && saved.length === 0) continue;
			const reason = error instanceof Error ? error.message : String(error);
			throw new ExportError(
				'Could not save every file. ' + reason + (saved.length ? ' These files were saved: ' + saved.join(', ') + '.' : ' No file was saved.'),
			);
		}
	}
	throw new ExportError('Could not find a free file name.');
}

/** Saves a set in a folder of its own. */
export async function saveSet(files: Files, parent: string, folderName: string, output: OutputFile[]): Promise<{ folder: string; paths: string[] }> {
	await ensureFolder(files, parent);
	for (let n = 1; n < 1000; n++) {
		const folder = join(parent, numbered(folderName, n));
		if (files.exists(folder)) continue;
		try {
			await files.createFolder(folder);
		} catch (error) {
			if (isTaken(error)) continue;
			throw error;
		}
		return { folder, paths: await saveFiles(files, folder, output) };
	}
	throw new ExportError('Could not find a free folder name.');
}
