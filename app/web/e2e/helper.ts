// What the browser tests share: the app started with given settings, the theme editor opened, Ctrl+Z.

import { type Page, expect } from '@playwright/test';

export interface StartOption {
	/** Saved settings before the first start (`Theme.Active`, `Theme.Mode`, …). */
	setting?: Record<string, unknown>;
	/** The device's theme library: name → theme file text. */
	library?: Record<string, string>;
	/** Which plugins are on or off. */
	enabled?: Record<string, boolean>;
	language?: string;
	/** Open the Guide vault from the start screen (default), or stay there. */
	guide?: boolean;
}

/** The app started once with these settings (a reload keeps what it saved since), with page errors collected. */
export async function start(page: Page, option: StartOption = {}): Promise<string[]> {
	const errorList: string[] = [];
	page.on('pageerror', (error) => errorList.push(error.message));
	await page.addInitScript((option) => {
		if (sessionStorage.getItem('OctaetherInk.Test')) return;
		sessionStorage.setItem('OctaetherInk.Test', '1');
		localStorage.setItem('OctaetherInk.Setting', JSON.stringify({ 'Theme.Active': 'Folio', 'Theme.Mode': 'Light', ...option.setting }));
		if (option.library) localStorage.setItem('OctaetherInk.Theme', JSON.stringify(option.library));
		if (option.enabled) localStorage.setItem('OctaetherInk.Enabled', JSON.stringify(option.enabled));
		localStorage.setItem('OctaetherInk.Language', option.language ?? 'en');
	}, option);
	await page.goto('/');
	await page.locator('[data-action="Sample"]').waitFor();
	if (option.guide !== false) {
		await click(page, '[data-action="Sample"]');
		await page.locator('.oi-note').first().waitFor();
		await page.waitForTimeout(400);
	}
	return errorList;
}

/** A click through the page itself (no pointer: nothing else under it is pressed). */
export async function click(page: Page, selector: string): Promise<void> {
	await page.evaluate((selector) => document.querySelector<HTMLElement>(selector)?.click(), selector);
}

export async function openSetting(page: Page, section: string): Promise<void> {
	await click(page, '#ribbonSetting');
	await page.locator('.setting-modal').waitFor();
	await click(page, `[data-section="${section}"]`);
	await page.waitForTimeout(250);
}

/** Setting → Appearance (the editor is under the theme cards, on the theme in use), then one part of it. */
export async function openEditor(page: Page, part?: string): Promise<void> {
	await openSetting(page, 'Appearance');
	await page.locator('.theme-editor').waitFor();
	await page.waitForTimeout(300);
	if (part) {
		await click(page, `.theme-editor-nav [data-part="${part}"]`);
		await page.waitForTimeout(200);
	}
}

/** Ctrl+Z (or Ctrl+Shift+Z) with the focus off any field. */
export async function undo(page: Page, redo = false): Promise<void> {
	await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
	await page.keyboard.press(redo ? 'Control+Shift+z' : 'Control+z');
	await page.waitForTimeout(500);
}

/** A slider moved to a value, as a drag would. */
export async function slide(page: Page, selector: string, value: number): Promise<void> {
	await page.evaluate(
		([selector, value]) => {
			const input = document.querySelector<HTMLInputElement>(selector);
			if (!input) throw new Error(`no slider ${selector}`);
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
		},
		[selector, String(value)] as const,
	);
}

/** Text added at the end of the note in the Source view (as typed there), then back to Edit. */
export async function addSource(page: Page, text: string): Promise<void> {
	await page.locator('#modeSource').click();
	// the live Source view (CodeMirror), or the textarea one while that hasn't loaded
	const area = page.locator('#sourceHost textarea, #sourceHost .source-live .cm-content').first();
	await area.waitFor();
	if (await area.evaluate((element) => !(element instanceof HTMLTextAreaElement))) {
		// the live one draws only the lines in view: Ctrl+End goes to the end
		await area.focus();
		await page.keyboard.press('Control+End');
		await page.waitForTimeout(150);
	}
	await area.evaluate((element, text) => {
		const field = element as HTMLElement;
		field.focus();
		if (field instanceof HTMLTextAreaElement) field.setSelectionRange(field.value.length, field.value.length);
		document.execCommand('insertText', false, `\n${text}\n`);
	}, text);
	await page.waitForTimeout(500);
	await page.locator('#modeEdit').click();
	await page.waitForTimeout(600);
}

/** The note's whole text, as the Source view has it (opened for it, then back to Edit). */
export async function sourceText(page: Page): Promise<string> {
	await pressMode(page, 'Source');
	await page.waitForTimeout(400);
	const text = await page.evaluate(() => (document.querySelector<HTMLTextAreaElement>('#sourceHost textarea') ?? document.querySelector<HTMLTextAreaElement>('#sourceHost .source-editor'))?.value ?? '');
	await pressMode(page, 'Edit');
	await page.waitForTimeout(400);
	return text;
}

/** A note of the Guide vault opened from the sidebar (its folder first). */
export async function openNote(page: Page, path: string): Promise<void> {
	const folder = path.split('/').slice(0, -1);
	for (let index = 1; index <= folder.length; index++) {
		const at = folder.slice(0, index).join('/');
		const open = await page.evaluate((at) => document.querySelector(`.sidebar [data-path="${at}"]`)?.getAttribute('aria-expanded') === 'true', at);
		if (!open) await click(page, `.sidebar [data-path="${at}"]`);
		await page.waitForTimeout(150);
	}
	await click(page, `.sidebar [data-path="${path}"]`);
	await page.waitForTimeout(500);
}

export function noError(errorList: string[]): void {
	expect(errorList, errorList.join('\n')).toEqual([]);
}

/** A new note in the Guide vault with this text (typed in the Source view), shown in the Edit view. */
export async function newNote(page: Page, text: string): Promise<void> {
	await click(page, '#ribbonNew');
	await page.waitForTimeout(500);
	await pressMode(page, 'Source');
	const area = page.locator('#sourceHost textarea, #sourceHost .source-live .cm-content').first();
	await area.waitFor({ state: 'attached' });
	await area.evaluate((element) => (element as HTMLElement).focus());
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.insertText(text);
	await page.waitForTimeout(500);
	await pressMode(page, 'Edit');
	await page.waitForTimeout(600);
}

/** The Source or Edit view's button pressed (through the page where it is out of sight: a phone keeps it in a menu). */
export async function pressMode(page: Page, mode: 'Source' | 'Edit'): Promise<void> {
	const button = page.locator(`#mode${mode}`);
	if (await button.isVisible()) await button.click();
	else await click(page, `#mode${mode}`);
}

/** The text of the block being edited (its editor's value), or undefined. */
export function editorValue(page: Page): Promise<string | undefined> {
	return page.evaluate(() => document.querySelector<HTMLTextAreaElement>('[data-oi-editing] .oi-source')?.value);
}
