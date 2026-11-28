// What a theme decides besides its looks: which ribbon buttons it shows and in what order (its
// `RibbonButton` list, by command; a plugin's buttons among them), which of the view header's it shows
// (`HeaderButton`), and its own options' values on the page for its CSS (`--oi-option-…`).
// Settings stays reachable whatever a theme lists: its button is never left out, and Ctrl+, opens it.

import { type Registry, isColorText, isLengthText, kebab, pictureUrl } from '@octaether/core-render';
import { type ButtonDefinition, type ThemeDefinition, escapeHtml } from '@octaether/core-sdk';

/** The view header's buttons a theme can show or leave out, by name. */
export const headerButtonList: readonly { name: string; selector: string; title: string }[] = [
	{ name: 'Back', selector: '#viewBack', title: 'Back' },
	{ name: 'Forward', selector: '#viewForward', title: 'Forward' },
	{ name: 'View', selector: '.view-mode', title: 'Edit, Read, Source' },
	{ name: 'More', selector: '#moreButton', title: 'More' },
];

/** Never left out of the ribbon (they sit at its foot): Setting, and the guide. */
const keptCommandSet = new Set(['Setting.Open', 'Guide.Open']);

/** Every button the ribbon can have: the app's (in index.html) and the plugins' that are on. */
export function ribbonItemList(registry: Registry): { id: string; title: string; on: boolean }[] {
	const list: { id: string; title: string; on: boolean }[] = [];
	for (const button of document.querySelectorAll<HTMLElement>('.ribbon > .ribbon-button[data-command]')) {
		const id = button.dataset.command!;
		if (keptCommandSet.has(id) || list.some((item) => item.id === id)) continue;
		list.push({ id, title: button.getAttribute('aria-label') ?? id, on: !button.dataset.oiPlugin });
	}
	for (const button of pluginButtonList(registry, 'Ribbon')) if (!list.some((item) => item.id === button.command)) list.push({ id: button.command, title: button.title, on: true });
	return list;
}

/** The buttons of the modules and plugins that are on, for one place. */
export function pluginButtonList(registry: Registry, place: ButtonDefinition['place']): ButtonDefinition[] {
	return registry
		.definitionList()
		.filter((definition) => registry.isEnabled(definition.name))
		.flatMap((definition) => (definition.buttonList ?? []).filter((button) => button.place === place));
}

/** The plugins' ribbon buttons drawn (before the ribbon's space), as the app's own are; a click runs the command. */
export function drawPluginRibbon(registry: Registry, run: (command: string) => void): void {
	const ribbon = document.querySelector<HTMLElement>('.ribbon');
	const space = ribbon?.querySelector('.ribbon-space');
	if (!ribbon || !space) return;
	const wanted = pluginButtonList(registry, 'Ribbon');
	for (const button of ribbon.querySelectorAll<HTMLElement>('[data-oi-plugin]')) if (!wanted.some((item) => item.command === button.dataset.command)) button.remove();
	for (const item of wanted) {
		if (ribbon.querySelector(`[data-oi-plugin][data-command="${CSS.escape(item.command)}"]`)) continue;
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'ribbon-button';
		button.dataset.command = item.command;
		button.dataset.oiPlugin = '';
		button.dataset.tip = item.command;
		button.setAttribute('aria-label', item.title);
		button.title = item.title;
		button.innerHTML = item.icon.trim().startsWith('<svg') ? item.icon : `<span class="ribbon-glyph">${escapeHtml(item.icon)}</span>`;
		button.addEventListener('click', () => run(item.command));
		space.before(button);
	}
}

/** The ribbon in the theme's order: listed buttons in its order, the others away; no list, as the app has them. */
export function applyRibbon(theme: ThemeDefinition): void {
	const ribbon = document.querySelector<HTMLElement>('.ribbon');
	if (!ribbon) return;
	const list = theme.ribbon;
	let foot = 1000;
	for (const child of ribbon.children) {
		const element = child as HTMLElement;
		const command = element.dataset.command;
		if (!list) {
			element.style.removeProperty('order');
			element.removeAttribute('data-oi-off');
			continue;
		}
		// the space and the buttons at the foot keep their place, after the listed ones
		if (element.classList.contains('ribbon-space') || (command && keptCommandSet.has(command))) {
			element.style.order = String(foot++);
			element.removeAttribute('data-oi-off');
			continue;
		}
		const at = command ? list.indexOf(command) : -1;
		if (at < 0) element.setAttribute('data-oi-off', '');
		else {
			element.removeAttribute('data-oi-off');
			element.style.order = String(at);
		}
	}
}

/** The view header's buttons the theme lists (all of them when it lists none). */
export function applyHeader(theme: ThemeDefinition): void {
	for (const item of headerButtonList) {
		const element = document.querySelector<HTMLElement>(item.selector);
		if (!element) continue;
		element.toggleAttribute('data-oi-off', theme.header !== undefined && !theme.header.includes(item.name));
	}
}

let optionKeySet = new Set<string>();

/**
 * The theme's options for its CSS: `--oi-option-banner-height: 160px` on the root, and for a Toggle or a
 * Choice `data-oi-option-banner-height` (present when on; the choice as its value). A value that isn't
 * of its kind is left out, as a token's is.
 */
export function applyThemeOption(theme: ThemeDefinition): void {
	const root = document.documentElement;
	const next = new Set<string>();
	for (const [name, option] of Object.entries(theme.option ?? {})) {
		const key = kebab(name);
		const value = (option.value ?? option.default ?? '').trim();
		let variable: string | undefined;
		let attribute: string | undefined;
		switch (option.kind) {
			case 'Toggle': {
				const on = /^(true|on|yes|1)$/i.test(value);
				variable = on ? '1' : '0';
				attribute = on ? '' : undefined;
				break;
			}
			case 'Choice':
				if (/^[A-Za-z0-9 _-]{1,40}$/.test(value)) {
					variable = value;
					attribute = value;
				}
				break;
			case 'Length':
				if (isLengthText(value)) variable = value;
				break;
			case 'Color':
				if (isColorText(value)) variable = value;
				break;
			case 'Number':
				if (value !== '' && Number.isFinite(Number(value))) variable = String(Math.min(option.max ?? Infinity, Math.max(option.min ?? -Infinity, Number(value))));
				break;
			case 'Picture': {
				const url = value ? pictureUrl(value) : undefined;
				if (url) variable = `url("${url}")`;
				break;
			}
		}
		if (variable !== undefined) {
			root.style.setProperty(`--oi-option-${key}`, variable);
			next.add(key);
		}
		if (attribute !== undefined) root.setAttribute(`data-oi-option-${key}`, attribute);
		else root.removeAttribute(`data-oi-option-${key}`);
	}
	for (const key of optionKeySet) {
		if (next.has(key)) continue;
		root.style.removeProperty(`--oi-option-${key}`);
		root.removeAttribute(`data-oi-option-${key}`);
	}
	optionKeySet = next;
}
