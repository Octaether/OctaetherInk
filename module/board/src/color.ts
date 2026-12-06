// Colors on the bar: one list at a time, the theme's (Setting → Appearance → Block → Ink: one for pens, shapes, arrows, and
// text, one for the highlighter), another theme's, or a palette of yours (the Palette plugin's), chosen for each theme: another theme brings
// its own colors, or the palette chosen in it. The button after them opens the Palette's panel: another list, any color, and
// the list's colors changed, added, moved, and taken away (a right click on one opens it at that one); the theme's, changed,
// become a palette of yours for that theme. However many there are, the row stays as long: they scroll in it.

import { type ColorPalette, type ColorPicker, type HostContext, type PaletteAccess, barPaletteKey, colorPickerExtension, escapeHtml, normalizeHex, paintName, paintOn, paletteChangeEvent, paletteExtension, readStoredJson, storageOf, t, themePaletteList, themePaletteMark, tr } from '@octaether/core-sdk';

/** A color's name as CSS: a plain one (`Red`) or a hex code as it is on this paper, the theme's (`Text`, `Accent`), or as written. */
export function cssColorOf(name: string): string {
	if (name === '') return 'var(--oi-color-text)';
	if (/^[A-Z][A-Za-z]*$/.test(name) && !(name in paintName)) return `var(--oi-color-${name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()})`;
	return paintOn(name) ?? name;
}

/** Whose colors: the highlighter's, or everything else's. */
export type PaletteKind = 'Pen' | 'Highlighter';

/** The theme's colors for it, in its order (a note can have a theme of its own: `where` is in it). */
function themeColor(kind: PaletteKind, where: Element): string[] {
	const list = getComputedStyle(where)
		.getPropertyValue(`--oi-ink-${kind.toLowerCase()}`)
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
	// (the Ink module is off)
	return list.length > 0 ? list : ['Text', ...Object.keys(paintName)];
}

// (circles where the theme's small round things are round, squares where they are square; logical sizes: at a side of the
// page the row stands, and so do the colors)
export const swatchStyle = `
.oi-tool-swatch { width: 16px; height: 16px; border-radius: min(8px, var(--oi-radius-tag, 999px)); corner-shape: round; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15); }
.oi-tool-swatch-own { background: linear-gradient(135deg, var(--oi-color-background) 50%, var(--oi-color-text) 50%) !important; box-shadow: inset 0 0 0 1px var(--oi-color-border); }
.oi-tool-color { flex: 0 1 auto; display: inline-flex; gap: 2px; min-inline-size: 0; max-inline-size: 285px; overflow: auto; overscroll-behavior: contain; scrollbar-width: none; --start: 0px; --end: 0px; mask-image: linear-gradient(var(--way, to right), transparent, #000 var(--start), #000 calc(100% - var(--end)), transparent); }
.oi-tool-color::-webkit-scrollbar { display: none; }
.oi-tool-color[data-before] { --start: 26px; }
.oi-tool-color[data-after] { --end: 26px; }
.oi-tool-bar:is([data-dock="Left"], [data-dock="Right"]) .oi-tool-color { --way: to bottom; }
`;

export interface BarColor {
	/** The colors in use for it. */
	list(kind: PaletteKind): string[];
	/**
	 * Swatches for a row, the one in use when it is none of them, and the palette button after them. `data` is the attribute
	 * a swatch's color is in. Without `kind` they are no list of the bar's: the panel only picks a color.
	 */
	html(data: string, list: readonly string[], picked: string | undefined, kind?: PaletteKind): string;
	/** True when the button was the one after the swatches: the panel opens, and `done` gets a color chosen there. */
	ask(button: HTMLElement, done: (color: string) => void): boolean;
}

/** More colors than the row has room for: its ends fade where there are more. */
export function markStrip(strip: HTMLElement): void {
	const standing = strip.scrollHeight > strip.clientHeight + 1;
	const at = standing ? strip.scrollTop : Math.abs(strip.scrollLeft);
	strip.toggleAttribute('data-before', at > 1);
	strip.toggleAttribute('data-after', at < (standing ? strip.scrollHeight - strip.clientHeight : strip.scrollWidth - strip.clientWidth) - 1);
}

const paletteMark = '<svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2.5a6.500 6.500 0 100 13c1.300 0 1.800-.8 1.500-1.800-.4-1.300.3-2.200 1.600-2.200h1.400c1.200 0 2-.9 2-2.200C15.500 5.500 12.600 2.500 9 2.500z"/><path d="M5.800 8.500v.01M8.200 5.700v.01M11.500 6.300v.01" stroke-width="2"/></svg>';

