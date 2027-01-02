// The gradient picker: colors along a line, for what is colored by how much (a vector field's arrows
// by their strength), weakest on the left, strongest on the right. It works on what it colors as you
// go: each change shows at once (`onChange`), Done keeps it, Esc puts back what was there, and
// Undo and Redo (Ctrl+Z, Ctrl+Shift+Z, or your keys for them) step through the changes made while it is open.
// It looks as the color panel does, in one window:
//   the bar     the gradient (a click on it adds a color there), Reverse beside it
//   the colors  under the bar, each at its place: drag one along (its place shows in %), click one and the
//               color field under them changes it (its code; the square, ring, or wheel opened as in the
//               panel), or type its place; Remove takes it away (two stay)
//   gradients   ready ones, each going one way from dark to light or around a middle, then yours (saved
//               with +, or imported: GIMP .ggr, SVG, CSS linear-gradient, or hex codes)
// Any module asks for it through the `GradientPicker` extension, as for one color through `ColorPicker`.

import { createColorField, readColor } from './field';
import { readJson, writeJson } from './storage';
import { themeColorList } from './state';
import { downMark, openKey, paletteStyle, plusMark } from './style';
import { type GradientPicker, type GradientStop, type HotkeyLookup, escapeHtml, gradientCssText, gradientListOfCss, installStyle, normalizeHex, readGradient, t, themeTokenOf, tr, writeGradient, type ThemeDefinition } from '@octaether/core-sdk';

const reverseMark = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.500 5.500h10M10 3l2.500 2.500L10 8M13.500 10.500h-10M6 8l-2.500 2.500L6 13"/></svg>';

export const gradientStyle = `
.oi-gradient { width: 304px; }
.oi-gradient-top { display: flex; align-items: center; gap: 6px; }
.oi-gradient-bar { position: relative; flex: 1; height: 28px; border-radius: var(--oi-radius-control, 6px); box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent); cursor: copy; }
.oi-gradient-end { display: flex; justify-content: space-between; margin: 0 34px -6px 0; font-size: 11px; color: var(--oi-color-text-muted, #777); }
.oi-gradient-track { position: relative; height: 46px; margin: -6px 45px 0 11px; }
.oi-gradient-stop { position: absolute; top: 6px; display: flex; flex-direction: column; align-items: center; transform: translateX(-50%); touch-action: none; }
.oi-gradient-stop::before { content: ''; width: 0; height: 0; margin-bottom: 1px; border: 5px solid transparent; border-top: 0; border-bottom: 6px solid var(--oi-color-text-muted, #777); }
.oi-gradient-stop[aria-current="true"]::before { border-bottom-color: var(--oi-color-text, #222); }
.oi-gradient-stop .oi-palette-swatch { width: 22px; height: 22px; cursor: grab; }
.oi-gradient-stop[aria-current="true"] .oi-palette-swatch { box-shadow: 0 0 0 2px var(--oi-color-background, #fff), 0 0 0 3.5px var(--oi-color-text, #222); }
.oi-gradient-stop.oi-gradient-moving .oi-palette-swatch { cursor: grabbing; transform: scale(1.12); }
.oi-gradient-pct { position: absolute; top: 34px; font-size: 10.5px; line-height: 1; color: var(--oi-color-text-muted, #777); white-space: nowrap; font-variant-numeric: tabular-nums; opacity: 0; pointer-events: none; }
.oi-gradient-stop:hover .oi-gradient-pct, .oi-gradient-stop[aria-current="true"] .oi-gradient-pct, .oi-gradient-moving .oi-gradient-pct { opacity: 1; }
.oi-gradient-moving .oi-gradient-pct { color: var(--oi-color-text, #222); font-weight: 600; }
.oi-gradient-place { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--oi-color-text-muted, #777); }
.oi-gradient-place input { width: 54px; height: 24px; padding: 0 6px; box-sizing: border-box; font: inherit; color: var(--oi-color-text, #222); background: var(--oi-color-surface1, #f4f4f4); border: 1px solid var(--oi-color-border, #ccc); border-radius: var(--oi-radius-control, 6px); text-align: right; }
.oi-gradient-place .oi-palette-link { margin-inline-start: auto; }
.oi-gradient-list { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.oi-gradient-save { display: grid; place-items: center; width: 100%; height: 18px; padding: 0; border: 1px dashed var(--oi-color-border, #ccc); border-radius: var(--oi-radius-highlight, 6px); background: none; color: var(--oi-color-text-muted, #777); }
.oi-gradient-save:hover { color: var(--oi-color-accent, #b5452c); border-color: var(--oi-color-accent, #b5452c); }
.oi-gradient-item { position: relative; }
.oi-gradient-item > button:first-child:not(.oi-gradient-save) { width: 100%; height: 18px; padding: 0; border: 0; box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent); border-radius: var(--oi-radius-highlight, 6px); cursor: pointer; }
.oi-gradient-item > button:first-child:hover { transform: scale(1.04); }
.oi-gradient-forget { position: absolute; top: -6px; right: -6px; width: 14px; height: 14px; display: grid; place-items: center; padding: 0; font-size: 9px; line-height: 1; color: var(--oi-color-background, #fff); background: var(--oi-color-text, #222); border: 0; border-radius: 50%; corner-shape: round; cursor: pointer; opacity: 0; }
.oi-gradient-item:hover .oi-gradient-forget, .oi-gradient-forget:focus-visible { opacity: 1; }
@media (hover: none) { .oi-gradient-forget { width: 22px; height: 22px; opacity: 1; } }
.oi-gradient-foot { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.oi-gradient-foot > .oi-palette-use { margin-inline-start: auto; order: 1; }
`;

