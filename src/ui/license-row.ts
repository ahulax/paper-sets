import { Setting } from 'obsidian';
import { BUY_URL, PRICE } from '../license';
import type PaperSetsPlugin from '../main';

/** Buy button. Opens the shop page in the browser. */
export function buyRow(setting: Setting): void {
	setting
		.setName('Shuffled versions')
		.setDesc('One payment of ' + PRICE + '. Opens the shop page in your browser. You get a license key by email.')
		.addButton((b) => b.setButtonText('Buy for ' + PRICE).onClick(() => window.open(BUY_URL)));
}

/** Key field with the Unlock button. The only place that uses the network. */
export function licenseRow(setting: Setting, plugin: PaperSetsPlugin, onUnlocked?: () => void): void {
	const idle = 'Pressing Unlock sends the key to Gumroad once to check it. After that no connection is needed.';
	setting.setName('License key').setDesc(plugin.settings.unlocked ? 'Unlocked. No connection is needed.' : idle);
	let key = plugin.settings.licenseKey;
	setting.addText((t) => {
		t.setPlaceholder('Paste your key')
			.setValue(key)
			.onChange((value) => {
				key = value;
			});
		t.inputEl.setAttribute('aria-label', 'License key');
	});
	setting.addButton((b) =>
		b.setButtonText('Unlock').onClick(async () => {
			b.setDisabled(true);
			setting.setDesc('Checking the key with Gumroad.');
			const result = await plugin.unlock(key);
			b.setDisabled(false);
			setting.setDesc(result.message);
			if (result.unlocked) onUnlocked?.();
		}),
	);
}
