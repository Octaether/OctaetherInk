// The one panel for colors, wherever something is colored: beside what asks for a color (a menu of the page, the Board's
// bar), in Setting → Plugin → Palette, where it is wider and only looks after your palettes, and in place for a list kept
// elsewhere (a theme's pens, in the theme editor). One look everywhere:
//
//   choosing   the theme's colors (a note keeps their names, so they follow the theme), a palette, the colors you used
//              lately, and any color in the field under them (a square, a ring, or a wheel; a hex code; the screen's).
//              A click uses a color. Edit (or a right click, or a hold on a touch screen) shows × on each to take it away,
//              and a click on one has the field change it; drag one to move it; + adds the field's color. The palettes are
//              listed under the name of the one shown, with New, Import, Rename, Duplicate, and Delete
//   a list     what uses one list at a time (the pens): a click uses the color and the field changes it, the panel open;
//              the theme's own are first in the list, and the one chosen is the one used, for this theme
//   kept       a list something else keeps: a click has the field change a color; a palette chosen gives it its colors
//   Setting    the same, and a click picks colors (Shift: all between) to change in the field, move, or take away at once
//
// The theme's, changed, become a palette of yours for that theme; the theme stays as it is. Each change is a step of Ctrl+Z.

import { type ColorListOption, type ColorPalette, type ColorPicker, type DragGhost, type HostContext, type PopupMenu, escapeHtml, installStyle, menuExtension, normalizeHex, paletteChangeEvent, startDragGhost, t, themePaletteList, themePaletteMark, tr } from '@octaether/core-sdk';
import { type ColorField, createColorField, fromHsv, readColor, toHsv } from './field';
import { readAse, readPaletteText } from './file';
import { type OwnAccess, cssOf, forgetRecent, freeName, readPaletteState, recentColorList, rememberColor, themeColorList, themePalette, writePaletteState } from './state';
import { readJson, writeJson } from './storage';
import { downMark, openKey, paletteStyle, plusMark } from './style';

export type PickOption = Parameters<ColorPicker['open']>[0];

const editMark = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.500 2.800l2.700 2.700L5.700 13H3v-2.700z"/></svg>';
const crossMark = '<span class="oi-palette-x" data-take aria-hidden="true"><svg viewBox="0 0 10 10" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2.500 2.500l5 5M7.500 2.500l-5 5"/></svg></span>';

/** A color as a hex code: one of the theme's (`Text`, `Accent`) as it is drawn where `near` is. */
function hexIn(near: Element, color: string): string | undefined {
	const hex = normalizeHex(color);
	if (hex) return hex;
	const probe = document.createElement('span');
	probe.style.color = cssOf(color);
	near.append(probe);
	const drawn = getComputedStyle(probe).color;
	probe.remove();
	return readColor(drawn);
}

export interface Panel {
	/** Esc: true when it took a step back inside (a list closed, a color no longer changed, Edit left, what was picked let go). */
	back(): boolean;
	/** Drawn again: what it shows changed elsewhere. */
	refresh(): void;
	destroy(): void;
}

/**
 * Draws the panel into `element`. With `option` it chooses a color for something (`close` puts it away); with `kept`, it
 * changes a list something else keeps; with neither, it is the one in Setting, for your palettes alone.
 */
