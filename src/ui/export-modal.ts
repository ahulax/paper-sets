import { App, FileSystemAdapter, Modal, Notice, Setting } from 'obsidian';
import type { ButtonComponent, TextComponent, TFile } from 'obsidian';
import { plainText } from '../core/inline';
import { errorsOf, parseTest, questionsOf } from '../core/parse';
import { cleanCode, codeFrom, fingerprint, keptInPlace, makeSet, questionsOn, VERSION_LETTERS } from '../core/shuffle';
import type { Problem, Test } from '../core/types';
import { GRID_LIMIT, points } from '../docx/render';
import { buildKey, buildSet, buildStudentPaper, pictureSources, saveFiles, saveSet, setFileNames, setFolderName } from '../exporter';
import type { OutputFile } from '../exporter';
import type PaperSetsPlugin from '../main';
import { loadPictures } from '../pictures';
import { changedSince, rememberSet } from '../settings';
import { buyRow, licenseRow } from './license-row';

function count(n: number, word: string): string {
	return n + ' ' + word + (n === 1 ? '' : 's');
}

export class ExportModal extends Modal {
	private readonly test: Test;
	private readonly print: string;
	private versions = 2;
	private code: string;
	private busy = false;

	constructor(
		app: App,
		private readonly plugin: PaperSetsPlugin,
		private readonly file: TFile,
		source: string,
		private readonly goToLine: (line: number) => void,
	) {
		super(app);
		this.test = parseTest(source, file.basename);
		this.print = fingerprint(this.test);
		const last = this.savedSets()[0];
		this.code = last?.code ?? this.newCode();
		this.versions = last?.count ?? 2;
	}

	private savedSets() {
		return this.plugin.settings.sets[this.file.path] ?? [];
	}

	private newCode(): string {
		return codeFrom(crypto.getRandomValues(new Uint8Array(8)));
	}