/** Ready gradients, from weak to strong: each from dark to light all along, or (the last two) around a light middle; none muddy halfway. */
const readyList: readonly { name: string; stopList: readonly string[] }[] = [
	{ name: 'Viridis', stopList: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'] },
	{ name: 'Magma', stopList: ['#000004', '#51127c', '#b63679', '#fb8861', '#fcfdbf'] },
	{ name: 'Plasma', stopList: ['#0d0887', '#7e03a8', '#cc4778', '#f89540', '#f0f921'] },
	{ name: 'Muted to accent', stopList: ['TextMuted', 'Accent'] },
	{ name: 'Ice to fire', stopList: ['#2c7bb6', '#abd9e9', '#ffffbf', '#fdae61', '#d7191c'] },
	{ name: 'Blue, white, red', stopList: ['#3b4cc0', '#dddddd', '#b40426'] },
];

const maxStop = 8;
const storageName = 'OctaetherInk.Gradient';

export interface SavedGradient {
	name: string;
	stopList: string[];
}

/** Your gradients, kept in this browser (as palettes are). */
export function readSavedGradient(): SavedGradient[] {
	try {
		const data = readJson<unknown>(storageName, []);
		return Array.isArray(data) ? data.filter((item): item is SavedGradient => typeof item?.name === 'string' && Array.isArray(item.stopList) && item.stopList.length >= 2).map((item) => ({ name: item.name, stopList: item.stopList.map(String) })) : [];
	} catch {
		return [];
	}
}

/** Sent on the document when your gradients changed (saved, imported, named, deleted). */
const gradientChangeEvent = 'oi-gradient-change';

function writeSavedGradient(list: readonly SavedGradient[]): void {
	// a private window keeps nothing: the gradient still works now
	writeJson(storageName, list);
	document.dispatchEvent(new CustomEvent(gradientChangeEvent));
}

/** A name not one of yours yet: `My gradient`, `My gradient 2`… */
function freeGradientName(name: string, list: readonly SavedGradient[]): string {
	let free = name.trim() || t('My gradient');
	for (let number = 2; list.some((item) => item.name === free); number++) free = `${name.trim() || t('My gradient')} ${number}`;
	return free;
}

/** Gradients from a file chosen now, kept as yours; `done` gets what was found (nothing found: it says so). */
function importGradient(done: (found: SavedGradient[]) => void): void {
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = '.ggr,.svg,.css,.txt,.json,.hex,text/*,image/svg+xml';
	input.addEventListener('change', async () => {
		const file = input.files?.[0];
		if (!file) return;
		const found = readGradientFile(file.name, await file.text());
		if (found.length === 0) {
			window.alert(tr`No gradient found in ${file.name}.`);
			return;
		}
		const list = readSavedGradient();
		for (const item of found) list.push({ name: freeGradientName(item.name, list), stopList: item.stopList });
		writeSavedGradient(list);
		done(found);
	});
	input.click();
}

const hex = (value: number): string =>
	Math.round(Math.max(0, Math.min(1, value)) * 255)
		.toString(16)
		.padStart(2, '0');

/**
 * The gradients in a file: GIMP's .ggr, SVG `<linearGradient>`s, CSS `linear-gradient(…)`s, or text
 * with hex codes (a line with two or more is a gradient; one per line, the file is one).
 */
export function readGradientFile(fileName: string, text: string): SavedGradient[] {
	const base = fileName.replace(/\.[^.]+$/, '') || t('Imported');
	const list: SavedGradient[] = [];
	if (/^GIMP Gradient/.test(text.trim())) {
		const lineList = text.split(/\r?\n/).map((line) => line.trim());
		const name = /^Name:\s*(.+)$/m.exec(text)?.[1]?.trim() || base;
		const stopList: GradientStop[] = [];
		for (const line of lineList) {
			const value = line.split(/\s+/).map(Number);
			if (value.length < 11 || value.some((item, index) => index < 11 && !Number.isFinite(item))) continue;
			const [left, , right, r0, g0, b0, , r1, g1, b1] = value as [number, number, number, number, number, number, number, number, number, number];
			const first = { color: `#${hex(r0)}${hex(g0)}${hex(b0)}`, at: left };
			const last = stopList.at(-1);
			if (!last || last.color !== first.color || Math.abs(last.at - first.at) > 1e-6) stopList.push(first);
			stopList.push({ color: `#${hex(r1)}${hex(g1)}${hex(b1)}`, at: right });
		}
		if (stopList.length >= 2) list.push({ name, stopList: writeGradient(stopList.slice(0, maxStop)) });
		return list;
	}
	if (/<linearGradient/i.test(text)) {
		for (const match of text.matchAll(/<linearGradient\b([^>]*)>([\s\S]*?)<\/linearGradient>/gi)) {
			const id = /\bid="([^"]+)"/.exec(match[1]!)?.[1];
			const stopList: GradientStop[] = [];
			for (const stop of match[2]!.matchAll(/<stop\b([^>]*)\/?>/gi)) {
				const attribute = stop[1]!;
				const offset = /\boffset="([^"]+)"/.exec(attribute)?.[1] ?? '0';
				const color = /\bstop-color="([^"]+)"/.exec(attribute)?.[1] ?? /stop-color:\s*([^;"]+)/.exec(attribute)?.[1];
				if (!color) continue;
				stopList.push({ color: color.trim(), at: offset.endsWith('%') ? Number.parseFloat(offset) / 100 : Number.parseFloat(offset) });
			}
			if (stopList.length >= 2) list.push({ name: id || `${base} ${list.length + 1}`, stopList: writeGradient(stopList.slice(0, maxStop)) });
		}
		return list;
	}
	if (/linear-gradient\(/i.test(text)) {
		for (const match of text.matchAll(/linear-gradient\(((?:[^()]|\([^()]*\))*)\)/gi)) {
			const partList: string[] = [];
			let depth = 0;
			let part = '';
			for (const character of match[1]!) {
				if (character === '(') depth++;
				if (character === ')') depth--;
				if (character === ',' && depth === 0) {
					partList.push(part.trim());
					part = '';
				} else part += character;
			}
			partList.push(part.trim());
			const colorList = partList.filter((item) => !/^(?:to\s|-?[\d.]+(?:deg|turn|rad))/i.test(item)).map((item) => item.replace(/\s+/g, ' '));
			if (colorList.length >= 2) list.push({ name: `${base}${list.length ? ` ${list.length + 1}` : ''}`, stopList: writeGradient(readGradient(colorList).slice(0, maxStop)) });
		}
		return list;
	}
	const lineList = text.split(/\r?\n/).map((line) => line.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) ?? []);
	const many = lineList.filter((line) => line.length >= 2);
	if (many.length > 0) many.forEach((line, index) => list.push({ name: many.length > 1 ? `${base} ${index + 1}` : base, stopList: line.slice(0, maxStop) }));
	else {
		const all = lineList.flat();
		if (all.length >= 2) list.push({ name: base, stopList: all.slice(0, maxStop) });
	}
	return list;
}