export function mountPanel(element: HTMLElement, context: Pick<HostContext, 'extension'> & Partial<Pick<HostContext, 'theme' | 'themeList'>>, access: OwnAccess, option: PickOption | undefined, close: () => void, kept?: ColorListOption): Panel {
	installStyle('oi-palette', paletteStyle);
	element.classList.add('oi-palette');
	const own = option?.palette;
	/** In Setting: a click picks colors, to change, move, or take away together. */
	const managing = !option && !kept;
	/** The list shown when no palette of yours is: the theme's (for the pens, theirs), or the one kept elsewhere; always there. */
	const home = (): { name: string; colorList: string[] } => (own ? own.theme() : kept ? { name: kept.name, colorList: kept.colorList() } : themePalette());
	/** Where each theme keeps such a list: every other theme's are offered (`Theme:Desk`), as yours are. */
	const token = own?.token ?? kept?.token ?? 'Ink.Pen';
	const here = (): string => context.theme?.().name ?? document.documentElement.dataset.oiTheme ?? '';
	const themes = (): ColorPalette[] => (context.themeList ? themePaletteList(context.themeList(), token).filter((item) => item.name !== themePaletteMark + here()) : []);
	/** A palette's name as shown: a theme's without its mark. */
	const nameOf = (name: string): string => (name.startsWith(themePaletteMark) ? name.slice(themePaletteMark.length) : name);
	const there = (name: string): boolean => name === '' || (name.startsWith(themePaletteMark) ? themes().some((item) => item.name === name) : access.list().some((item) => item.name === name));
	/** The palette shown: '' the home one. */
	let shown = own ? (there(own.used) ? own.used : '') : kept ? '' : readPaletteState().current;
	/** A theme's (this one's, or another's): changed, it becomes a palette of yours. */
	const fixed = (): boolean => (shown === '' && !kept) || shown.startsWith(themePaletteMark);
	/** The one color the field changes now. */
	let changing: string | undefined;
	/** × on each color. */
	let editing = false;
	/** The color in use (for a list: the one clicked last). */
	let current = option?.current?.toLowerCase() ?? '';
	let listOpen = false;
	let renaming = false;
	let picked = new Set<string>();
	let anchor: string | undefined;
	const palette = (): { name: string; colorList: string[] } | undefined => (shown === '' ? home() : (shown.startsWith(themePaletteMark) ? themes() : access.list()).find((item) => item.name === shown));
	const colorList = (): string[] => palette()?.colorList ?? [];
	/** The one the field changes: the one being changed, or the only one picked. */
	const target = (): string | undefined => changing ?? (managing && picked.size === 1 ? [...picked][0] : undefined);

	// (opened from a right click on a color: editing, the field changing it)
	if (option?.edit !== undefined && colorList().includes(option.edit)) {
		editing = true;
		changing = option.edit;
	}
	const start = (changing !== undefined && hexIn(element.isConnected ? element : document.body, changing)) || normalizeHex(option?.current ?? '') || recentColorList()[0] || '#b5452c';
	const field: ColorField = createColorField(
		start,
		(hex) => {
			// the one changed, as it will be
			const color = target();
			if (color !== undefined) element.querySelector<HTMLElement>(`.oi-palette-grid > [data-color="${CSS.escape(color)}"]`)?.style.setProperty('--swatch', hex);
		},
		(hex, enter) => {
			const color = target();
			if (color !== undefined) recolor(color, hex);
			else if (option && enter) pick(hex);
		},
	);
	const use = document.createElement('button');
	use.type = 'button';
	use.className = 'oi-palette-use';
	use.textContent = t('Use');
	/** The field opened by hand (kept): the square, ring, or wheel shown, not only its code. */
	let fieldOpen = readJson<boolean>(openKey, false) === true;
	const more = document.createElement('button');
	more.type = 'button';
	more.className = 'oi-palette-more';
	more.title = t('Square, ring, or wheel');
	more.setAttribute('aria-label', t('Square, ring, or wheel'));
	more.innerHTML = downMark;
	field.row.append(use, more);

	/** The colors shown, changed (the theme's become a palette of yours, used from then on in this theme). */
	const write = (next: readonly string[]): void => {
		const list = [...new Set(next)];
		if (shown === '' && kept) kept.write(list);
		else if (fixed()) {
			const name = access.add(shown === '' ? home().name : nameOf(shown), list);
			const held = { picked, changing };
			choose(name);
			({ picked, changing } = held);
			context.extension<PopupMenu>(menuExtension)?.notify?.(own ? tr`These colors are your palette “${name}” now, for this theme; another theme brings its own. The theme’s own are first in the list.` : tr`These colors are your palette “${name}” now. The theme’s own are first in the list.`);
		} else access.set(shown, list);
		draw();
	};
	const choose = (name: string): void => {
		picked = new Set();
		changing = undefined;
		listOpen = false;
		// (a list kept elsewhere: a palette chosen gives it its colors)
		if (kept) {
			const from = name === '' ? undefined : (name.startsWith(themePaletteMark) ? themes() : access.list()).find((item) => item.name === name)?.colorList;
			return from?.length ? write(from) : draw();
		}
		shown = name;
		if (own) own.onUse(name);
		else {
			writePaletteState({ ...readPaletteState(), current: name });
			document.dispatchEvent(new CustomEvent(paletteChangeEvent));
		}
		draw();
	};
	/** A color given to what asked: it closes, or (a list) stays open, the color the one in use. */
	const pick = (color: string | undefined): void => {
		const value = color && option?.plain ? hexIn(element, color) : color;
		const hex = value ? normalizeHex(value) : undefined;
		if (hex) rememberColor(hex);
		if (own) current = (hex ?? value ?? '').toLowerCase();
		else close();
		option?.onPick(value === undefined || value === '' ? undefined : (hex ?? value));
		if (own) draw();
	};
	/** One color changed for another (one that is there already: nothing, or two would become one). */
	const recolor = (from: string, to: string): void => {
		const list = colorList();
		if (from === to || list.includes(to)) return draw();
		if (picked.has(from)) picked = new Set([to]);
		if (changing === from) changing = to;
		anchor = to;
		write(list.map((item) => (item === from ? to : item)));
		// (the one in use: what draws now takes it)
		if (own && current === from.toLowerCase()) pick(to);
	};
	const remove = (gone: ReadonlySet<string>): void => {
		if (gone.size === 0) return;
		picked = new Set([...picked].filter((color) => !gone.has(color)));
		if (changing !== undefined && gone.has(changing)) changing = undefined;
		const rest = colorList().filter((color) => !gone.has(color));
		const wasUsed = own && [...gone].some((color) => color.toLowerCase() === current);
		write(rest);
		// (the one in use taken away: the first left is)
		if (wasUsed && rest[0]) pick(rest[0]);
	};
	/** The field's color, added; in Setting a little lighter or darker when it is there already, and picked, to change on. */
	const add = (): void => {
		const list = colorList();
		let hex = field.typed() ?? field.hex();
		if (list.includes(hex)) {
			if (!managing) return;
			const base = toHsv(hex);
			for (let step = 1; step < 40 && list.includes(hex); step++) hex = fromHsv({ ...base, value: Math.max(0, Math.min(1, base.value + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.06)) });
			field.set(hex);
		}
		if (managing) {
			picked = new Set([hex]);
			anchor = hex;
		}
		write([...list, hex]);
	};
	/** A color of the list the field changes from now on (for a list: used, too). */
	const select = (color: string, used = true): void => {
		// (a second click lets it go, where nothing is used by a click)
		if (changing === color && !own) changing = undefined;
		else {
			changing = color;
			field.set(hexIn(element, color) ?? field.hex());
		}
		if (own && used) pick(color);
		else draw();
	};
	/** A right click or a hold on a color: Edit, the field changing it (in Setting: it alone picked). */
	const startEdit = (color: string): void => {
		editing = true;
		if (managing) {
			picked = new Set([color]);
			anchor = color;
			field.set(hexIn(element, color) ?? field.hex());
			draw();
		} else {
			changing = undefined;
			select(color, false);
		}
	};

	const swatch = (color: string, title: string, chosen: boolean, data = 'color', inner = ''): string =>
		`<button type="button" class="oi-palette-swatch" data-${data}="${escapeHtml(color)}" style="--swatch: ${escapeHtml(cssOf(color))}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}" aria-pressed="${chosen}">${inner}</button>`;
	const strip = (list: readonly string[]): string => `<i>${list.slice(0, 16).map((color) => `<b style="background:${escapeHtml(cssOf(color))}"></b>`).join('')}</i>`;
	const item = (name: string, title: string, list: readonly string[], tag = ''): string =>
		`<button type="button" class="oi-palette-item" data-name="${escapeHtml(name)}" aria-pressed="${name === shown}"><span>${escapeHtml(title)}${tag ? `<small>${escapeHtml(tag)}</small>` : ''}</span>${strip(list)}</button>`;
	const link = (action: string, title: string, className = '', pressed?: boolean): string =>
		`<button type="button" class="oi-palette-link${className}" data-do="${action}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${escapeHtml(title)}</button>`;

	const draw = (): void => {
		const list = access.list();
		if (!there(shown)) shown = '';
		const now = palette();
		const colors = now?.colorList ?? [];
		picked = new Set([...picked].filter((color) => colors.includes(color)));
		if (changing !== undefined && !colors.includes(changing)) changing = undefined;
		const homeNow = shown === '' ? home() : undefined;
		const focus = document.activeElement instanceof HTMLElement && element.contains(document.activeElement) ? (document.activeElement.dataset.color ?? document.activeElement.dataset.do ?? document.activeElement.dataset.name) : undefined;
		const scroll = element.scrollTop;
		const title = homeNow ? homeNow.name : nameOf(now?.name ?? '') || t('Palette');
		const theme = option && !own && !option.plain && changing === undefined;
		const recentList = option && changing === undefined ? recentColorList() : [];
		const chosen = (color: string): boolean => (managing ? picked.has(color) : changing !== undefined ? color === changing : current === color.toLowerCase());
		const tile = (action: string, title: string, mark: string, pressed?: boolean): string =>
			`<button type="button" class="oi-palette-add" data-do="${action}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${mark}</button>`;
		const html =
			(option ? `<div class="oi-palette-head"><span class="oi-palette-title">${escapeHtml(changing !== undefined ? t('Changing a color') : (option.title ?? t('Color')))}</span>${changing !== undefined ? link('Done', t('Done')) : ''}</div>` : '') +
			(theme ? `<div><div class="oi-palette-label"><span>${t('Theme')}</span></div><div class="oi-palette-row">${themeColorList.map((each) => swatch(each.name, t(each.title), current === each.name.toLowerCase())).join('')}</div></div>` : '') +
			'<div class="oi-palette-body"><div class="oi-palette-side">' +
			// the palette's name, as a label: the others under it
			`<button type="button" class="oi-palette-now" data-do="List" aria-expanded="${listOpen}" title="${escapeHtml(t('Palettes'))}"><span>${escapeHtml(title)}</span>${downMark}</button>` +
			`<div class="oi-palette-list"${listOpen ? ' data-open' : ''}>` +
			// the themes' (this one first), then yours
			`<div class="oi-palette-group">${escapeHtml(t('Themes'))}</div>${item('', home().name, home().colorList, t('This theme'))}${themes().map((each) => item(each.name, nameOf(each.name), each.colorList)).join('')}` +
			(list.length > 0 ? `<div class="oi-palette-group">${escapeHtml(t('Yours'))}</div>${list.map((each) => item(each.name, each.name, each.colorList)).join('')}` : '') +
			`<hr><div class="oi-palette-tool">${kept ? '' : link('New', t('New'))}${link('Import', t('Import'))}${kept ? link('Keep', t('Keep as a palette')) : ''}${option && !fixed() ? link('Rename', t('Rename')) + link('Copy', t('Duplicate')) + link('Delete', t('Delete'), ' danger') : ''}</div></div>` +
			'</div><div class="oi-palette-main">' +
			((managing || renaming) && !fixed() ? `<input class="oi-palette-name" value="${escapeHtml(now?.name ?? '')}" aria-label="${escapeHtml(t('Name'))}" spellcheck="false">` : '') +
			// its colors, then + (the field's color added) and Edit (× on each, a click changes one)
			`<div class="oi-palette-row oi-palette-grid"${editing ? ' data-editing' : ''} role="group" aria-label="${escapeHtml(title)}">${colors.map((color) => swatch(color, t(color), chosen(color), 'color', editing ? crossMark : '')).join('')}` +
			tile('Add', t('Add the color below to this palette'), plusMark) +
			(colors.length > 0 ? tile('Edit', t('Edit: change, move, or take away these colors'), editMark, editing) : '') +
			'</div>' +
			(managing ? `<div class="oi-palette-tool">${picked.size > 0 ? `<span>${escapeHtml(tr`${picked.size} picked`)}</span>${link('Remove', t('Remove'), ' danger')}` : `<span>${escapeHtml(t('Click to pick (Shift: all between), drag to move; the field changes the one picked.'))}</span>${colors.length > 1 ? link('All', t('Pick all')) : ''}`}</div>` : '') +
			(recentList.length > 0 ? `<div><div class="oi-palette-label"><span>${t('Recent')}</span>${link('ClearRecent', t('Clear'))}</div><div class="oi-palette-row">${recentList.map((hex) => swatch(hex, hex, current === hex, 'recent')).join('')}</div></div>` : '') +
			'<div data-field></div>' +
			(managing && !fixed() ? `<div class="oi-palette-tool"><span></span>${link('Copy', t('Duplicate'))}${link('Delete', t('Delete palette'), ' danger')}</div>` : '') +
			'</div></div>' +
			(option && changing === undefined && (option.none !== false || option.gradient)
				? `<div class="oi-palette-foot">${option.none === false ? '<span></span>' : `<button type="button" class="oi-palette-none" data-color="">${t('No color')}</button>`}${option.gradient ? `<button type="button" class="oi-palette-none" data-do="Gradient">${escapeHtml(option.gradient.title ?? t('Gradient'))}</button>` : ''}</div>`
				: '');
		element.innerHTML = html;
		element.querySelector('[data-field]')!.replaceWith(field.element);
		use.hidden = target() !== undefined || !option;
		// the square, ring, or wheel: folded to its code until wanted (open while a color is changed, and in Setting)
		const open = managing || fieldOpen || editing || (target() !== undefined && !own);
		element.toggleAttribute('data-folded', !open);
		more.hidden = managing;
		more.setAttribute('aria-expanded', String(open));
		element.scrollTop = scroll;
		if (renaming) element.querySelector<HTMLInputElement>('.oi-palette-name')?.select();
		else if (focus) element.querySelector<HTMLElement>(`[data-color="${CSS.escape(focus)}"], [data-do="${CSS.escape(focus)}"], [data-name="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
		element.dispatchEvent(new Event('oi-palette-drawn'));
	};

	const importFile = (): void => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = '.ase,.gpl,.txt,.hex,.css,.json,.csv,text/*';
		input.addEventListener('change', async () => {
			const file = input.files?.[0];
			if (!file) return;
			const list = /\.ase$/i.test(file.name) ? readAse(await file.arrayBuffer()) : readPaletteText(await file.text());
			if (list.length === 0) context.extension<PopupMenu>(menuExtension)?.notify?.(tr`No colors found in ${file.name}.`);
			else if (!element.isConnected) return;
			// (a list kept elsewhere takes them; else they are a palette of yours)
			else if (kept) write(list);
			else choose(access.add(file.name.replace(/\.[^.]+$/, ''), list));
		});
		input.click();
	};

	let swallowClick = false;
	const onClick = (event: MouseEvent): void => {
		const target = event.target as Element;
		if (swallowClick) return void (swallowClick = false);
		const action = target.closest<HTMLElement>('[data-do]')?.dataset.do;
		const listed = target.closest<HTMLElement>('.oi-palette-item');
		const chip = target.closest<HTMLElement>('.oi-palette-grid > [data-color]');
		const list = colorList();
		if (listed) choose(listed.dataset.name!);
		else if (chip && target.closest('[data-take]')) remove(new Set([chip.dataset.color!]));
		else if (chip && managing) {
			const color = chip.dataset.color!;
			const from = event.shiftKey && anchor !== undefined ? list.indexOf(anchor) : -1;
			if (from >= 0) for (const each of list.slice(Math.min(from, list.indexOf(color)), Math.max(from, list.indexOf(color)) + 1)) picked.add(each);
			else if (event.ctrlKey || event.metaKey) picked.has(color) ? picked.delete(color) : picked.add(color);
			else picked = picked.size === 1 && picked.has(color) ? new Set() : new Set([color]);
			anchor = color;
			if (picked.size === 1) field.set(hexIn(element, [...picked][0]!) ?? field.hex());
			draw();
		} else if (chip && (own || kept || editing || changing !== undefined)) select(chip.dataset.color!);
		else if (target.closest('[data-color]')) pick(target.closest<HTMLElement>('[data-color]')!.dataset.color);
		else if (target.closest('[data-recent]')) pick(target.closest<HTMLElement>('[data-recent]')!.dataset.recent);
		else if (target === use) {
			const hex = field.typed();
			if (hex) pick(hex);
		} else if (target === more || more.contains(target)) {
			fieldOpen = element.hasAttribute('data-folded');
			writeJson(openKey, fieldOpen);
			// (folded while a color is changed: no longer changed)
			if (!fieldOpen && !own) {
				changing = undefined;
				editing = false;
			}
			draw();
		} else if (action === 'Edit') {
			editing = !editing;
			// (leaving Edit where a click uses a color: no longer one changed)
			if (!editing && !own && !kept) changing = undefined;
			draw();
		} else if (action === 'Done') {
			changing = undefined;
			draw();
		} else if (action === 'List') {
			listOpen = !listOpen;
			draw();
			element.querySelector('.oi-palette-item[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
		} else if (action === 'Add') add();
		else if (action === 'Remove') remove(picked);
		else if (action === 'All') {
			picked = new Set(list);
			draw();
		} else if (action === 'ClearRecent') {
			forgetRecent();
			draw();
		} else if (action === 'Gradient' && option?.gradient) {
			const gradient = option.gradient;
			close();
			gradient.open();
		} else if (action === 'New') {
			choose(access.add(t('My palette'), []));
			renaming = !managing;
			draw();
		} else if (action === 'Keep' && kept) {
			const name = access.add(kept.name, list);
			listOpen = false;
			context.extension<PopupMenu>(menuExtension)?.notify?.(tr`Kept as the palette “${name}”.`);
			draw();
		} else if (action === 'Rename') {
			renaming = true;
			listOpen = false;
			draw();
		} else if (action === 'Copy') choose(access.add(shown, list));
		else if (action === 'Delete') {
			const state = readPaletteState();
			const at = state.list.findIndex((each) => each.name === shown);
			const rest = state.list.filter((each) => each.name !== shown);
			access.change({ current: state.current === shown ? (rest[0]?.name ?? '') : state.current, list: rest });
			choose(own ? '' : (rest[Math.min(at, rest.length - 1)]?.name ?? ''));
		} else if (action === 'Import') importFile();
	};
	const onContext = (event: MouseEvent): void => {
		const chip = (event.target as Element).closest<HTMLElement>('.oi-palette-grid > [data-color]');
		if (!chip) return;
		event.preventDefault();
		startEdit(chip.dataset.color!);
	};
	const onChange = (event: Event): void => {
		const input = event.target as HTMLInputElement;
		if (!input.classList.contains('oi-palette-name')) return;
		renaming = false;
		const state = readPaletteState();
		const name = freeName(input.value, state.list.filter((each) => each.name !== shown));
		if (name === shown) return draw();
		const from = shown;
		shown = name;
		access.change({ current: state.current === from ? name : state.current, list: state.list.map((each) => (each.name === from ? { ...each, name } : each)) }, { from, to: name });
	};

	// a drag: the color (or all that are picked, when it is one of them) goes before the one pointed at. Held still on a touch
	// screen: Edit, the field changing it
	const startDrag = (event: PointerEvent, chip: HTMLElement): void => {
		const list = colorList();
		const color = chip.dataset.color!;
		let ghost: DragGhost | undefined;
		let before: string | undefined;
		const hold =
			event.pointerType === 'touch'
				? window.setTimeout(() => {
						stop();
						swallowClick = true;
						startEdit(color);
					}, 480)
				: 0;
		const moving = (): string[] => (managing && picked.has(color) ? list.filter((each) => picked.has(each)) : [color]);
		const chipList = (): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('.oi-palette-grid > [data-color]')];
		const move = (next: PointerEvent): void => {
			if (next.pointerId !== event.pointerId) return;
			if (!ghost) {
				if (Math.hypot(next.clientX - event.clientX, next.clientY - event.clientY) < 5) return;
				window.clearTimeout(hold);
				ghost = startDragGhost(chip, event.clientX, event.clientY);
				const held = new Set(moving());
				for (const each of chipList()) if (held.has(each.dataset.color ?? '')) each.dataset.dragging = '';
			}
			ghost.move(next.clientX, next.clientY);
			const target =
				chipList().find((each) => {
					const rect = each.getBoundingClientRect();
					return next.clientY < rect.bottom + 4 && next.clientX < rect.left + rect.width / 2 && next.clientY > rect.top - 4;
				}) ?? chipList().find((each) => each.getBoundingClientRect().top > next.clientY);
			for (const each of chipList()) each.toggleAttribute('data-drop', each === target);
			element.querySelector('.oi-palette-add')?.toggleAttribute('data-drop', !target);
			before = target?.dataset.color;
		};
		const stop = (): void => {
			window.clearTimeout(hold);
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
		};
		const end = (next: PointerEvent): void => {
			if (next.pointerId !== event.pointerId) return;
			stop();
			if (!ghost) return;
			swallowClick = true;
			setTimeout(() => (swallowClick = false));
			ghost.end(null);
			const held = moving();
			const rest = list.filter((each) => !held.includes(each));
			// (let go before one that is held itself: before the next one that isn't)
			const to = before === undefined ? undefined : list.slice(list.indexOf(before)).find((each) => !held.includes(each));
			const at = to === undefined ? rest.length : rest.indexOf(to);
			const result = [...rest.slice(0, at), ...held, ...rest.slice(at)];
			if (next.type !== 'pointercancel' && result.join() !== list.join()) write(result);
			else draw();
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
	};
	const onDown = (event: PointerEvent): void => {
		const chip = (event.target as Element).closest<HTMLElement>('.oi-palette-grid > [data-color]');
		if (chip && event.button === 0 && !(event.target as Element).closest('[data-take]')) startDrag(event, chip);
	};
	const onKey = (event: KeyboardEvent): void => {
		const typing = event.target instanceof HTMLInputElement;
		const chip = (event.target as Element).closest?.<HTMLElement>('.oi-palette-grid > [data-color]');
		if (!typing && managing && (event.key === 'Delete' || event.key === 'Backspace')) remove(picked);
		else if (!typing && !managing && chip && (event.key === 'Delete' || event.key === 'Backspace')) remove(new Set([chip.dataset.color!]));
		else if (!typing && chip && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) startEdit(chip.dataset.color!);
		else if (typing && event.key === 'Enter' && (event.target as HTMLElement).classList.contains('oi-palette-name')) (event.target as HTMLElement).blur();
		else if (!typing && managing && (event.ctrlKey || event.metaKey) && event.code === 'KeyA') {
			picked = new Set(colorList());
			draw();
		} else return;
		event.preventDefault();
		event.stopPropagation();
	};
	// another theme, or the theme's colors changed: its own are drawn again
	let frame = 0;
	const redraw = (): void => {
		if (frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			// (not while a name or a code is typed in it)
			if (element.isConnected && !(document.activeElement instanceof HTMLInputElement && element.contains(document.activeElement))) draw();
		});
	};
	const themeWatch = typeof MutationObserver === 'function' && !kept ? new MutationObserver(redraw) : undefined;
	themeWatch?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-oi-theme', 'data-oi-mode', 'style', 'class'] });
	if (themeWatch) themeWatch.observe(document.head, { childList: true, subtree: true, characterData: true });
	element.addEventListener('click', onClick);
	element.addEventListener('contextmenu', onContext);
	element.addEventListener('change', onChange);
	element.addEventListener('pointerdown', onDown);
	element.addEventListener('keydown', onKey);
	document.addEventListener(paletteChangeEvent, draw);
	draw();
	return {
		back() {
			if (renaming || listOpen) {
				renaming = listOpen = false;
				draw();
				return true;
			}
			if (changing !== undefined || editing || (managing && picked.size > 0)) {
				// (a step at a time: the color changed, then Edit, then what was picked)
				if (changing !== undefined) changing = undefined;
				else if (editing) editing = false;
				else picked = new Set();
				draw();
				return true;
			}
			return false;
		},
		refresh: draw,
		destroy() {
			themeWatch?.disconnect();
			cancelAnimationFrame(frame);
			document.removeEventListener(paletteChangeEvent, draw);
			element.removeEventListener('click', onClick);
			element.removeEventListener('contextmenu', onContext);
			element.removeEventListener('change', onChange);
			element.removeEventListener('pointerdown', onDown);
			element.removeEventListener('keydown', onKey);
		},
	};
}

let closeNow: (() => void) | undefined;

/** The panel beside a point on screen, choosing a color for something; one at a time. */
export function openPicker(context: Pick<HostContext, 'extension'>, access: OwnAccess, option: PickOption): void {
	closeNow?.();
	const element = document.createElement('div');
	element.tabIndex = -1;
	element.setAttribute('role', 'dialog');
	element.setAttribute('aria-label', option.title ?? t('Color'));
	element.dataset.oiToolUi = '';
	element.dataset.oiKeepEditor = '';
	document.body.append(element);
	let above = false;
	// next to the point, kept inside the window: under it where it fits, else over it (and growing upward from there)
	const place = (): void => {
		const box = element.getBoundingClientRect();
		// (less of the window is seen while a phone's keyboard is up)
		const seen = Number.parseFloat(document.documentElement.style.getPropertyValue('--oi-view-height')) || innerHeight;
		above ||= option.y + box.height + 8 > seen && option.y > seen / 2;
		element.style.left = `${Math.max(8, Math.min(option.x, innerWidth - box.width - 8))}px`;
		element.style.top = `${above ? Math.max(8, option.y - box.height - 8) : Math.max(8, Math.min(option.y, seen - box.height - 8))}px`;
	};
	element.addEventListener('oi-palette-drawn', () => requestAnimationFrame(place));
	const panel = mountPanel(element, context, access, option, close);
	place();
	const onKey = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			if (!panel.back()) close();
		}
	};
	// (Ctrl+Z is the app's; every other key typed here stays here)
	element.addEventListener('keydown', (event) => void (!event.ctrlKey && !event.metaKey && event.stopPropagation()));
	const onDown = (event: PointerEvent): void => {
		if (!element.contains(event.target as Node)) close();
	};
	document.addEventListener('keydown', onKey, true);
	// after this click: the press that opened it must not close it
	const timer = window.setTimeout(() => document.addEventListener('pointerdown', onDown, true));
	function close(): void {
		if (closeNow !== close) return;
		closeNow = undefined;
		window.clearTimeout(timer);
		document.removeEventListener('keydown', onKey, true);
		document.removeEventListener('pointerdown', onDown, true);
		panel.destroy();
		element.remove();
	}
	closeNow = close;
	// (the focus stays where text is being colored)
	const active = document.activeElement as HTMLElement | null;
	if (!active || !(active.isContentEditable || active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement)) (element.querySelector<HTMLElement>('.oi-palette-swatch[aria-pressed="true"]') ?? element).focus({ preventScroll: true });
}

export function closePicker(): void {
	closeNow?.();
}
