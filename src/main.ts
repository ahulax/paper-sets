import { MarkdownView, normalizePath, Notice, Plugin, requestUrl, TFile } from 'obsidian';
import type { Files } from './exporter';
import { verifyLicense } from './license';
import type { LicenseResult } from './license';
import { SAMPLE_NAME, SAMPLE_NOTE } from './sample';
import { DEFAULT_SETTINGS, moveSets, readSettings } from './settings';
import type { PaperSetsSettings } from './settings';
import { ExportModal } from './ui/export-modal';
import { PaperSetsSettingTab } from './ui/settings-tab';

export default class PaperSetsPlugin extends Plugin {
	settings: PaperSetsSettings = { ...DEFAULT_SETTINGS };
	files!: Files;

	async onload(): Promise<void> {
		this.settings = readSettings(await this.loadData());
		const { vault } = this.app;
		this.files = {
			exists: (path) => vault.getAbstractFileByPath(path) !== null,
			createFolder: async (path) => {
				await vault.createFolder(path);
			},
			create: async (path, data) => {
				await vault.createBinary(path, data);
			},
		};

		this.addCommand({
			id: 'export-test',
			name: 'Export test to Word',
			checkCallback: (checking) => {
				const view = this.app.workspace.getActiveViewOfType(MarkdownView);
				if (!view?.file) return false;
				if (!checking) this.openExport(view, view.file);
				return true;
			},
		});
		this.addCommand({
			id: 'create-sample',
			name: 'Create sample test note',
			callback: () => this.createSample(),
		});
		this.addSettingTab(new PaperSetsSettingTab(this.app, this));
		this.registerEvent(
			vault.on('rename', async (file, oldPath) => {
				if (moveSets(this.settings, oldPath, file.path)) await this.saveSettings();
			}),
		);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async onExternalSettingsChange(): Promise<void> {
		this.settings = readSettings(await this.loadData());
	}

	/** Where Word files for a note go. */
	outputFolder(note: TFile): string {
		const chosen = this.settings.folder ? normalizePath(this.settings.folder) : '';
		if (chosen && chosen !== '/') return chosen;
		const parent = note.parent?.path ?? '';
		return parent === '/' ? '' : parent;
	}

	async unlock(key: string): Promise<LicenseResult> {
		const result = await verifyLicense(key, async (request) => {
			const response = await requestUrl(request);
			return { status: response.status, text: response.text };
		});
		if (result.unlocked) {
			this.settings.unlocked = true;
			this.settings.licenseKey = key.trim();
			await this.saveSettings();
		}
		return result;
	}

	private openExport(view: MarkdownView, file: TFile): void {
		// The text on screen can be newer than the file.
		const source = view.getViewData();
		new ExportModal(this.app, this, file, source, (line) => {
			view.editor.setCursor({ line: line - 1, ch: 0 });
			view.editor.scrollIntoView({ from: { line: line - 1, ch: 0 }, to: { line: line - 1, ch: 0 } }, true);
			view.editor.focus();
		}).open();
	}

	/** Makes a new note. It never touches a note that is already there. */
	private async createSample(): Promise<void> {
		const { vault, workspace, fileManager } = this.app;
		try {
			const folder = fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? '');
			const prefix = folder.isRoot() ? '' : folder.path + '/';
			let path = prefix + SAMPLE_NAME + '.md';
			for (let n = 2; vault.getAbstractFileByPath(path); n++) path = prefix + SAMPLE_NAME + ' ' + n + '.md';
			const file = await vault.create(path, SAMPLE_NOTE);
			await workspace.getLeaf(false).openFile(file);
		} catch (error) {
			new Notice('Could not create the sample note. ' + (error instanceof Error ? error.message : ''));
		}
	}
}