	onOpen(): void {
		this.modalEl.addClass('paper-sets-modal');
		this.showMain();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private showMain(): void {
		const { contentEl, test } = this;
		contentEl.empty();
		this.setTitle(plainText(test.title));
		const questions = questionsOf(test);
		const blocked = errorsOf(test).length > 0;
		if (questions.length)
			contentEl.createEl('p', {
				cls: 'paper-sets-summary',
				text: count(questions.length, 'question') + ', ' + points(test.total) + ', ' + count(test.sections.length, 'part'),
			});
		this.problemList(
			contentEl,
			'Fix this first',
			test.problems.filter((p) => p.level === 'error'),
		);
		this.problemList(
			contentEl,
			'Check this',
			test.problems.filter((p) => p.level === 'warning'),
		);

		const status = createDiv({ cls: 'paper-sets-status', attr: { 'aria-live': 'polite' } });
		const single = new Setting(contentEl).setName('One paper').setDesc('Questions in the order of your note.');
		const add = (label: string, main: boolean, build: () => Promise<OutputFile[]>) =>
			single.addButton((b) => {
				b.setButtonText(label).setDisabled(blocked);
				if (main && !blocked) b.setCta();
				b.onClick(() =>
					this.run(b, status, async () => {
						const files = await build();
						return saveFiles(this.plugin.files, this.plugin.outputFolder(this.file), files);
					}),
				);
			});
		const size = this.plugin.settings.paperSize;
		const base = this.file.basename;
		const paper = async () => buildStudentPaper(test, base, await this.pictures(false), size);
		const key = async () => buildKey(test, base, await this.pictures(true), size);
		add('Student paper', false, async () => [await paper()]);
		add('Answer key', false, async () => [await key()]);
		add('Both', true, async () => [await paper(), await key()]);

		this.versionRows(contentEl, blocked, status);
		contentEl.append(status);
	}

	private problemList(parent: HTMLElement, title: string, problems: Problem[]): void {
		if (!problems.length) return;
		const box = parent.createDiv({ cls: ['paper-sets-problems', 'paper-sets-' + (problems[0]?.level ?? 'warning')] });
		box.createEl('strong', { text: title });
		const list = box.createEl('ul');
		for (const p of problems) {
			const item = list.createEl('li');
			const link = item.createEl('button', { cls: 'paper-sets-line', text: 'Line ' + p.line, attr: { type: 'button' } });
			link.addEventListener('click', () => {
				this.close();
				this.goToLine(p.line);
			});
			item.appendText(' ' + p.message);
		}
	}

	private versionRows(parent: HTMLElement, blocked: boolean, status: HTMLElement): void {
		const { unlocked } = this.plugin.settings;
		new Setting(parent)
			.setName('Shuffled versions')
			.setDesc(
				'Questions and options in a different order on each version, a key for each version, and a marking grid.' +
					(unlocked ? '' : ' Needs a license. The preview is free.'),
			)
			.addDropdown((d) => {
				for (let n = 2; n <= VERSION_LETTERS.length; n++) d.addOption(String(n), 'A to ' + VERSION_LETTERS.charAt(n - 1));
				d.setValue(String(this.versions)).onChange((value) => {
					this.versions = Number(value);
				});
				d.selectEl.setAttribute('aria-label', 'Versions');
			})
			.addButton((b) => {
				b.setButtonText(unlocked ? 'Make versions' : 'Preview versions').setDisabled(blocked);
				if (unlocked) b.onClick(() => this.run(b, status, () => this.makeVersions()));
				else b.onClick(() => this.showPreview());
			});

		const note = createDiv({ cls: 'paper-sets-note' });
		const check = () => {
			const old = changedSince(this.savedSets(), this.code, this.print);
			note.setText(
				old
					? 'The note has changed since you made set ' + this.code + ' on ' + new Date(old.made).toLocaleDateString() + '. New files will not match the papers you printed then.'
					: '',
			);
		};
		let field: TextComponent | null = null;
		new Setting(parent)
			.setName('Set code')
			.setDesc('The same code and the same note always give the same papers. The code is printed on every key.')
			.addText((t) => {
				field = t;
				t.setValue(this.code).onChange((value) => {
					this.code = cleanCode(value);
					check();
				});
				t.inputEl.addClass('paper-sets-code');
				t.inputEl.setAttribute('aria-label', 'Set code');
			})
			.addButton((b) =>
				b.setButtonText('New code').onClick(() => {
					this.code = this.newCode();
					field?.setValue(this.code);
					check();
				}),
			);
		parent.append(note);
		check();
	}

	/** What a user without a license sees: the real result, but no files. */
	private showPreview(): void {
		const { contentEl, test } = this;
		if (!this.checkCode()) return;
		const set = makeSet(test, this.code, this.versions);
		const names = setFileNames(this.file.basename, set);
		contentEl.empty();
		this.setTitle('Preview: ' + count(set.papers.length, 'version'));
		contentEl.createEl('p', {
			text: 'You would get ' + count(names.length, 'Word file') + ' in the folder "' + setFolderName(this.file.basename, this.code) + '":',
		});
		const list = contentEl.createEl('ul', { cls: 'paper-sets-files' });
		for (const name of names) list.createEl('li', { text: name });
		contentEl.createEl('p', { text: 'Question order on each version. Options are shuffled too.' });
		const table = contentEl.createEl('table', { cls: 'paper-sets-orders' });
		for (const p of set.papers) {
			const row = table.createEl('tr');
			row.createEl('th', { text: 'Version ' + p.letter });
			row.createEl('td', {
				text: questionsOn(p)
					.map((q) => q.question.id)
					.join(', '),
			});
		}
		this.keptList(contentEl, set.allDifferent);
		buyRow(new Setting(contentEl));
		licenseRow(new Setting(contentEl), this.plugin, () => {
			new Notice('Shuffled versions are unlocked.');
			this.showMain();
		});
		new Setting(contentEl).addButton((b) => b.setButtonText('Back').onClick(() => this.showMain()));
	}

	private keptList(parent: HTMLElement, allDifferent: boolean): void {
		const kept = keptInPlace(this.test);
		if (!allDifferent) kept.unshift('This test is too small to make every version different. Some versions are the same.');
		if (questionsOf(this.test).length > GRID_LIMIT) kept.push('The marking grid fits one page for up to ' + GRID_LIMIT + ' questions. This one will be longer.');
		if (!kept.length) return;
		const box = parent.createEl('details', { cls: 'paper-sets-kept' });
		box.createEl('summary', { text: 'What is not shuffled (' + kept.length + ')' });
		const list = box.createEl('ul');
		for (const text of kept) list.createEl('li', { text });
	}

	private checkCode(): boolean {
		if (this.code) return true;
		new Notice('Type a set code or press "New code".');
		return false;
	}

	private pictures(withTeacher: boolean) {
		return loadPictures(this.app, this.file.path, pictureSources(this.test, withTeacher));
	}

	private async makeVersions(): Promise<string[]> {
		const { plugin, test, code, versions, file } = this;
		if (!code) throw new Error('Type a set code or press "New code".');
		const files = await buildSet(test, file.basename, code, versions, await this.pictures(true), plugin.settings.paperSize, plugin.settings.unlocked);
		const { paths } = await saveSet(plugin.files, plugin.outputFolder(file), setFolderName(file.basename, code), files);
		rememberSet(plugin.settings, file.path, { code, test: this.print, made: new Date().toISOString(), count: versions });
		await plugin.saveSettings();
		return paths;
	}

	/** Runs one export at a time and shows the result or a plain message. */
	private async run(button: ButtonComponent, status: HTMLElement, work: () => Promise<string[]>): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		button.setDisabled(true);
		status.empty();
		status.createEl('p', { text: 'Making Word files.' });
		try {
			const paths = await work();
			this.showSaved(status, paths);
		} catch (error) {
			status.empty();
			status.createEl('p', { cls: 'paper-sets-failed', text: error instanceof Error ? error.message : String(error) });
		} finally {
			this.busy = false;
			button.setDisabled(false);
			status.scrollIntoView({ block: 'nearest' });
		}
	}

	private showSaved(status: HTMLElement, paths: string[]): void {
		status.empty();
		const first = paths[0] ?? '';
		const folder = first.includes('/') ? first.slice(0, first.lastIndexOf('/')) : '';
		status.createEl('strong', { text: 'Saved ' + count(paths.length, 'Word file') });
		const list = status.createEl('ul', { cls: 'paper-sets-files' });
		for (const path of paths) list.createEl('li', { text: path.slice(folder ? folder.length + 1 : 0) });
		const { adapter } = this.app.vault;
		const where = adapter instanceof FileSystemAdapter ? adapter.getFullPath(folder || '/') : folder || 'the main folder of your vault';
		new Setting(status)
			.setName('Folder')
			.setDesc(where)
			.addButton((b) =>
				b.setButtonText('Copy path').onClick(async () => {
					try {
						await navigator.clipboard.writeText(where);
						new Notice('Path copied.');
					} catch {
						new Notice('Could not copy. Select the path and copy it.');
					}
				}),
			);
		if (paths.length > 2) this.keptList(status, makeSet(this.test, this.code, this.versions).allDifferent);
	}
}