/** A theme color's name as its variable (`Accent`); anything else is a CSS color already. */
const cssOf = (color: string): string => {
	const theme = themeColorList.find((item) => item.name === color);
	return theme ? `var(${theme.variable})` : color;
};

/** Every theme's own gradient (`Color.Gradient`), named after it: one the same as its base theme's is left out. */
export function themeGradientList(themeList: readonly ThemeDefinition[]): SavedGradient[] {
	return themeList.flatMap((theme) => {
		const css = themeTokenOf(themeList, theme.name, 'Color.Gradient');
		if (!css || (theme.base && themeTokenOf(themeList, theme.base, 'Color.Gradient') === css)) return [];
		const stopList = gradientListOfCss(css);
		return stopList && stopList.length >= 2 ? [{ name: theme.name, stopList }] : [];
	});
}

/** `themes`: every theme's gradient, offered first. */
export function createGradientPicker(hotkey?: () => HotkeyLookup | undefined, themes: () => SavedGradient[] = () => []): GradientPicker {
	let element: HTMLElement | undefined;
	let cleanup: (() => void) | undefined;
	const close = (): void => {
		cleanup?.();
		cleanup = undefined;
		element?.remove();
		element = undefined;
	};
	const open: GradientPicker['open'] = (option) => {
		close();
		installStyle('oi-palette', paletteStyle);
		installStyle('oi-gradient', gradientStyle);
		const original = option.current && option.current.length >= 2 ? [...option.current] : undefined;
		let stopList: GradientStop[] = readGradient(original ?? readyList[0]!.stopList);
		let selected = 0;
		let changed = false;
		const past: GradientStop[][] = [];
		const future: GradientStop[][] = [];
		const copy = (list: readonly GradientStop[]): GradientStop[] => list.map((stop) => ({ ...stop }));
		const menu = document.createElement('div');
		menu.className = 'oi-palette oi-gradient';
		menu.setAttribute('role', 'dialog');
		menu.setAttribute('aria-label', option.title ?? t('Gradient'));
		document.body.append(menu);
		element = menu;
		const percent = (at: number): string => `${Math.round(at * 100)}%`;
		/** A stop's color as a hex code (a theme color, or a color's name, as it is drawn now). */
		const hexOf = (color: string): string => {
			const hex = normalizeHex(color);
			if (hex) return hex;
			const probe = document.createElement('span');
			probe.style.color = cssOf(color);
			menu.append(probe);
			const drawn = getComputedStyle(probe).color;
			probe.remove();
			return readColor(drawn) ?? readColor(color) ?? '#888888';
		};

		// the chosen color's own field, in place (the square, ring, or wheel folded as the color panel has it): it changes as it goes, one step of Ctrl+Z when let go
		let before: GradientStop[] | undefined;
		const field = createColorField(
			hexOf(stopList[0]!.color),
			(hex) => {
				const stop = stopList[selected];
				if (!stop) return;
				before ??= copy(stopList);
				stop.color = hex;
				paint();
			},
			(hex) => {
				const stop = stopList[selected];
				if (!stop) return;
				const from = before ?? copy(stopList);
				before = undefined;
				if (from[selected]?.color === hex) return;
				stop.color = hex;
				past.push(from);
				future.length = 0;
				changed = true;
				draw();
				show();
			},
		);
		let fieldOpen = readJson<boolean>(openKey, false) === true;
		const more = document.createElement('button');
		more.type = 'button';
		more.className = 'oi-palette-more';
		more.title = t('Square, ring, or wheel');
		more.setAttribute('aria-label', t('Square, ring, or wheel'));
		more.innerHTML = downMark;
		field.row.append(more);

		const tileHtml = (list: readonly { name: string; stopList: readonly string[] }[], kind: 'theme' | 'ready' | 'mine'): string =>
			list
				.map((item, index) => {
					const title = kind === 'ready' ? t(item.name) : item.name;
					return `<span class="oi-gradient-item"><button type="button" data-${kind}="${index}" style="background: ${escapeHtml(gradientCssText(readGradient(item.stopList), cssOf))}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"></button>${kind === 'mine' ? `<button type="button" class="oi-gradient-forget" data-forget="${index}" title="${escapeHtml(t('Remove'))}" aria-label="${escapeHtml(tr`Remove ${item.name}`)}">×</button>` : ''}</span>`;
				})
				.join('');

		const draw = (): void => {
			const current = stopList[selected];
			const focus = document.activeElement instanceof HTMLInputElement && menu.contains(document.activeElement) ? document.activeElement.dataset.field : undefined;
			menu.innerHTML =
				`<div class="oi-palette-head"><span class="oi-palette-title">${escapeHtml(option.title ?? t('Gradient'))}</span></div>` +
				// the gradient (weak to strong over it), its colors under it (drag one, click one to change it), and Reverse beside it
				`<div class="oi-gradient-end"><span>${escapeHtml(option.lowTitle ?? t('Low'))}</span><span>${escapeHtml(option.highTitle ?? t('High'))}</span></div>` +
				`<div class="oi-gradient-top"><div class="oi-gradient-bar" data-bar style="background: ${escapeHtml(gradientCssText(stopList, cssOf))}" title="${escapeHtml(stopList.length < maxStop ? t('Click to add a color here') : '')}"></div>` +
				`<button type="button" class="oi-palette-more" data-action="Reverse" title="${escapeHtml(t('Reverse: strong colors become weak ones'))}" aria-label="${escapeHtml(t('Reverse'))}">${reverseMark}</button></div>` +
				`<div class="oi-gradient-track">${stopList
					.map(
						(stop, index) =>
							`<span class="oi-gradient-stop" data-handle="${index}" style="left: ${(stop.at * 100).toFixed(2)}%"${index === selected ? ' aria-current="true"' : ''}><button type="button" class="oi-palette-swatch" data-stop="${index}" style="--swatch: ${escapeHtml(cssOf(stop.color))}" title="${escapeHtml(tr`${stop.color} at ${percent(stop.at)}. Drag to move it, click to change it`)}" aria-label="${escapeHtml(tr`Color ${index + 1}: ${stop.color} at ${percent(stop.at)}`)}"></button><span class="oi-gradient-pct">${percent(stop.at)}</span></span>`,
					)
					.join('')}</div>` +
				(current
					? `<div class="oi-gradient-place"><span>${escapeHtml(tr`Color ${selected + 1} at`)}</span><input type="number" min="0" max="100" step="1" data-field="place" value="${Math.round(current.at * 100)}" aria-label="${escapeHtml(t('Its place, in percent'))}"><span>%</span>${stopList.length > 2 ? `<button type="button" class="oi-palette-link" data-action="RemoveStop">${escapeHtml(t('Remove'))}</button>` : ''}</div>`
					: '') +
				'<div data-color-field></div>' +
				// ready ones, then yours (+ keeps this one), from a file too
				`<div><div class="oi-palette-label"><span>${escapeHtml(t('Gradients'))}</span><button type="button" class="oi-palette-link" data-action="Import" title="${escapeHtml(t('Gradients from a file: GIMP .ggr, SVG, CSS linear-gradient, or hex codes'))}">${escapeHtml(t('Import'))}</button></div>` +
				`<div class="oi-gradient-list">${tileHtml(themes(), 'theme')}${tileHtml(readyList, 'ready')}${tileHtml(readSavedGradient(), 'mine')}<span class="oi-gradient-item"><button type="button" class="oi-gradient-save" data-action="Save" title="${escapeHtml(t('Keep this gradient to use again'))}" aria-label="${escapeHtml(t('Save'))}">${plusMark}</button></span></div></div>` +
				// Done last, at the end; before it one color instead (the color picker in its place, as the color picker's Gradient opens this one) and none of its own
				`<div class="oi-gradient-foot"><button type="button" class="oi-palette-use" data-action="Done">${escapeHtml(t('Done'))}</button>` +
				(option.color ? `<button type="button" class="oi-palette-link" data-action="OneColor">${escapeHtml(option.color.title ?? t('One color'))}</button>` : '') +
				(option.none !== false && (option.noneTitle !== undefined || !option.color) ? `<button type="button" class="oi-palette-link" data-action="None">${escapeHtml(option.noneTitle ?? t('No gradient'))}</button>` : '') +
				'</div>';
			menu.querySelector('[data-color-field]')!.replaceWith(field.element);
			if (current && !before) field.set(hexOf(current.color));
			menu.toggleAttribute('data-folded', !fieldOpen);
			more.setAttribute('aria-expanded', String(fieldOpen));
			if (focus) menu.querySelector<HTMLInputElement>(`[data-field="${focus}"]`)?.focus();
		};
		/** The bar and the colors under it as they are now, the rest left (the field is being dragged). */
		const paint = (): void => {
			menu.querySelector<HTMLElement>('[data-bar]')?.style.setProperty('background', gradientCssText(stopList, cssOf));
			stopList.forEach((stop, index) => menu.querySelector<HTMLElement>(`.oi-gradient-track [data-stop="${index}"]`)?.style.setProperty('--swatch', cssOf(stop.color)));
			show();
		};

		/** What it colors shows the gradient as it is now. */
		const show = (): void => {
			option.onChange?.(writeGradient(stopList));
		};
		/** A change: kept for Ctrl+Z, shown at once. `keepPast`: part of a change already kept (a drag). */
		const change = (next: GradientStop[], keepPast = false): void => {
			if (!keepPast) {
				past.push(copy(stopList));
				future.length = 0;
			}
			changed = true;
			const chosen = next[selected];
			stopList = next.sort((left, right) => left.at - right.at);
			selected = chosen ? stopList.indexOf(chosen) : Math.min(selected, stopList.length - 1);
			draw();
			show();
		};
		const step = (back: boolean): void => {
			const from = back ? past : future;
			const to = back ? future : past;
			const state = from.pop();
			if (!state) return;
			to.push(copy(stopList));
			stopList = state;
			selected = Math.min(selected, stopList.length - 1);
			changed = true;
			draw();
			show();
		};
		const finish = (list: string[] | undefined): void => {
			close();
			option.onPick(list);
		};
		// (the first one found is the gradient now)
		const importFile = (): void => importGradient((found) => element === menu && change(readGradient(found[0]!.stopList)));

		menu.addEventListener('click', (event) => {
			const target = event.target as Element;
			const stop = target.closest<HTMLElement>('[data-stop]');
			if (stop) {
				if (stop.dataset.dragged === 'true') return;
				// chosen: the field below changes it (opened, as it is what changes it)
				selected = Number(stop.dataset.stop);
				draw();
				return;
			}
			if (target === more || more.contains(target)) {
				fieldOpen = !fieldOpen;
				writeJson(openKey, fieldOpen);
				draw();
				return;
			}
			const bar = target.closest<HTMLElement>('[data-bar]');
			if (bar && stopList.length < maxStop) {
				// a new color where the bar was clicked, as the gradient is there, chosen to change
				const box = bar.getBoundingClientRect();
				const at = Math.max(0, Math.min(1, ((event as MouseEvent).clientX - box.left) / box.width));
				const left = [...stopList].reverse().find((item) => item.at <= at) ?? stopList[0]!;
				const added = { color: left.color, at };
				selected = -1;
				change([...copy(stopList), added]);
				selected = stopList.findIndex((item) => item.at === at && item.color === left.color);
				draw();
				return;
			}
			const ready = target.closest<HTMLElement>('[data-ready], [data-theme]');
			if (ready) {
				selected = 0;
				const from = ready.dataset.ready !== undefined ? readyList[Number(ready.dataset.ready)] : themes()[Number(ready.dataset.theme)];
				if (from) change(readGradient(from.stopList));
				return;
			}
			const forget = target.closest<HTMLElement>('[data-forget]');
			if (forget) {
				writeSavedGradient(readSavedGradient().filter((_, index) => index !== Number(forget.dataset.forget)));
				draw();
				return;
			}
			const mine = target.closest<HTMLElement>('[data-mine]');
			if (mine) {
				const item = readSavedGradient()[Number(mine.dataset.mine)];
				if (item) {
					selected = 0;
					change(readGradient(item.stopList));
				}
				return;
			}
			const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
			if (action === 'Reverse') change(copy(stopList).map((item) => ({ color: item.color, at: 1 - item.at })));
			else if (action === 'RemoveStop' && stopList.length > 2) {
				const next = copy(stopList).filter((_, index) => index !== selected);
				selected = Math.max(0, selected - 1);
				change(next);
			} else if (action === 'Save') {
				const list = readSavedGradient();
				writeSavedGradient([...list, { name: freeGradientName(t('My gradient'), list), stopList: writeGradient(stopList) }]);
				draw();
			} else if (action === 'Import') importFile();
			else if (action === 'Done') finish(writeGradient(stopList));
			else if (action === 'None') finish(undefined);
			else if (action === 'OneColor' && option.color) {
				const one = option.color;
				// what was changed stays shown until a color is picked there (Esc there leaves it as it was before)
				close();
				one.open();
			}
		});
		menu.addEventListener('change', (event) => {
			const input = event.target as HTMLInputElement;
			if (input.dataset.field !== 'place' || !stopList[selected]) return;
			const value = Number(input.value);
			if (!Number.isFinite(value)) return;
			const next = copy(stopList);
			next[selected]!.at = Math.max(0, Math.min(100, value)) / 100;
			const chosen = next[selected];
			change(next);
			selected = stopList.findIndex((item) => item.at === chosen!.at && item.color === chosen!.color);
			draw();
		});
		// a color dragged along the track: anywhere from 0% to 100%, its place showing as it goes
		menu.addEventListener('pointerdown', (event) => {
			const handle = (event.target as Element).closest<HTMLElement>('[data-handle]');
			if (!handle || event.button !== 0) return;
			const index = Number(handle.dataset.handle);
			const dragged = stopList[index]!;
			const startX = event.clientX;
			let moved = false;
			const onMove = (moveEvent: PointerEvent): void => {
				if (!moved && Math.abs(moveEvent.clientX - startX) < 3) return;
				// the track as drawn now (each move draws it again)
				const box = menu.querySelector<HTMLElement>('.oi-gradient-track')!.getBoundingClientRect();
				const at = Math.round(Math.max(0, Math.min(1, (moveEvent.clientX - box.left) / box.width)) * 1000) / 1000;
				const next = copy(stopList);
				const place = stopList.indexOf(dragged);
				next[place]!.at = at;
				selected = place;
				// the first move is kept for Ctrl+Z; the rest are part of it
				change(next, moved);
				moved = true;
				const now = menu.querySelector<HTMLElement>(`[data-handle="${selected}"]`);
				now?.classList.add('oi-gradient-moving');
				// the same stop, followed across a redraw
				Object.assign(dragged, stopList[selected]);
				stopList[selected] = dragged;
			};
			const onUp = (): void => {
				window.removeEventListener('pointermove', onMove);
				window.removeEventListener('pointerup', onUp);
				if (!moved) return;
				menu.querySelector<HTMLElement>('.oi-gradient-moving')?.classList.remove('oi-gradient-moving');
				// the click after a drag isn't a click on the color
				const swatch = menu.querySelector<HTMLElement>(`[data-handle="${selected}"] [data-stop]`);
				if (swatch) swatch.dataset.dragged = 'true';
			};
			window.addEventListener('pointermove', onMove);
			window.addEventListener('pointerup', onUp);
		});
		draw();
		// beside the point, kept inside the window as it grows (the field opened)
		const place = (): void => {
			const box = menu.getBoundingClientRect();
			menu.style.left = `${Math.max(8, Math.min(option.x, window.innerWidth - box.width - 8))}px`;
			menu.style.top = `${option.y + box.height + 8 <= window.innerHeight ? option.y : Math.max(8, Math.min(option.y, window.innerHeight - box.height - 8))}px`;
		};
		place();
		const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : undefined;
		resize?.observe(menu);
		const onKey = (event: KeyboardEvent): void => {
			const target = event.target as HTMLElement;
			const typing = target.isContentEditable || (target instanceof HTMLInputElement && target.type !== 'number') || target instanceof HTMLTextAreaElement;
			// Undo / Redo (your keys for them in Setting → Hotkey): the changes made in it, one by one (not while typing elsewhere)
			const lookup = hotkey?.();
			const command = lookup ? lookup.commandFor(event, 'GlobalUndo') : (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'z' ? (event.shiftKey ? 'Edit.Redo' : 'Edit.Undo') : undefined;
			if ((command === 'Edit.Undo' || command === 'Edit.Redo') && !(typing && !menu.contains(target))) {
				event.preventDefault();
				event.stopPropagation();
				step(command === 'Edit.Undo');
				return;
			}
			// Esc puts back what was there
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			close();
			if (changed) option.onChange?.(original ? [...original] : undefined);
		};
		const onDown = (event: PointerEvent): void => {
			// outside: what was changed is kept, as Done
			if (!element || element.contains(event.target as Node)) return;
			if (changed) finish(writeGradient(stopList));
			else close();
		};
		document.addEventListener('keydown', onKey, true);
		const timer = window.setTimeout(() => document.addEventListener('pointerdown', onDown, true));
		cleanup = () => {
			window.clearTimeout(timer);
			resize?.disconnect();
			document.removeEventListener('keydown', onKey, true);
			document.removeEventListener('pointerdown', onDown, true);
		};
	};
	return { open, close };
}

const listStyle = `
.oi-gradient-own { display: grid; gap: 9px; }
.oi-gradient-row { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(0, 14em) auto; align-items: center; gap: 8px; }
.oi-gradient-edit { height: 22px; padding: 0; border: 0; border-radius: var(--oi-radius-highlight, 6px); box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 18%, transparent); cursor: pointer; }
.oi-gradient-edit:hover { box-shadow: inset 0 0 0 1px var(--oi-color-accent, #b5452c); }
.oi-gradient-own .oi-gradient-list { grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); }
@media (max-width: 640px) { .oi-gradient-own .oi-gradient-list { gap: 8px; } .oi-gradient-own .oi-gradient-item > button:first-child:not(.oi-gradient-save) { height: 30px; } }
.oi-gradient-own .oi-palette-name { font-weight: 400; }
`;

/**
 * Setting → Plugin → Palette → Gradients: yours, each a row (a click on it changes it in the gradient picker, its name typed,
 * × deletes it), New and Import; then the theme's and the ready ones, a click keeping a copy as yours to change.
 */
export function mountGradientList(element: HTMLElement, picker: () => GradientPicker | undefined, themes: () => SavedGradient[] = () => []): () => void {
	installStyle('oi-palette', paletteStyle);
	installStyle('oi-gradient', gradientStyle);
	installStyle('oi-gradient-own', listStyle);
	element.classList.add('oi-palette', 'oi-palette-inline', 'oi-gradient-own');
	const tile = (data: string, title: string, stopList: readonly string[]): string =>
		`<span class="oi-gradient-item"><button type="button" ${data} style="background: ${escapeHtml(gradientCssText(readGradient(stopList), cssOf))}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}"></button></span>`;
	const draw = (): void => {
		const list = readSavedGradient();
		element.innerHTML =
			`<div class="oi-palette-label"><span>${escapeHtml(t('Yours'))}</span><button type="button" class="oi-palette-link" data-action="New">${escapeHtml(t('New'))}</button><button type="button" class="oi-palette-link" data-action="Import" title="${escapeHtml(t('Gradients from a file: GIMP .ggr, SVG, CSS linear-gradient, or hex codes'))}">${escapeHtml(t('Import'))}</button></div>` +
			(list.length > 0
				? list
						.map(
							(item, index) =>
								`<div class="oi-gradient-row"><button type="button" class="oi-gradient-edit" data-edit="${index}" style="background: ${escapeHtml(gradientCssText(readGradient(item.stopList), cssOf))}" title="${escapeHtml(t('Click to change it'))}" aria-label="${escapeHtml(tr`Change ${item.name}`)}"></button>` +
								`<input class="oi-palette-name" data-rename="${index}" value="${escapeHtml(item.name)}" aria-label="${escapeHtml(t('Name'))}" spellcheck="false">` +
								`<button type="button" class="oi-palette-link danger" data-forget="${index}" aria-label="${escapeHtml(tr`Remove ${item.name}`)}">${escapeHtml(t('Delete'))}</button></div>`,
						)
						.join('')
				: `<p class="oi-palette-said">${escapeHtml(t('None yet: New, Import, or a ready one below kept as yours.'))}</p>`) +
			`<div class="oi-palette-label"><span>${escapeHtml(t('Ready: a click keeps a copy as yours'))}</span></div>` +
			`<div class="oi-gradient-list">${themes().map((item, index) => tile(`data-theme="${index}"`, item.name, item.stopList)).join('')}${readyList.map((item, index) => tile(`data-ready="${index}"`, t(item.name), item.stopList)).join('')}</div>`;
	};
	const add = (name: string, stopList: readonly string[]): void => {
		const list = readSavedGradient();
		writeSavedGradient([...list, { name: freeGradientName(name, list), stopList: [...stopList] }]);
	};
	const onClick = (event: MouseEvent): void => {
		const target = event.target as Element;
		const button = target.closest<HTMLElement>('button');
		if (!button) return;
		const data = button.dataset;
		const rect = button.getBoundingClientRect();
		if (data.edit !== undefined) {
			const index = Number(data.edit);
			const item = readSavedGradient()[index];
			if (!item) return;
			// changed in the picker, kept when it is done (Esc: as it was)
			picker()?.open({
				x: rect.left,
				y: rect.bottom + 6,
				title: item.name,
				current: item.stopList,
				none: false,
				onPick: (stopList) => {
					if (!stopList) return;
					const list = readSavedGradient();
					if (list[index]?.name === item.name) writeSavedGradient(list.map((each, at) => (at === index ? { ...each, stopList } : each)));
				},
			});
		} else if (data.action === 'New')
			picker()?.open({ x: rect.left, y: rect.bottom + 6, title: t('New gradient'), current: [...readyList[0]!.stopList], none: false, onPick: (stopList) => stopList && add(t('My gradient'), stopList) });
		else if (data.action === 'Import') importGradient(() => undefined);
		else if (data.forget !== undefined) writeSavedGradient(readSavedGradient().filter((_, index) => index !== Number(data.forget)));
		else if (data.ready !== undefined) {
			const ready = readyList[Number(data.ready)];
			if (ready) add(t(ready.name), ready.stopList);
		} else if (data.theme !== undefined) {
			const theme = themes()[Number(data.theme)];
			if (theme) add(theme.name, theme.stopList);
		}
	};
	const onChange = (event: Event): void => {
		const input = event.target as HTMLInputElement;
		if (input.dataset.rename === undefined) return;
		const index = Number(input.dataset.rename);
		const list = readSavedGradient();
		if (!list[index] || list[index].name === input.value.trim()) return draw();
		const name = freeGradientName(input.value, list.filter((_, at) => at !== index));
		writeSavedGradient(list.map((each, at) => (at === index ? { ...each, name } : each)));
	};
	const onKey = (event: KeyboardEvent): void => {
		if (event.key === 'Enter' && (event.target as HTMLElement).dataset.rename !== undefined) (event.target as HTMLElement).blur();
	};
	element.addEventListener('click', onClick);
	element.addEventListener('change', onChange);
	element.addEventListener('keydown', onKey);
	document.addEventListener(gradientChangeEvent, draw);
	draw();
	return () => {
		element.removeEventListener('click', onClick);
		element.removeEventListener('change', onChange);
		element.removeEventListener('keydown', onKey);
		document.removeEventListener(gradientChangeEvent, draw);
	};
}
