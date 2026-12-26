// @vitest-environment happy-dom
// Boots the real web app (index.html body + main.ts) and drives it like a user.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryFileSystem } from '@octaether/core-vault';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const apple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
const mod = apple ? { metaKey: true } : { ctrlKey: true };
let app: (typeof import('../src/main'))['app'];

/** Lets pending promises and timers of 0 ms run (file reads, re-renders). */
async function settle(round = 8): Promise<void> {
	for (let index = 0; index < round; index++) await new Promise((done) => setTimeout(done, 0));
}

function frameList(): HTMLElement[] {
	return [...document.querySelectorAll<HTMLElement>('#note .oi-frame')];
}

function frameOfType(type: string, index = 0): HTMLElement {
	return [...document.querySelectorAll<HTMLElement>(`#note .oi-frame[data-oi-type="${type}"]`)][index]!;
}

function press(key: string, target: EventTarget = document, init: KeyboardEventInit = {}): void {
	target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
}

function type(textarea: HTMLTextAreaElement | HTMLInputElement, value: string): void {
	textarea.value = value;
	textarea.setSelectionRange(value.length, value.length);
	textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function click(element: Element, init: MouseEventInit = {}): void {
	element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
}

function editor(): HTMLTextAreaElement | null {
	// a block typed where it is drawn (Code) holds its text in a box of its own
	return document.querySelector<HTMLTextAreaElement>('#note [data-oi-editing] > textarea, #note [data-oi-editing] > .oi-source-colored > textarea');
}

function editingType(): string | undefined {
	return document.querySelector<HTMLElement>('#note [data-oi-editing]')?.dataset.oiType;
}

function command(id: string): void {
	document.querySelector<HTMLButtonElement>(`.ribbon [data-command="${id}"]`)!.click();
}

function menuItem(text: string): HTMLElement {
	return [...document.querySelectorAll<HTMLElement>('#layer .menu-item')].find((row) => row.textContent?.includes(text))!;
}

function settingSection(name: string): void {
	document.querySelector<HTMLButtonElement>(`.setting-nav [data-section="${name}"]`)!.click();
}

function setSetting(id: string, value: string | boolean): void {
	const field = document.querySelector<HTMLInputElement>(`.setting-body [data-setting="${id}"]`)!;
	if (typeof value === 'boolean') field.checked = value;
	else field.value = value;
	field.dispatchEvent(new Event('change'));
}

/** A new paragraph at the end of the note, being edited (a click below the last block). */
function writeAtEnd(): HTMLTextAreaElement {
	click(document.getElementById('page')!, { clientY: 99999 });
	return editor()!;
}

function tabTitleList(): string[] {
	return [...document.querySelectorAll('#tabBar .tab-title')].map((title) => title.textContent ?? '');
}

beforeAll(async () => {
	localStorage.clear();
	// the plain editor (a textarea): the live one (CodeMirror) is tried in the browser tests
	localStorage.setItem('OctaetherInk.Setting', JSON.stringify({ 'Editor.LivePreview': false }));
	const html = readFileSync(resolve(here, '../index.html'), 'utf8');
	document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script[\s\S]*?<\/script>/, '');
	const main = await import('../src/main');
	await main.ready;
	app = main.app;
});

