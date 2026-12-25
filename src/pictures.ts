import type { App } from 'obsidian';
import type { Picture } from './docx/render';
import { ExportError } from './exporter';

const TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	bmp: 'image/bmp',
	webp: 'image/webp',
	avif: 'image/avif',
	svg: 'image/svg+xml',
};
/** Enough for sharp print across a full page. */
const MAX_SIDE = 2000;

function decode(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/**
 * Draws a picture again as PNG or JPG. Word can open the result, photos from phones are turned the right way,
 * and hidden data in the picture file (place, author, description) stays behind.
 */
async function redraw(data: ArrayBuffer, mime: string): Promise<Picture> {
	const url = URL.createObjectURL(new Blob([data], { type: mime }));
	try {
		const image = createEl('img');
		image.src = url;
		await image.decode();
		const width = image.naturalWidth || 600;
		const height = image.naturalHeight || 400;
		const vector = mime === 'image/svg+xml';
		const scale = Math.min(vector ? 2 : 1, MAX_SIDE / Math.max(width, height));
		const canvas = createEl('canvas');
		canvas.width = Math.max(1, Math.round(width * scale));
		canvas.height = Math.max(1, Math.round(height * scale));
		const context = canvas.getContext('2d');
		if (!context) throw new Error('no drawing area');
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		const type = mime === 'image/jpeg' ? 'jpg' : 'png';
		const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type === 'jpg' ? 'image/jpeg' : 'image/png', 0.92));
		if (!blob) throw new Error('no picture data');
		return { data: new Uint8Array(await blob.arrayBuffer()), type, width, height };
	} finally {
		URL.revokeObjectURL(url);
	}
}

/** Loads the pictures of a note from the vault. Names the line when one is missing or broken. */
export async function loadPictures(app: App, notePath: string, sources: { src: string; line: number }[]): Promise<Map<string, Picture>> {
	const pictures = new Map<string, Picture>();
	for (const { src, line } of sources) {
		const link = decode(src.split('#')[0] ?? src);
		const file = app.metadataCache.getFirstLinkpathDest(link, notePath);
		if (!file) throw new ExportError('Line ' + line + ': the picture "' + src + '" is not in your vault.');
		const mime = TYPES[file.extension.toLowerCase()];
		if (!mime) throw new ExportError('Line ' + line + ': "' + src + '" is not a picture that can be printed.');
		try {
			pictures.set(src, await redraw(await app.vault.readBinary(file), mime));
		} catch {
			throw new ExportError('Line ' + line + ': the picture "' + src + '" could not be opened. The file may be damaged.');
		}
	}
	return pictures;
}