export function barColor(host: HostContext, where: () => Element | undefined, changed: () => void, placeOf: (button: HTMLElement) => { x: number; y: number }): BarColor & { menu(button: HTMLElement, done: (color: string) => void): boolean; stop(): void } {
	const storage = storageOf(host);
	const access = (): PaletteAccess | undefined => host.extension<PaletteAccess>(paletteExtension);
	type Used = Partial<Record<PaletteKind, string>>;
	/** Each theme's choice, by its name (a theme without one: its own colors). */
	const usedAll = (): Record<string, Used> => {
		const all = readStoredJson<unknown>(storage, barPaletteKey, {});
		return all && typeof all === 'object' ? (all as Record<string, Used>) : {};
	};
	const usedMap = (): Used => {
		const each = usedAll()[host.theme().name];
		return each && typeof each === 'object' ? each : {};
	};
	/** The palette in use instead of this theme's own, if it is there (another theme's, `Theme:Desk`, or one of yours; one deleted: the theme's are used). */
	const palette = (kind: PaletteKind): ColorPalette | undefined => {
		const used = usedMap()[kind];
		if (!used) return undefined;
		if (used.startsWith(themePaletteMark)) return themePaletteList(host.themeList(), `Ink.${kind}`).find((item) => item.name === used);
		return access()?.list().find((item) => item.name === used);
	};
	const theme = (kind: PaletteKind): string[] => themeColor(kind, where() ?? document.documentElement);
	const list = (kind: PaletteKind): string[] => palette(kind)?.colorList ?? theme(kind);
	const use = (kind: PaletteKind, name: string): void => {
		storage.write(barPaletteKey, JSON.stringify({ ...usedAll(), [host.theme().name]: { ...usedMap(), [kind]: name || undefined } }));
		document.dispatchEvent(new CustomEvent(paletteChangeEvent));
	};
	/** What the theme's colors are called as a palette of yours. */
	const themeName = (kind: PaletteKind): string => (kind === 'Pen' ? host.theme().name : tr`${host.theme().name} highlighter`);
	// one of yours named anew is still the one in use
	const onChange = (event: Event): void => {
		const renamed = (event as CustomEvent<{ from: string; to: string } | undefined>).detail;
		if (renamed) {
			const all = usedAll();
			const next = Object.fromEntries(Object.entries(all).map(([theme, used]) => [theme, Object.fromEntries(Object.entries(used ?? {}).map(([kind, name]) => [kind, name === renamed.from ? renamed.to : name]))]));
			if (JSON.stringify(next) !== JSON.stringify(all)) storage.write(barPaletteKey, JSON.stringify(next));
		}
		changed();
	};
	document.addEventListener(paletteChangeEvent, onChange);
	/** The button whose picker is open now, as seen before a press closes it: a second press on it only closes it. */
	let openFrom: HTMLElement | undefined;
	let openBefore: HTMLElement | undefined;
	const onDown = (): void => void (openBefore = document.querySelector('.oi-palette') ? openFrom : undefined);
	window.addEventListener('pointerdown', onDown, true);
	/** The Palette's panel beside a button (for a list of the bar's, with that list): a second press on it only closes it. */
	const openPanel = (button: HTMLElement, kind: PaletteKind | undefined, more: { current?: string; edit?: string }, done: (color: string) => void): void => {
		const take = (given: string | undefined): void => {
			if (given) done(normalizeHex(given) ?? given);
		};
		const picker = host.extension<ColorPicker>(colorPickerExtension);
		if (openBefore === button) {
			openBefore = openFrom = undefined;
			picker?.close();
			return;
		}
		openFrom = button;
		if (picker) {
			const title = kind === 'Pen' ? t('Colors of the pens and shapes') : kind === 'Highlighter' ? t('Colors of the highlighter') : t('Another color');
			const list = kind && access() ? { theme: () => ({ name: themeName(kind), colorList: theme(kind) }), token: `Ink.${kind}`, used: palette(kind)?.name ?? '', onUse: (name: string) => use(kind, name) } : undefined;
			picker.open({ ...placeOf(button), title, none: false, ...more, ...(list ? { palette: list } : {}), onPick: take });
			return;
		}
		// (no Palette: the browser's own)
		const input = document.createElement('input');
		input.type = 'color';
		input.value = normalizeHex(more.current ?? '') ?? '#d93025';
		input.addEventListener('change', () => take(input.value));
		input.click();
	};
	return {
		list,
		stop() {
			document.removeEventListener(paletteChangeEvent, onChange);
			window.removeEventListener('pointerdown', onDown, true);
		},
		html(data, colorList, picked, kind) {
			const swatch = (color: string): string => {
				const label = escapeHtml(color === '' ? t('Default color') : t(color));
				return `<button type="button" data-${data}="${escapeHtml(color)}"${kind && color !== '' ? ` data-palette="${kind}"` : ''} aria-pressed="${picked === color}" title="${label}" aria-label="${label}"><span class="oi-tool-swatch${color === '' ? ' oi-tool-swatch-own' : ''}" style="background:${escapeHtml(cssColorOf(color))}"></span></button>`;
			};
			const after = (attribute: string, title: string, inner: string): string => `<button type="button" ${attribute} title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${inner}</button>`;
			return (
				`<span class="oi-tool-color">${colorList.map(swatch).join('')}${picked !== undefined && !colorList.includes(picked) ? swatch(picked) : ''}</span>` +
				after(`data-color-more="${kind ?? ''}"`, kind ? t('Colors: another list, any color, and the list’s own changed') : t('Another color'), paletteMark)
			);
		},
		ask(button, done) {
			const more = button.dataset.colorMore;
			if (more === undefined) return false;
			const kind = (more || undefined) as PaletteKind | undefined;
			const pressed = button.parentElement?.querySelector<HTMLElement>('.oi-tool-color [aria-pressed="true"]');
			const current = pressed?.dataset.color ?? pressed?.dataset.recolor ?? pressed?.dataset.tint;
			openPanel(button, kind, current ? { current } : {}, done);
			return true;
		},
		menu(button, done) {
			const kind = button.dataset.palette as PaletteKind | undefined;
			const color = button.dataset.color ?? button.dataset.recolor ?? button.dataset.tint;
			if (!kind || !color || !access()) return false;
			// the panel, editing the list, the field changing this color (the one in use, changed or taken away: `done` hears)
			const pressed = button.parentElement?.querySelector<HTMLElement>('[aria-pressed="true"]');
			const current = pressed?.dataset.color ?? pressed?.dataset.recolor ?? pressed?.dataset.tint;
			openPanel(button, kind, { edit: color, ...(current ? { current } : {}) }, done);
			return true;
		},
	};
}
