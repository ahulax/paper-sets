import { App, PluginSettingTab, Setting } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import type PaperSetsPlugin from '../main';
import { buyRow, licenseRow } from './license-row';

interface Row {
	name: string;
	desc: string;
	render: (setting: Setting) => void;
}

export class PaperSetsSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: PaperSetsPlugin,
	) {
		super(app, plugin);
	}

	private general(): Row[] {
		const { plugin } = this;
		return [
			{
				name: 'Paper size',
				desc: 'Used for every Word file.',
				render: (setting) => {
					setting.addDropdown((d) =>
						d
							.addOptions({ a4: 'A4', letter: 'US Letter' })
							.setValue(plugin.settings.paperSize)
							.onChange(async (value) => {
								plugin.settings.paperSize = value === 'letter' ? 'letter' : 'a4';
								await plugin.saveSettings();
							}),
					);
				},
			},
			{
				name: 'Folder for Word files',
				desc: 'A folder in your vault. Leave it empty to save next to the note.',
				render: (setting) => {
					setting.addText((t) =>
						t
							.setPlaceholder('Next to the note')
							.setValue(plugin.settings.folder)
							.onChange(async (value) => {
								plugin.settings.folder = value.trim();
								await plugin.saveSettings();
							}),
					);
				},
			},
		];
	}

	private license(): Row[] {
		const rows: Row[] = [{ name: 'License key', desc: '', render: (setting) => licenseRow(setting, this.plugin) }];
		if (!this.plugin.settings.unlocked) rows.unshift({ name: 'Shuffled versions', desc: '', render: buyRow });
		return rows;
	}

	/** Obsidian 1.13 and newer. */
	getSettingDefinitions(): SettingDefinitionItem[] {
		const items = (rows: Row[]) => rows.map(({ name, desc, render }) => ({ name, desc, render: (setting: Setting) => render(setting) }));
		return [...items(this.general()), { type: 'group', heading: 'License', items: items(this.license()) }];
	}

	/** Obsidian before 1.13. */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const add = (rows: Row[]) => {
			for (const row of rows) row.render(new Setting(containerEl).setName(row.name).setDesc(row.desc));
		};
		add(this.general());
		new Setting(containerEl).setName('License').setHeading();
		add(this.license());
	}
}
