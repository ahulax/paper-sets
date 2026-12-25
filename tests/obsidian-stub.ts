// Small stand-in for the parts of Obsidian that the logic touches.
export class TFile {
	extension = 'md';
	basename: string;
	parent: { path: string } | null;
	constructor(public path: string) {
		const name = path.split('/').pop() ?? '';
		this.basename = name.replace(/\.[^.]+$/, '');
		this.parent = { path: path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '/' };
	}
}
export class MarkdownView {}
export class Modal {}
export class Setting {}
export class FileSystemAdapter {}
export class PluginSettingTab {}
export const notices: string[] = [];
export class Notice {
	constructor(text: string) {
		notices.push(text);
	}
}
export function normalizePath(path: string): string {
	return path.replace(/[\\/]+/g, '/').replace(/^\/|\/$/g, '');
}
interface Reply {
	status: number;
	text: string;
}
export const network: { calls: unknown[]; reply: () => Reply } = {
	calls: [],
	reply: () => {
		throw new Error('net::ERR_INTERNET_DISCONNECTED');
	},
};
export async function requestUrl(request: unknown): Promise<Reply> {
	network.calls.push(request);
	return network.reply();
}
interface Command {
	id: string;
	name: string;
	callback?: () => unknown;
	checkCallback?: (checking: boolean) => boolean;
}
export class Plugin {
	commands: Command[] = [];
	data: unknown = null;
	constructor(
		public app: unknown,
		public manifest: unknown,
	) {}
	addCommand(c: Command) {
		this.commands.push(c);
	}
	addSettingTab() {}
	registerEvent() {}
	async loadData() {
		return this.data;
	}
	async saveData(data: unknown) {
		this.data = JSON.parse(JSON.stringify(data));
	}
}