describe('web app', () => {
	it('starts on the start screen, like VS Code, under the official mark', () => {
		const start = document.getElementById('startScreen')!;
		expect(start.hidden).toBe(false);
		const actionList = [...start.querySelectorAll('[data-action] span')].map((span) => span.textContent);
		expect(actionList).toEqual(['Create new vault', 'Open folder as vault', 'Quick note', 'Open file', 'Open the welcome guide']);
		expect(start.textContent).not.toContain('New vault in this browser');
		expect(start.querySelector('.start-logo svg path')!.getAttribute('fill')).toBe('var(--oi-color-text)');
		// a quiet Support line, each link in a new tab
		const supportList = [...start.querySelectorAll<HTMLAnchorElement>('.start-foot a')];
		expect(supportList.map((link) => link.textContent)).toEqual(['GitHub Sponsors', 'Ko-fi']);
		expect(supportList.map((link) => link.href)).toEqual(['https://github.com/sponsors/Octaether', 'https://ko-fi.com/octaether']);
		expect(supportList.every((link) => link.target === '_blank' && link.rel === 'noopener noreferrer')).toBe(true);
		expect(document.getElementById('page')!.hidden).toBe(true);
		expect(document.getElementById('tabBar')!.hidden).toBe(true);
	});

	it('opens the sidebar with no vault open, offering vaults to make or open', async () => {
		const sidebar = document.getElementById('sidebar')!;
		expect(sidebar.hidden).toBe(true);
		command('Sidebar.Toggle');
		await settle();
		expect(sidebar.hidden).toBe(false);
		expect(sidebar.querySelector('.vault-name')!.textContent).toBe('No vault open');
		expect([...sidebar.querySelectorAll('.sidebar-empty-link span')].map((span) => span.textContent)).toEqual(['Create new vault', 'Open folder as vault', 'Quick note']);
		expect(sidebar.querySelector<HTMLElement>('.sidebar-tool-row')!.hidden).toBe(true);
		// the switcher has nothing to close
		click(sidebar.querySelector('.vault-button')!);
		await settle();
		expect(menuItem('Close vault')).toBeUndefined();
		expect(menuItem('Create new vault')).toBeDefined();
		press('Escape', document.querySelector('#layer .menu')!);
		command('Sidebar.Toggle');
		expect(sidebar.hidden).toBe(true);
	});

	it('opens the welcome guide in a tab, with its properties on top and every guide beside it', async () => {
		command('Guide.Open');
		// the guide's notes load the first time it opens
		for (let tries = 0; tries < 400 && !document.getElementById('startScreen')!.hidden; tries++) await new Promise((done) => setTimeout(done, 5));
		await settle();
		expect(document.getElementById('startScreen')!.hidden).toBe(true);
		expect(document.querySelector<HTMLTextAreaElement>('.inline-title')!.value).toBe('Welcome');
		expect(tabTitleList()).toEqual(['Welcome']);
		// (the Property block's drawing loads the first time one is shown: waited for, a slow machine takes longer)
		const pillList = (): (string | null)[] => [...frameOfType('Property').querySelectorAll('.oi-pill')].map((pill) => pill.firstChild!.textContent);
		await vi.waitFor(() => expect(pillList()).toEqual(['Guide', 'Start Here']), { timeout: 5000 });
		const treeList = [...document.querySelectorAll('.file-tree .tree-item')].map((row) => row.textContent);
		// the guide in three folders under Welcome: the basics, a note per block, examples
		for (const name of ['Basic', 'Block', 'Example', 'Welcome']) expect(treeList).toContain(name);
		// the header of a note belongs to the app: it shows only in the Source view
		expect(document.querySelector('#note')!.textContent).not.toContain('Created');
	});

	it('edits a block as its own source, header included, and changes its type right there', () => {
		const math = frameOfType('Math');
		click(math.querySelector('.oi-content')!);
		expect(editor()!.value).toBe('Math: e^{i\\pi} + 1 = 0');
		// the type changes as you type, and the block stays where it is
		type(editor()!, 'Chem: H_2O');
		expect(editingType()).toBe('Chem');
		expect(editor()!.value).toBe('Chem: H_2O');
		press('z', editor()!, { ...mod, code: 'KeyZ' });
		expect(editingType()).toBe('Math');
		expect(editor()!.value).toBe('Math: e^{i\\pi} + 1 = 0');
		// text that isn't a block any more becomes a paragraph when the editor closes
		type(editor()!, 'just words now');
		expect(editingType()).toBe('Math');
		press('Escape', editor()!);
		expect(frameList().some((frame) => frame.dataset.oiType === 'Text' && frame.textContent === 'just words now')).toBe(true);
		// and Ctrl+Z anywhere brings the equation back
		press('z', document, { ...mod, code: 'KeyZ' });
		expect(frameOfType('Math').querySelector('math')).not.toBeNull();
	});

	it('opens a paragraph at the clicked spot, and Ctrl+Z works while typing', () => {
		const paragraph = frameList().find((frame) => frame.dataset.oiType === 'Text' && frame.textContent?.startsWith('Octaether Ink keeps'))!;
		const code = paragraph.querySelector<HTMLElement>('code')!;
		click(code);
		const textarea = editor()!;
		expect(textarea.selectionStart).toBe(Number(code.dataset.oiS));
		expect(textarea.value.slice(textarea.selectionStart, textarea.selectionStart + 3)).toBe('.oi');
		const before = textarea.value;
		type(textarea, `${before} More.`);
		press('z', textarea, { ...mod, code: 'KeyZ' });
		expect(editor()!.value).toBe(before);
		press('z', editor()!, { ...mod, shiftKey: true, code: 'KeyZ' });
		expect(editor()!.value).toBe(`${before} More.`);
		press('z', editor()!, { ...mod, code: 'KeyZ' });
		press('Escape', editor()!);
		expect(editor()).toBeNull();
	});

	it('turns a paragraph into a block when a header or an alias is typed alone and Enter pressed', () => {
		type(writeAtEnd(), 'Code: Python');
		press('Enter', editor()!);
		expect(editingType()).toBe('Code');
		// code is typed where it is drawn: its body, the caret in it
		expect(editor()!.value).toBe('');
		type(editor()!, 'print("hi")');
		press('Escape', editor()!);
		expect(frameOfType('Code', 0).querySelector('.oi-code-label')!.textContent).toBe('Python');
		type(writeAtEnd(), '$$');
		press('Enter', editor()!);
		expect(editingType()).toBe('Math');
		expect(editor()!.value).toBe('$$$$');
		type(editor()!, '$$x^2$$');
		press('Escape', editor()!);
		const last = frameList().at(-1)!;
		expect(last.dataset.oiType).toBe('Math');
		expect(last.querySelector('math')).not.toBeNull();
	});

	it('deletes highlighted text, not the block that was selected', () => {
		// select a block (Esc leaves its editor with the block selected)
		click(frameList().at(-1)!.querySelector('.oi-content')!);
		press('Escape', editor()!);
		expect(app.session.selected()).toBeDefined();
		const count = frameList().length;
		const paragraph = frameList().find((frame) => frame.textContent?.startsWith('Octaether Ink keeps'))!;
		const text = paragraph.querySelector('[data-oi-s]')!.firstChild!;
		const range = document.createRange();
		range.setStart(text, 0);
		range.setEnd(text, 'Octaether '.length);
		document.getSelection()!.removeAllRanges();
		document.getSelection()!.addRange(range);
		press('Delete');
		expect(frameList()).toHaveLength(count);
		expect(app.workspace.note!.model.serialize()).toContain('\nInk keeps each note');
		press('Escape', editor()!);
	});

	it('switches between the Source, Edit, and Read views', async () => {
		document.getElementById('modeSource')!.click();
		// its code loads when it is first opened
		await vi.waitFor(() => expect(document.querySelector('#sourceHost .source-input')).not.toBeNull());
		const source = document.querySelector<HTMLTextAreaElement>('#sourceHost .source-input')!;
		expect(document.getElementById('note')!.hidden).toBe(true);
		expect(source.value).toContain('Callout {Kind: Tip}: Click anywhere to edit, exactly there');
		expect(source.value).toContain('Created: 2026-09-30 12:00 -04:00');
		expect(document.querySelectorAll('#sourceHost .source-line').length).toBe(source.value.split('\n').length);
		type(source, source.value.replace('## How blocks work\n', '## How blocks work here\n'));
		document.getElementById('modeEdit')!.click();
		expect(document.getElementById('note')!.hidden).toBe(false);
		expect(frameList().some((frame) => frame.textContent === 'How blocks work here')).toBe(true);
		document.getElementById('modeRead')!.click();
		expect(document.getElementById('note')!.classList.contains('oi-read-only')).toBe(true);
		click(frameList().find((frame) => frame.querySelector(':scope > .oi-content > p'))!.querySelector('p')!);
		expect(editor()).toBeNull();
		press('e', document, { ...mod, code: 'KeyE' });
		expect(app.viewMode).toBe('Edit');
	});

	it('finds text in the note with Ctrl+F', async () => {
		press('f', document, { ...mod, code: 'KeyF' });
		// (its code comes with the first Ctrl+F)
		await vi.waitFor(() => expect(document.querySelector('.find-bar')).not.toBeNull());
		const bar = document.querySelector<HTMLElement>('.find-bar')!;
		expect(bar.hidden).toBe(false);
		const input = bar.querySelector<HTMLInputElement>('.find-input')!;
		type(input, 'guide');
		expect(bar.querySelector('.find-count')!.textContent).toMatch(/^1 of [2-9]$/);
		press('Enter', input);
		expect(bar.querySelector('.find-count')!.textContent).toMatch(/^2 of /);
		press('Escape', input);
		expect(bar.hidden).toBe(true);
	});

	it('in the Edit view a click on a link edits it, Ctrl+click follows it, Ctrl+Shift+click opens a tab behind', async () => {
		// a plain click: the note stays, the link's paragraph is being written in
		click(document.querySelector('#note [data-oi-link="Image"]')!);
		await settle();
		expect(app.workspace.note!.path).toBe('Welcome.oi');
		expect(editor()).not.toBeNull();
		app.session.close();
		click(document.querySelector('#note [data-oi-link="Image"]')!, mod);
		await settle();
		expect(app.workspace.note!.path).toBe('Block/Image.oi');
		expect(tabTitleList()).toEqual(['Image']);
		// the picture comes from the vault
		expect(frameOfType('Image').querySelector('.oi-media-missing')).toBeNull();
		expect(frameOfType('Image').querySelector('.oi-media-caption')!.textContent).toContain('pen nib');
		document.getElementById('viewBack')!.click();
		await settle();
		expect(app.workspace.note!.path).toBe('Welcome.oi');
		// Ctrl+Shift+click: a tab of its own, behind; Welcome stays in front
		click(document.querySelector('#note [data-oi-link="Markdown"]')!, { ...mod, shiftKey: true });
		await settle();
		expect(tabTitleList()).toEqual(['Welcome', 'Markdown']);
		expect(app.workspace.note!.path).toBe('Welcome.oi');
		app.workspace.activateTab(app.workspace.tabList[1]!.id);
		await settle();
		expect(frameOfType('Markdown').querySelectorAll('.oi-markdown li.oi-task')).toHaveLength(4);
		press('w', document, { altKey: true, code: 'KeyW' });
		await settle();
		expect(tabTitleList()).toEqual(['Welcome']);
	});

	it('opens a picture of the vault in the tab, as Obsidian does, and Back returns to the note', async () => {
		// the picture is in the guide's Block folder: opened first
		if (!document.querySelector('.file-tree [data-path="Block/Octahedron.svg"]')) document.querySelector<HTMLElement>('.file-tree [data-path="Block"]')!.click();
		await settle();
		document.querySelector<HTMLElement>('.file-tree [data-path="Block/Octahedron.svg"]')!.click();
		await settle();
		expect(tabTitleList()).toEqual(['Octahedron.svg']);
		expect(document.getElementById('fileView')!.hidden).toBe(false);
		expect(document.getElementById('page')!.hidden).toBe(true);
		expect(document.querySelector('#fileView img')!.getAttribute('src')).toMatch(/^blob:/);
		expect(document.getElementById('viewHeader')!.classList.contains('no-mode')).toBe(true);
		expect(document.querySelector('.file-tree [data-path="Block/Octahedron.svg"]')!.classList.contains('active')).toBe(true);
		document.getElementById('viewBack')!.click();
		await settle();
		expect(tabTitleList()).toEqual(['Welcome']);
		expect(document.getElementById('fileView')!.hidden).toBe(true);
	});

	it('names a new note first, then turns a block into another type from the "/" menu', async () => {
		command('Note.Create');
		await settle();
		const title = document.querySelector<HTMLTextAreaElement>('.inline-title')!;
		expect(title.value).toBe('Untitled');
		expect(document.activeElement).toBe(title);
		expect(tabTitleList()).toEqual(['Welcome', 'Untitled']);
		press('Enter', title);
		await settle();
		const textarea = editor()!;
		type(textarea, '/che');
		expect(document.querySelector('#layer .menu-item')!.textContent).toContain('Chemical structure');
		type(textarea, '/mat');
		press('Enter', textarea);
		expect(document.querySelector('#layer .menu')).toBeNull();
		expect(editingType()).toBe('Math');
		// an empty block opens with room to type its body after the header
		expect(editor()!.value).toBe('Math: ');
		type(editor()!, 'Math: x^2');
		press('Escape', editor()!);
		expect(frameOfType('Math').querySelector('math')).not.toBeNull();
	});

	it('bolds selected text with the hotkey', () => {
		const textarea = writeAtEnd();
		type(textarea, 'make this bold');
		textarea.setSelectionRange(10, 14);
		press('b', textarea, { ...mod, code: 'KeyB' });
		expect(textarea.value).toBe('make this **bold**');
		press('Escape', textarea);
		expect(frameList().at(-1)!.querySelector('strong')?.textContent).toBe('bold');
	});

	it('opens a block menu on right-click and deletes the block', () => {
		const before = frameList().length;
		frameList().at(-1)!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
		expect(document.querySelector('#layer .menu')!.textContent).toContain('Turn into');
		menuItem('Delete').click();
		expect(frameList()).toHaveLength(before - 1);
	});

	it('outlines a block whose module is off and keeps its text', () => {
		document.querySelector<HTMLButtonElement>('[data-command="Setting.Open"]')!.click();
		settingSection('Module');
		const off = document.querySelector<HTMLInputElement>('.setting-body input[data-name="Math"]')!;
		off.checked = false;
		off.dispatchEvent(new Event('change'));
		const math = frameOfType('Math');
		expect(math.classList.contains('oi-broken')).toBe(true);
		expect(math.dataset.oiBroken).toBe('Off');
		expect(math.textContent).toContain('x^2');
		const on = document.querySelector<HTMLInputElement>('.setting-body input[data-name="Math"]')!;
		on.checked = true;
		on.dispatchEvent(new Event('change'));
		expect(frameOfType('Math').classList.contains('oi-broken')).toBe(false);
		// the Text module can't be switched off
		expect(document.querySelector<HTMLInputElement>('.setting-body input[data-name="Text"]')!.disabled).toBe(true);
		// the new modules are there, each with its switch
		for (const name of ['Image', 'Video', 'Markdown', 'HTML']) expect(document.querySelector(`.setting-body input[data-name="${name}"]`)).not.toBeNull();
	});

	it('gives each module a page with its own settings, and its aliases with their conflicts', async () => {
		document.querySelector<HTMLButtonElement>('.setting-body [data-open="Code"]')!.click();
		expect(document.querySelector('.setting-body h2')!.textContent).toBe('Code');
		const nameList = [...document.querySelectorAll('.setting-body .setting-name')].map((name) => name.textContent);
		expect(nameList).toContain('Alias');
		expect(nameList).toContain('Alias symbols');
		expect(document.querySelector<HTMLInputElement>('.setting-body [data-setting="Code.AliasMarker"]')!.value).toBe('``` ~~~');
		// Math, listed first, keeps $$
		setSetting('Code.AliasMarker', '``` $$');
		expect(document.querySelector('.setting-body .setting-problem')!.textContent).toBe('Code alias "$$" is Math’s "$$", so Math keeps it.');
		setSetting('Code.AliasMarker', '``` ~~~');
		expect(document.querySelector('.setting-body .setting-problem')).toBeNull();
		// switched off, $$ lines are text again, and back on they are math
		document.querySelector<HTMLButtonElement>('.setting-body [data-back]')!.click();
		document.querySelector<HTMLButtonElement>('.setting-body [data-open="Math"]')!.click();
		setSetting('Math.Alias', false);
		expect(app.workspace.openNoteList().some((note) => note.model.document.itemList.some((node) => node.alias === '$$'))).toBe(false);
		setSetting('Math.Alias', true);
		expect(app.workspace.openNoteList().some((note) => note.model.document.itemList.some((node) => node.alias === '$$'))).toBe(true);
		document.querySelector<HTMLButtonElement>('.setting-body [data-back]')!.click();
		document.querySelector<HTMLButtonElement>('.setting-body [data-open="Code"]')!.click();
		setSetting('Code.LineNumber', true);
		expect(app.setting.get('Code.LineNumber')).toBe(true);
		settingSection('Appearance');
		// light or dark follows the device until you pick one
		expect(document.querySelector('.setting-body [data-theme-mode][aria-checked="true"]')?.getAttribute('data-theme-mode')).toBe('System');
		// every theme as a card, the Theme plugin's included, the one in use marked
		expect([...document.querySelectorAll<HTMLElement>('.setting-body [data-theme-card]')].map((card) => card.dataset.themeCard)).toEqual(['Classic', 'Folio', 'Desk', 'Dock', 'Notebook', 'Glass', 'Paper', 'HighContrast']);
		// Folio until another is chosen
		expect(document.querySelector('.setting-body [data-theme-card][aria-pressed="true"]')?.getAttribute('data-theme-card')).toBe('Folio');
		// a card picks its theme, and its layout reaches the window
		document.querySelector<HTMLButtonElement>('.setting-body [data-theme-card="Classic"]')!.click();
		expect(document.documentElement.dataset.oiRibbon).toBe('Left');
		document.querySelector<HTMLButtonElement>('.setting-body [data-theme-card="Folio"]')!.click();
		expect(document.documentElement.dataset.oiTheme).toBe('Folio');
		expect(document.documentElement.dataset.oiRibbon).toBe('Top');
		expect(document.documentElement.dataset.oiTree).toBe('Index');
		document.querySelector<HTMLButtonElement>('.setting-body [data-theme-mode="Dark"]')!.click();
		expect(document.documentElement.dataset.oiMode).toBe('Dark');
		app.setting.set('Theme.Mode', 'System');
		app.setting.set('Theme.Active', 'Classic');
		expect(document.documentElement.dataset.oiRibbon).toBe('Left');
		press('Escape');
		expect(document.querySelector('.modal-backdrop')).toBeNull();
	});

	it('switches the theme from the palette (a list when no name is given), and whatever sets it shows it at once', async () => {
		const root = document.documentElement;
		document.querySelector<HTMLButtonElement>('.ribbon [data-command="Command.Palette"]')!.click();
		let input = document.querySelector<HTMLInputElement>('.palette-input')!;
		type(input, 'Switch theme');
		press('Enter', input);
		await settle();
		input = document.querySelector<HTMLInputElement>('.palette-input')!;
		expect([...document.querySelectorAll('.palette-list .palette-title, .palette-list [role="option"]')].length).toBeGreaterThan(0);
		type(input, 'Paper');
		press('Enter', input);
		// (waited for: a slow machine is still loading the theme)
		await vi.waitFor(() => expect(root.dataset.oiTheme).toBe('Paper'), { timeout: 5000 });
		expect(app.setting.get('Theme.Active')).toBe('Paper');
		// the Theme plugin only adds themes: its page has no theme setting of its own
		document.querySelector<HTMLButtonElement>('[data-command="Setting.Open"]')!.click();
		settingSection('Plugin');
		document.querySelector<HTMLButtonElement>('.setting-body [data-open="Theme"]')!.click();
		expect(document.querySelector('.setting-body [data-setting="Theme.Active"]')).toBeNull();
		press('Escape');
		// set from anywhere else (a macro, a vault's Setting.oi), it shows without a reload; the
		// Light and Dark of earlier versions read as Classic in that mode
		app.setting.set('Theme.Active', 'Dark');
		expect(root.dataset.oiTheme).toBe('Classic');
		expect(root.dataset.oiMode).toBe('Dark');
		app.commandRegistry.run('Theme.Switch', 'Desk');
		expect(app.setting.get('Theme.Active')).toBe('Desk');
		expect(app.setting.get('Theme.Mode')).toBe('Dark');
		expect(root.dataset.oiPage).toBe('Sheet');
		app.commandRegistry.run('Theme.Switch', 'System');
		expect(app.setting.get('Theme.Mode')).toBe('System');
		expect(root.dataset.oiTheme).toBe('Desk');
		expect(['Light', 'Dark']).toContain(root.dataset.oiMode);
		app.commandRegistry.run('Theme.Switch', 'Classic');
	});

	it('rebinds a hotkey like the controls screen of a game', () => {
		document.querySelector<HTMLButtonElement>('[data-command="Setting.Open"]')!.click();
		settingSection('Hotkey');
		document.querySelector<HTMLButtonElement>('.setting-body [data-record="Graph.Open"]')!.click();
		press('1', document, { altKey: true, shiftKey: true, code: 'Digit1' });
		press('2', document, { altKey: true, shiftKey: true, code: 'Digit2' });
		expect(app.setting.keyListOf('Graph.Open')).toContain('Alt+Shift+1 Alt+Shift+2');
		const row = document.querySelector<HTMLButtonElement>('.setting-body [data-record="Graph.Open"]')!.closest('.hotkey-row')!;
		(row.querySelector('[data-reset]') as HTMLButtonElement).click();
		expect(app.setting.isCustomized('Graph.Open')).toBe(false);
	});

	it('finds hotkeys by their keys, written any way or pressed; a click on a link is a key of the commands that open it', () => {
		settingSection('Hotkey');
		const search = (): HTMLInputElement => document.querySelector<HTMLInputElement>('.setting-body .hotkey-search')!;
		const commandList = (): string[] => [...document.querySelectorAll('.setting-body .hotkey-table [data-record]')].map((button) => (button as HTMLElement).dataset.record!);
		// written as one would: ctrl (or cmd) for Mod, spaces or not
		type(search(), apple ? 'cmd + /' : 'ctrl + /');
		expect(commandList()).toContain('Block.EditAsText');
		expect(commandList()).not.toContain('Graph.Open');
		// pressed: exactly that chord (Ctrl+K, not Ctrl+Shift+K)
		document.querySelector<HTMLButtonElement>('.setting-body [data-action="PressKey"]')!.click();
		press('k', document, { ...mod, code: 'KeyK' });
		expect(commandList()).toContain('Format.Link');
		expect(commandList().every((id) => app.setting.keyListOf(id).some((key) => key.split(' ').includes('Mod+K')))).toBe(true);
		expect(search().value).toBe(apple ? '⌘K' : 'Ctrl+K');
		// a click on a link is a key of the commands that open it: Ctrl+click here, Ctrl+Shift+click and the wheel behind
		type(search(), apple ? 'cmd+click' : 'ctrl+click');
		expect(commandList()).toEqual(['Link.OpenHere']);
		type(search(), 'middle');
		expect(commandList()).toEqual(['Link.OpenBehind']);
		// recorded with +: the button and the keys held (a right-click with Ctrl, here)
		type(search(), '');
		document.querySelector<HTMLButtonElement>('.setting-body [data-record="Link.OpenNewTab"]')!.click();
		document.body.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true, cancelable: true, ...mod }));
		expect(app.setting.keyListOf('Link.OpenNewTab')).toEqual(['Mod+RightClick']);
		expect(app.linkOpenFor('Mod+RightClick')).toBe('NewTab');
		app.setting.setKeyList('Link.OpenNewTab', undefined);
		// a left click, by its name
		document.querySelector<HTMLButtonElement>('.setting-body [data-record="Link.OpenNewTab"]')!.click();
		document.querySelector('.setting-body .hotkey-table')!.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true, shiftKey: true }));
		// (the click that follows the press, as a mouse's does: not run)
		document.querySelector('.setting-body .hotkey-table')!.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true, cancelable: true, shiftKey: true }));
		expect(app.setting.keyListOf('Link.OpenNewTab')).toEqual(['Shift+LeftClick']);
		expect(document.querySelector('.setting-body [data-record="Link.OpenNewTab"]')!.closest('.hotkey-row')!.textContent).toContain('Shift+Left-click');
		app.setting.setKeyList('Link.OpenNewTab', undefined);
		// Esc while recording ends the recording; the settings window stays
		document.querySelector<HTMLButtonElement>('.setting-body [data-record="Graph.Open"]')!.click();
		press('Escape', document.querySelector('.setting-body .key-type')!);
		expect(document.querySelector('.setting-body .key-type')).toBeNull();
		expect(document.querySelector('.setting-nav')).not.toBeNull();
		// a key taken off, then added back: the default again, no ↺
		const before = app.setting.keyListOf('Block.EditAsText');
		app.setting.setKeyList('Block.EditAsText', []);
		expect(app.setting.isCustomized('Block.EditAsText')).toBe(true);
		app.setting.setKeyList('Block.EditAsText', before);
		expect(app.setting.isCustomized('Block.EditAsText')).toBe(false);
		// a command that opens no link takes no click
		document.querySelector<HTMLButtonElement>('.setting-body [data-record="Graph.Open"]')!.click();
		document.querySelector('.setting-body .hotkey-table')!.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
		expect(app.setting.isCustomized('Graph.Open')).toBe(false);
		// (the list drawn again ends the recording)
		type(search(), '');
		settingSection('Editor');
		expect(document.querySelector('.setting-body [data-setting^="Editor.Link"]')).toBeNull();
		settingSection('Hotkey');
	});

	it('reads a key typed as text, or says why it can’t, and adds it with Enter', async () => {
		const { readTypedKey } = await import('../src/hotkey-editor');
		const pc = { apple: false, click: false };
		expect(readTypedKey('ctrl+shift+k', pc)).toEqual({ key: 'Mod+Shift+K' });
		expect(readTypedKey(' Ctrl+K   Ctrl+C ', pc)).toEqual({ key: 'Mod+K Mod+C' });
		expect(readTypedKey('alt+arrowup', pc)).toEqual({ key: 'Alt+ArrowUp' });
		expect(readTypedKey('Ctrl++', pc)).toEqual({ key: 'Mod++' });
		expect(readTypedKey('f5', pc)).toEqual({ key: 'F5' });
		expect(readTypedKey('Cmd+K', { apple: true, click: false })).toEqual({ key: 'Mod+K' });
		expect(readTypedKey('ctrl+middle-click', { apple: false, click: true })).toEqual({ key: 'Mod+MiddleClick' });
		expect(readTypedKey('shift+click', { apple: false, click: true })).toEqual({ key: 'Shift+LeftClick' });
		for (const wrong of ['ctrl+click', 'Ctrl+Foo', 'Hyper+K', 'Ctrl+', 'A B C']) expect('problem' in readTypedKey(wrong, pc), wrong).toBe(true);
		// in Setting → Hotkey: + then typed, what it reads as shown, Enter adds it
		settingSection('Hotkey');
		document.querySelector<HTMLButtonElement>('.setting-body [data-record="Graph.Open"]')!.click();
		const typed = document.querySelector<HTMLInputElement>('.setting-body .key-type')!;
		type(typed, 'alt+foo');
		expect(document.querySelector('.setting-body .key-type-note')!.classList.contains('problem')).toBe(true);
		type(typed, 'alt+shift+9');
		expect(document.querySelector('.setting-body .key-type-note')!.textContent).toBe('→ Alt+Shift+9');
		press('Enter', typed);
		expect(app.setting.keyListOf('Graph.Open')).toContain('Alt+Shift+9');
		app.setting.setKeyList('Graph.Open', undefined);
	});

	it('makes a macro that toggles a setting, run from the palette', () => {
		document.querySelector<HTMLButtonElement>('.setting-body [data-action="NewMacro"]')!.click();
		const modal = document.querySelector<HTMLElement>('.macro-modal')!;
		modal.querySelector<HTMLInputElement>('.macro-title')!.value = 'Numbers';
		const argument = modal.querySelector<HTMLSelectElement>('select[data-argument="0"]')!;
		argument.value = 'Code.LineNumber';
		argument.dispatchEvent(new Event('change'));
		modal.querySelector<HTMLButtonElement>('[data-action="Save"]')!.click();
		expect(app.setting.macroList()[0]!.stepList).toEqual([{ command: 'Setting.Toggle', argument: 'Code.LineNumber' }]);
		press('Escape');
		expect(app.setting.get('Code.LineNumber')).toBe(true);
		press('p', document, { ...mod, code: 'KeyP' });
		const input = document.querySelector<HTMLInputElement>('.palette-input')!;
		type(input, 'Macro: Numbers');
		press('Enter', input);
		expect(app.setting.get('Code.LineNumber')).toBe(false);
	});

	it('opens a vault with a sidebar, and keeps no blank Untitled notes', async () => {
		const fs = new MemoryFileSystem('Chemistry', {
			'Index.oi': 'See [[Lab/Titration]].\n',
			'Lab/Titration.oi': '---\nTag: [Lab]\n---\n\npH curve #Lab\n',
		});
		const opening = app.openVaultWith(fs, { id: 'memory', kind: 'Folder', name: 'Chemistry', time: 0 });
		await settle();
		document.querySelector<HTMLButtonElement>('.dialog-modal [data-answer="Yes"]')?.click();
		expect(await opening).toBe(true);
		await settle();
		expect(document.getElementById('sidebar')!.hidden).toBe(false);
		expect([...document.querySelectorAll('.file-tree .tree-item')].map((row) => row.textContent)).toEqual(['Lab', 'Index']);
		document.querySelector<HTMLElement>('.file-tree [data-path="Index.oi"]')!.click();
		await settle();
		expect(document.querySelector<HTMLTextAreaElement>('.inline-title')!.value).toBe('Index');
		click(document.querySelector<HTMLElement>('#note [data-oi-link]')!, mod);
		await settle();
		expect(app.workspace.note!.path).toBe('Lab/Titration.oi');
		// a note that keeps its fields in the header is offered to show them as properties
		expect(document.querySelector('.note-head-notice')!.textContent).toContain('Tag');
		// new notes left blank are never written
		command('Note.Create');
		await settle();
		expect(document.querySelector('.file-tree .tree-item.pending')!.textContent).toBe('Untitled');
		await app.workspace.closeNote();
		expect(await fs.list()).not.toContainEqual({ path: 'Untitled.oi', kind: 'File' });
		// a named note is written at once
		command('Note.Create');
		await settle();
		const title = document.querySelector<HTMLTextAreaElement>('.inline-title')!;
		title.value = 'Plan';
		press('Enter', title);
		await settle();
		expect(await fs.read('Plan.oi')).toMatch(/Format: Oi 1/);
	});

	it('keeps a pasted picture in the vault and shows it in an Image block', async () => {
		press('Escape', editor() ?? document);
		const event = new Event('paste', { bubbles: true, cancelable: true });
		Object.defineProperty(event, 'clipboardData', { value: { files: [new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'image.png', { type: 'image/png' })] } });
		document.body.dispatchEvent(event);
		await settle();
		expect(event.defaultPrevented).toBe(true);
		// a screenshot is just "image.png": it is named after the note
		expect((await app.workspace.vault!.readBinary('Attachment/Plan.png')).size).toBeGreaterThan(0);
		expect(app.workspace.note!.model.serialize()).toContain('\nImage: Attachment/Plan.png\n');
		expect(frameOfType('Image').querySelector('.oi-media-missing')).toBeNull();
	});

	it('undoes a rename with Ctrl+Z anywhere', async () => {
		const title = document.querySelector<HTMLTextAreaElement>('.inline-title')!;
		title.focus();
		title.value = 'Plan for Friday';
		press('Enter', title);
		await settle();
		expect(app.workspace.note!.path).toBe('Plan for Friday.oi');
		// Enter went on into the note; leaving it, Ctrl+Z steps back through the edits and the rename
		press('Escape', editor() ?? document);
		for (let step = 0; step < 3 && app.workspace.note!.path !== 'Plan.oi'; step++) {
			press('z', document, { ...mod, code: 'KeyZ' });
			await settle();
		}
		expect(app.workspace.note!.path).toBe('Plan.oi');
		expect(tabTitleList()).toContain('Plan');
		expect(app.workspace.vault!.has('Plan for Friday.oi')).toBe(false);
	});

	it('moves a deleted note to the trash after asking, and Undo in the message brings it back', async () => {
		expect(app.workspace.note!.path).toBe('Plan.oi');
		document.querySelector<HTMLButtonElement>('.ribbon [data-command="Command.Palette"]')!.click();
		const input = document.querySelector<HTMLInputElement>('.palette-input')!;
		type(input, 'Delete note');
		press('Enter', input);
		await settle();
		const dialog = document.querySelector<HTMLElement>('.dialog-modal')!;
		expect(dialog.textContent).toContain('to the trash');
		dialog.querySelector<HTMLButtonElement>('[data-answer="Yes"]')!.click();
		await settle();
		expect(app.workspace.vault!.has('Plan.oi')).toBe(false);
		expect(app.workspace.vault!.trashList().map((entry) => entry.path)).toEqual(['.oi/Trash/Plan.oi']);
		const toast = [...document.querySelectorAll<HTMLElement>('.toast.has-action')].at(-1)!;
		expect(toast.firstChild!.textContent).toBe('Moved “Plan” to the trash.');
		click(toast.querySelector('.toast-action')!);
		await settle();
		expect(app.workspace.vault!.has('Plan.oi')).toBe(true);
		expect(app.workspace.note!.path).toBe('Plan.oi');
		expect(document.contains(toast)).toBe(false);
	});

	it('shows every note in the graph view, and Back leaves it', async () => {
		document.querySelector<HTMLButtonElement>('.ribbon [data-command="Graph.Open"]')!.click();
		await settle();
		expect(document.querySelector<HTMLElement>('.graph-view')!.hidden).toBe(false);
		expect(document.getElementById('viewTitle')!.textContent).toBe('Graph view');
		document.getElementById('viewBack')!.click();
		await settle();
		expect(document.querySelector<HTMLElement>('.graph-view')!.hidden).toBe(true);
	});

	it('switches vaults from the name at the bottom of the sidebar, as in Obsidian', async () => {
		const button = document.querySelector<HTMLButtonElement>('.vault-button')!;
		expect(button.querySelector('.vault-name')!.textContent).toBe('Chemistry');
		// the name and the switcher's arrows, no folder icon
		expect(button.querySelectorAll('svg')).toHaveLength(1);
		click(button);
		await settle();
		const titleList = [...document.querySelectorAll('#layer .menu-item .menu-title')].map((title) => title.textContent);
		expect(titleList).toEqual(['Chemistry', 'Create new vault', 'Open folder as vault', 'Import a vault from .zip', 'Export this vault as .zip', 'Close vault']);
		expect(menuItem('Chemistry').querySelector('.menu-hint')!.textContent).toBe('✓');
		press('Escape', document.querySelector('#layer .menu')!);
	});

	it('warns on top of the sidebar when the notes are kept in the browser, where a delete is for good', async () => {
		const fs = new MemoryFileSystem('Quick note', { 'Idea.oi': 'Remember this\n' });
		expect(await app.openVaultWith(fs, { id: 'quick', kind: 'Browser', name: 'Quick note', time: 0 })).toBe(true);
		await settle();
		const notice = document.querySelector<HTMLElement>('.vault-notice')!;
		expect(notice.hidden).toBe(false);
		expect(notice.textContent).toContain('Kept only in this browser');
		expect(notice.querySelector('[data-notice="Download"]')).not.toBeNull();
		expect(document.querySelector<HTMLElement>('.sidebar [data-action="NewFolder"]')!.hidden).toBe(true);
		expect(document.getElementById('sidebar')!.classList.contains('in-browser')).toBe(true);
		document.querySelector<HTMLElement>('.file-tree [data-path="Idea.oi"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
		expect(menuItem('Delete')).toBeDefined();
		expect(menuItem('Move to trash')).toBeUndefined();
		click(menuItem('Delete'));
		await settle();
		expect(document.querySelector('.dialog-modal')!.textContent).toContain('Notes kept in this browser have no trash: the Undo button');
		document.querySelector<HTMLButtonElement>('.dialog-modal [data-answer="Yes"]')!.click();
		await settle();
		expect(await fs.list()).not.toContainEqual({ path: 'Idea.oi', kind: 'File' });
		// a folder vault has no such notice
		expect(await app.openVaultWith(new MemoryFileSystem('Physics', { 'Wave.oi': 'λ\n' }), { id: 'physics', kind: 'Folder', name: 'Physics', time: 0 })).toBe(true);
		await settle();
		expect(document.querySelector<HTMLElement>('.vault-notice')!.hidden).toBe(true);
		expect(document.querySelector<HTMLElement>('.sidebar [data-action="NewFolder"]')!.hidden).toBe(false);
	});
});
