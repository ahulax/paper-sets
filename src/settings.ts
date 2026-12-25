import type { PaperSize } from './docx/render';

export interface SavedSet {
	code: string;
	/** Fingerprint of the test when the set was made. */
	test: string;
	/** ISO date. */
	made: string;
	count: number;
}

export interface PaperSetsSettings {
	paperSize: PaperSize;
	/** Empty means next to the note. */
	folder: string;
	licenseKey: string;
	unlocked: boolean;
	/** Sets made from each note, newest first. */
	sets: Record<string, SavedSet[]>;
}

export const DEFAULT_SETTINGS: PaperSetsSettings = {
	paperSize: 'a4',
	folder: '',
	licenseKey: '',
	unlocked: false,
	sets: {},
};

const KEEP = 50;

function isSet(value: unknown): value is SavedSet {
	const v = value as Partial<SavedSet> | null;
	return typeof v === 'object' && v !== null && typeof v.code === 'string' && typeof v.test === 'string' && typeof v.made === 'string' && typeof v.count === 'number';
}

/** Reads saved data and ignores anything damaged. */
export function readSettings(data: unknown): PaperSetsSettings {
	const d = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>;
	const sets: Record<string, SavedSet[]> = {};
	if (typeof d.sets === 'object' && d.sets !== null)
		for (const [path, list] of Object.entries(d.sets)) if (Array.isArray(list)) sets[path] = list.filter(isSet);
	return {
		paperSize: d.paperSize === 'letter' ? 'letter' : 'a4',
		folder: typeof d.folder === 'string' ? d.folder : '',
		licenseKey: typeof d.licenseKey === 'string' ? d.licenseKey : '',
		unlocked: d.unlocked === true,
		sets,
	};
}

/** Remembers a set. The same code for the same test is kept once. */
export function rememberSet(settings: PaperSetsSettings, path: string, set: SavedSet): void {
	const others = (settings.sets[path] ?? []).filter((s) => s.code !== set.code || s.test !== set.test);
	settings.sets[path] = [set, ...others].slice(0, KEEP);
}

/** Keeps the sets of notes that were moved or renamed, also when a folder above them was. */
export function moveSets(settings: PaperSetsSettings, from: string, to: string): boolean {
	let changed = false;
	for (const path of Object.keys(settings.sets)) {
		if (path !== from && !path.startsWith(from + '/')) continue;
		const list = settings.sets[path] ?? [];
		delete settings.sets[path];
		settings.sets[to + path.slice(from.length)] = list;
		changed = true;
	}
	return changed;
}

/** A warning when a code was used for this note, but the note has changed since. */
export function changedSince(sets: SavedSet[], code: string, test: string): SavedSet | null {
	const same = sets.filter((s) => s.code === code);
	if (!same.length || same.some((s) => s.test === test)) return null;
	return same[0] ?? null;
}
