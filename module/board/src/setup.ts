// Page setup: one window in the middle of the screen for everything a Board's paper is, as Photoshop asks a new file's
// size. At the left its pages' size (the usual ones, each with its numbers, or any width and height, in mm, inches, or
// px), which way they stand, page after page or a roll, the file under them; at the right the paper itself: its pattern,
// its lines' spacing and color, its own color. A canvas and a writing area have the right side only. What is changed
// shows at once behind it (each change a step of Ctrl+Z); it is dragged aside by its name, and goes with Esc or a press
// beside it.

import { type HostContext, type MenuEntry, type PageAccess, type PageView, type PopupMenu, type VaultFile, escapeHtml, installStyle, lastingVault, menuExtension, pageExtension, readStoredJson, storageOf, t, tr, vaultFileExtension } from '@octaether/core-sdk';
import type { PropertyValue } from '@octaether/core-format';
import { barColor, swatchStyle } from './color';
import { togglePageList } from './page-list';
import { patternPicture } from './pattern';
import { type PageSize, backgroundOf, blankSizeOf, boardPropertyOf, isRoll, paperSize, setBoard, setRoll } from './paper';

const setupStyle = `
.oi-setup-back { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 0.08); }
.oi-setup { box-sizing: border-box; display: grid; grid-template-columns: 1fr 1fr; width: min(620px, 100%); max-height: calc(100vh - 32px); overflow-y: auto; background: var(--oi-color-background); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-window, 12px); box-shadow: 0 18px 50px rgb(0 0 0 / 0.24); color: var(--oi-color-text); font: 13px/1.35 var(--oi-font-ui, var(--oi-font-body)); outline: none; }
.oi-setup[data-one] { grid-template-columns: 1fr; width: min(330px, 100%); }
.oi-setup > header { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; padding: 12px 12px 10px 18px; cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none; }
.oi-setup > header h2 { margin: 0; font: 650 15px/1.2 var(--oi-font-body); }
.oi-setup > section { min-width: 0; padding: 2px 18px 18px; }
.oi-setup > section + section { border-inline-start: 1px solid var(--oi-color-border); }
.oi-setup h3 { margin: 14px 0 6px; font: 600 12px/1.2 var(--oi-font-body); color: var(--oi-color-text-muted); }
.oi-setup section > h3:first-child { margin-top: 0; }
.oi-setup button { font: inherit; color: inherit; cursor: pointer; }
.oi-setup :is(button, input):focus-visible { outline: 2px solid var(--oi-color-accent); outline-offset: -1px; }
.oi-setup-close { width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--oi-radius-control, 8px); background: none; font-size: 18px !important; line-height: 1 !important; }
.oi-setup-close:hover, .oi-setup-size:hover, .oi-setup-kind:hover { background: var(--oi-color-surface1, rgb(127 127 127 / 0.12)); }
.oi-setup-size { display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 10px; border: 0; border-radius: var(--oi-radius-control, 8px); background: none; text-align: start; }
.oi-setup-size > i { flex: none; display: grid; place-items: center; width: 20px; }
.oi-setup-size > i > span { display: block; border: 1.4px solid currentColor; border-radius: 1.5px; opacity: 0.7; }
.oi-setup-size > small { margin-inline-start: auto; font-size: 12px; color: var(--oi-color-text-muted); font-variant-numeric: tabular-nums; }
.oi-setup [aria-pressed="true"] { color: var(--oi-color-accent); }
.oi-setup-size[aria-pressed="true"], .oi-setup-kind[aria-pressed="true"], .oi-setup-group > button[aria-pressed="true"] { background: var(--oi-color-accent-soft, rgb(127 127 127 / 0.14)); }
.oi-setup-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.oi-setup-row + .oi-setup-row, .oi-setup-size + .oi-setup-row { margin-top: 10px; }
.oi-setup-row > label { flex: 1; }
.oi-setup-group { display: inline-flex; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 8px); overflow: hidden; }
.oi-setup-group > * + * { border-inline-start: 1px solid var(--oi-color-border) !important; }
.oi-setup-group > button { display: inline-flex; align-items: center; justify-content: center; min-width: 30px; height: 28px; padding: 0 9px; border: 0; background: none; }
.oi-setup-group > button:hover { background: var(--oi-color-surface1, rgb(127 127 127 / 0.12)); }
.oi-setup input { box-sizing: border-box; width: 62px; height: 30px; padding: 0 8px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 8px); background: none; color: inherit; font: inherit; font-variant-numeric: tabular-nums; -moz-appearance: textfield; }
.oi-setup-group > input { width: 46px; height: 28px; padding: 0; border: 0; border-radius: 0; text-align: center; }
.oi-setup input::-webkit-inner-spin-button, .oi-setup input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.oi-setup-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.oi-setup-kind { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 8px 2px 6px; border: 0; border-radius: var(--oi-radius-control, 8px); background: none; }
.oi-setup-kind svg { display: block; width: 46px; height: 58px; border-radius: 3px; background: var(--oi-color-page, var(--oi-color-background)); box-shadow: 0 0 0 1px var(--oi-color-border); color: color-mix(in srgb, var(--oi-color-text) 45%, transparent); }
.oi-setup-kind[aria-pressed="true"] svg { box-shadow: 0 0 0 1.5px var(--oi-color-accent); }
.oi-setup-kind span { font-size: 12px; }
.oi-setup-swatch { display: flex; flex-wrap: wrap; margin-inline-start: -6px; }
.oi-setup-swatch .oi-tool-color { display: contents; }
.oi-setup-swatch button { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--oi-radius-control, 8px); background: none; }
.oi-setup-swatch button:hover { background: var(--oi-color-surface1, rgb(127 127 127 / 0.12)); }
.oi-setup-swatch button[aria-pressed="true"] .oi-tool-swatch { box-shadow: 0 0 0 2px var(--oi-color-background), 0 0 0 3.5px var(--oi-color-accent); }
.oi-setup-file { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; height: 32px; padding: 0 10px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 8px); background: none; text-align: start; }
.oi-setup-file > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oi-setup-file:hover { border-color: var(--oi-color-accent); }
.oi-setup-link { height: 30px; padding: 0 8px; border: 0; background: none; color: var(--oi-color-accent) !important; }
.oi-setup-link:hover { text-decoration: underline; }
.oi-setup-note { margin: 8px 0 0; font-size: 12px; color: var(--oi-color-text-muted); }
@media (max-width: 600px) { .oi-setup { grid-template-columns: 1fr; } .oi-setup > section + section { border-inline-start: 0; padding-top: 0; } }
@media print { .oi-setup-back { display: none; } }
`;

/** The paper patterns, with a small page of each. */
const kindList: readonly { value: string; title: string; explain: string; picture: string }[] = [
	{ value: '', title: 'Blank', explain: 'Blank paper', picture: '' },
	{ value: 'Lined', title: 'Lined', explain: 'A rule for each line, to write on', picture: '<path d="M6 14h34M6 22h34M6 30h34M6 38h34M6 46h34"/>' },
	{ value: 'Grid', title: 'Grid', explain: 'Squares, for math and sketches', picture: '<path d="M8 0v58M16 0v58M24 0v58M32 0v58M40 0v58M0 8h46M0 16h46M0 24h46M0 32h46M0 40h46M0 48h46"/>' },
	{ value: 'Dotted', title: 'Dotted', explain: 'A dot where the squares would meet, a quiet guide', picture: Array.from({ length: 30 }, (_, index) => `<circle cx="${8 + (index % 5) * 8}" cy="${8 + Math.floor(index / 5) * 8}" r="0.9" fill="currentColor" stroke="none"/>`).join('') },
	{ value: 'Triangle', title: 'Triangle', explain: 'Equilateral triangles, for geometry and isometric drawings', picture: patternPicture('Triangle', 46, 58, 11.5) },
	{ value: 'TriangleDot', title: 'Triangle dot', explain: 'A dot at each corner of the triangles, for isometric drawings', picture: patternPicture('TriangleDot', 46, 58, 11.5) },
	{ value: 'Hexagon', title: 'Hexagon', explain: 'Hexagons side by side, as a honeycomb', picture: patternPicture('Hexagon', 46, 58, 15.4) },
	{ value: 'Cube', title: 'Cube', explain: 'Each hexagon three parallelograms, one shaded, so they stand as cubes', picture: patternPicture('Cube', 46, 58, 15.4) },
	{ value: 'Octahedron', title: 'Octahedron', explain: 'Octaether’s octahedra, side by side, filling the page', picture: patternPicture('Octahedron', 46, 58, 23) },
];

const paintList = ['', '#ffffff', '#fbf6e9', '#eef1f4', '#1f2125'] as const;
const sizeList = ['A4', 'A5', 'Letter', 'Legal', 'Slide'] as const;

/** How many px are in one, 96 to the inch. */
const unitPx = { mm: 96 / 25.4, in: 96, px: 1 } as const;
export type Unit = keyof typeof unitPx;
const unitKey = 'OctaetherInk.Board.Unit';

/** A length as it is read: 210 mm (paper is measured in whole px, so nearly), 8.5 in, 1280 px. */
export function lengthText(px: number, unit: Unit): string {
	const value = px / unitPx[unit];
	const whole = Math.round(value);
	return String(Math.abs(whole * unitPx[unit] - px) < 0.6 ? whole : Number(value.toFixed(unit === 'in' ? 2 : 1)));
}

/** What `Page` says for a size: its name when it is one of the usual (A4: nothing), else its numbers. */
export function sizeValue(size: PageSize): PropertyValue | undefined {
	const name = sizeList.find((item) => Math.abs(paperSize[item]!.width - size.width) < 1 && Math.abs(paperSize[item]!.height - size.height) < 1);
	return name === 'A4' ? undefined : (name ?? [size.width, size.height]);
}

const turned = (size: PageSize): PageSize => ({ width: size.height, height: size.width });
const isWide = (size: PageSize): boolean => size.width > size.height;

/** How far apart its lines are when nothing says (px): a page's 30 a line, a writing area's 2em, a canvas's 24, as drawn. */
function gapOf(paper: unknown, lines: unknown): number {
	const own = paper === 'Page' || paper === 'Infinite';
	if (lines === 'Octahedron' || lines === 'Hexagon' || lines === 'Cube') return own ? 48 : 51;
	if (lines === 'Lined') return paper === 'Infinite' ? 31 : paper === 'Page' ? 30 : 32;
	return paper === 'Infinite' ? 24 : paper === 'Page' ? 19 : 20;
}

let closeNow: (() => void) | undefined;

/** Opens the window for a Board of the note on screen (null: the note itself). */
export function openSetup(host: HostContext, key: string | null): void {
	closeNow?.();
	const access = host.extension<PageAccess>(pageExtension);
	const found = access?.current();
	if (!access || !found) return;
	const view: PageView = found;
	const { note } = view;
	const menu = host.extension<PopupMenu>(menuExtension);
	const storage = storageOf(host);
	let unit = readStoredJson<Unit>(storage, unitKey, /^en-US/i.test(navigator.language) ? 'in' : 'mm');
	if (!(unit in unitPx)) unit = 'mm';
	installStyle('board-setup', setupStyle + swatchStyle);

	const back = document.createElement('div');
	back.className = 'oi-setup-back';
	back.dataset.oiToolUi = '';
	back.dataset.oiKeepEditor = '';
	const element = document.createElement('div');
	element.className = 'oi-setup';
	element.tabIndex = -1;
	element.setAttribute('role', 'dialog');
	element.setAttribute('aria-modal', 'true');
	element.setAttribute('aria-label', t('Page setup'));
	back.append(element);

	const below = (button: HTMLElement): { x: number; y: number } => {
		const rect = button.getBoundingClientRect();
		return { x: rect.left, y: rect.bottom + 4 };
	};
	const color = barColor(host, () => view.noteElement, () => draw(), below);
	const set = (patch: Readonly<Record<string, PropertyValue | undefined>>): void => setBoard(note, key, patch);

	const draw = (): void => {
		if (!back.isConnected) return;
		if (key !== null && note.get(key)?.type !== 'Board') return close();
		const property = boardPropertyOf(note, key);
		const background = backgroundOf(property);
		const page = property.get('Paper') === 'Page';
		const press = (data: string, inner: string, on: boolean, title: string, className = ''): string => `<button type="button"${className ? ` class="${className}"` : ''} ${data} aria-pressed="${on}" title="${escapeHtml(t(title))}" aria-label="${escapeHtml(t(title))}">${inner}</button>`;
		const word = (text: string): string => escapeHtml(t(text));
		let html = `<header><h2>${word('Page setup')}</h2><button type="button" class="oi-setup-close" data-close title="${word('Close')}" aria-label="${word('Close')}">×</button></header>`;
		if (page) {
			const size = blankSizeOf(property);
			const wide = isWide(size);
			const named = sizeList.find((name) => sizeValue(paperSize[name]!) === sizeValue(size) || sizeValue(paperSize[name]!) === sizeValue(turned(size)));
			const length = (px: number): string => lengthText(px, unit);
			html += '<section>';
			if (!background) {
				html += `<h3>${word('Size')}</h3>`;
				for (const name of sizeList) {
					const own = paperSize[name]!;
					const small = 18 / Math.max(own.width, own.height);
					html += `<button type="button" class="oi-setup-size" data-size="${name}" aria-pressed="${name === named}"><i><span style="width:${(own.width * small).toFixed(1)}px;height:${(own.height * small).toFixed(1)}px"></span></i>${word(name)}<small>${length(own.width)} × ${length(own.height)} ${unit}</small></button>`;
				}
				const side = (name: 'width' | 'height', title: string): string => `<input type="number" min="0" step="any" data-side="${name}" value="${length(size[name])}" title="${word(title)}" aria-label="${word(title)}">`;
				html += `<div class="oi-setup-row">${side('width', 'Width')}<span>×</span>${side('height', 'Height')}<span class="oi-setup-group">${(Object.keys(unitPx) as Unit[]).map((name) => press(`data-unit="${name}"`, name, name === unit, name)).join('')}</span></div>`;
				const sheet = (width: number, height: number): string => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="${8 - width / 2}" y="${8 - height / 2}" width="${width}" height="${height}" rx="1.2"/></svg>`;
				html += `<div class="oi-setup-row"><label>${word('Orientation')}</label><span class="oi-setup-group">${press('data-wide="false"', sheet(9, 13), !wide, 'Portrait')}${press('data-wide="true"', sheet(13, 9), wide, 'Landscape')}</span></div>`;
				const roll = isRoll(property);
				html += `<h3>${word('Page')}</h3><span class="oi-setup-group">${press('data-roll="false"', word('Page after page'), !roll, 'Page after page')}${press('data-roll="true"', word('Roll'), roll, 'Its pages joined into one, longer as you write')}</span> <button type="button" class="oi-setup-link" data-list>${word('Page list')}</button>`;
			}
			html += `<h3>${word('Template')}</h3><button type="button" class="oi-setup-file" data-file title="${word('A picture, a PDF, or slides under what you write')}"><span>${background ? escapeHtml(background.replace(/^.*[/]/, '')) : word('None')}</span><span aria-hidden="true">▾</span></button>`;
			if (background) html += `<p class="oi-setup-note">${word('The pages are the file’s: their size and paper are its own.')}</p>`;
			html += '</section>';
		}
		// a canvas: a picture of your own under its paper, again and again (its lines stay, over it)
		const canvas = property.get('Paper') === 'Infinite';
		if (!background || canvas) {
			const lines = String(property.get('Lines') ?? '');
			html += '<section>';
			if (canvas) html += `<h3>${word('Template')}</h3><button type="button" class="oi-setup-file" data-file title="${word('A picture under the canvas, again and again at its own size')}"><span>${background ? escapeHtml(background.replace(/^.*[/]/, '')) : word('None')}</span><span aria-hidden="true">▾</span></button>`;
			html += `<h3>${word('Paper')}</h3><div class="oi-setup-grid">`;
			html += kindList.map((kind) => press(`data-line="${kind.value}"`, `<svg viewBox="0 0 46 58" fill="none" stroke="currentColor" stroke-width="0.8" aria-hidden="true">${kind.picture}</svg><span>${word(kind.title)}</span>`, lines === kind.value, kind.explain, 'oi-setup-kind')).join('');
			html += '</div>';
			const colorRow = (title: string, name: string, list: readonly string[], kind?: 'Pen'): string => `<h3>${word(title)}</h3><div class="oi-setup-swatch" data-row="${name}">${color.html('tint', list, String(property.get(name) ?? ''), kind)}</div>`;
			if (lines) {
				const gap = property.get('LineGap');
				html += `<div class="oi-setup-row" style="margin-top:12px"><label for="oi-setup-gap">${word('Spacing')}</label><span class="oi-setup-group"><button type="button" data-step="-2" title="${word('Closer')}" aria-label="${word('Closer')}">−</button><input id="oi-setup-gap" type="number" min="8" max="120" step="1" data-gap value="${typeof gap === 'number' ? gap : ''}" placeholder="${gapOf(property.get('Paper'), lines)}" aria-label="${word('px between the lines')}"><button type="button" data-step="2" title="${word('Farther apart')}" aria-label="${word('Farther apart')}">+</button></span><span>px</span></div>`;
				// the theme's own (its Paper lines), then the pens' colors
				html += colorRow('Line color', 'LineColor', ['', ...color.list('Pen').filter((item) => item !== 'Text')], 'Pen');
			}
			// the theme's (its Paper), white, cream, gray, dark, or any other
			html += `${colorRow('Paper color', 'PaperColor', paintList)}</section>`;
		}
		element.toggleAttribute('data-one', !page || background !== undefined);
		// the control with the focus keeps it, drawn anew
		const controlList = (): HTMLElement[] => [...element.querySelectorAll<HTMLElement>('button, input')];
		const at = controlList().indexOf(document.activeElement as HTMLElement);
		element.innerHTML = html;
		if (at >= 0) (controlList()[at] ?? element).focus({ preventScroll: true });
	};

	/** A picture, a PDF, or slides of the vault (or of this device, kept in the vault) as the page under what is written. */
	const pickFile = (button: HTMLElement): void => {
		const vault = host.extension<VaultFile>(vaultFileExtension);
		const property = boardPropertyOf(note, key);
		const canvas = property.get('Paper') === 'Infinite';
		const use = (path: string | undefined): void => set({ Background: path, ...(path && !canvas ? { Lines: undefined } : {}), ...(path && isRoll(property) ? { Roll: undefined, PageCount: undefined } : {}) });
		// (a canvas has pictures only: a PDF has pages)
		const fileList = (vault?.list() ?? []).filter((entry) => entry.kind === 'File' && (canvas ? /[.](?:png|jpe?g|gif|webp|avif|svg|bmp)$/i : /[.](?:pdf|pptx|png|jpe?g|gif|webp|avif|svg|bmp)$/i).test(entry.path)).slice(0, 400);
		const itemList: MenuEntry[] = [
			{ title: t('None'), checked: !property.has('Background'), run: () => use(undefined) },
			{
				title: t('A file of this device'),
				explain: t('Kept in the vault, next to your notes'),
				run: () => {
					const lasting = lastingVault(vault);
					if (!lasting?.addFile) {
						menu?.notify?.(t('Open a vault first: the file is kept next to your notes.'));
						return;
					}
					const input = document.createElement('input');
					input.type = 'file';
					input.accept = canvas ? 'image/*' : '.pdf,.pptx,image/*';
					input.addEventListener('change', () => {
						const file = input.files?.[0];
						const shown = access.shown()?.path;
						if (file) void lasting.addFile!(shown?.includes('/') ? shown.slice(0, shown.lastIndexOf('/')) : '', file.name, file).then(use, (error: unknown) => menu?.notify?.(tr`Couldn’t save “${file.name}”: ${error instanceof Error ? error.message : String(error)}`));
					});
					input.click();
				},
			},
			...fileList.map((entry, index): MenuEntry => ({ title: entry.path, separatorBefore: index === 0, run: () => use(entry.path) })),
		];
		menu?.open({ ...below(button), itemList, ...(fileList.length > 8 ? { search: true } : {}) });
	};

	back.addEventListener('click', (event) => {
		const pressed = (event.target as Element).closest<HTMLElement>('button');
		if (!pressed) return;
		const { data, property } = { data: pressed.dataset, property: boardPropertyOf(note, key) };
		const size = blankSizeOf(property);
		const row = pressed.closest<HTMLElement>('[data-row]')?.dataset.row;
		if (data.close !== undefined) close();
		else if (data.line !== undefined) set({ Lines: data.line || undefined });
		else if (row && color.ask(pressed, (picked) => set({ [row]: picked || undefined }))) return;
		else if (row && data.tint !== undefined) set({ [row]: data.tint || undefined });
		else if (data.step) setGap((typeof property.get('LineGap') === 'number' ? Number(property.get('LineGap')) : gapOf(property.get('Paper'), property.get('Lines'))) + Number(data.step));
		else if (data.unit) {
			unit = data.unit as Unit;
			storage.write(unitKey, JSON.stringify(unit));
			draw();
		} else if (data.size) {
			// pages that stand sideways go on so
			const own = paperSize[data.size]!;
			set({ Page: sizeValue(isWide(size) === isWide(own) || data.size === 'Slide' ? own : turned(own)) });
		} else if (data.wide && (data.wide === 'true') !== isWide(size)) set({ Page: sizeValue(turned(size)), Sideways: undefined });
		else if (data.roll && (data.roll === 'true') !== isRoll(property)) setRoll(note, key, data.roll === 'true');
		else if (data.file !== undefined) pickFile(pressed);
		else if (data.list !== undefined) {
			close();
			const area = key === null ? view.noteElement : view.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${key}"] > .oi-board-area`);
			const port = view.pageElement.closest<HTMLElement>('.view-content');
			if (area && port) togglePageList(area, port);
		}
	});
	back.addEventListener('contextmenu', (event) => {
		const pressed = (event.target as Element).closest<HTMLElement>('[data-row] button');
		event.preventDefault();
		if (pressed) color.menu(pressed, (picked) => set({ [pressed.closest<HTMLElement>('[data-row]')!.dataset.row!]: picked || undefined }));
	});
	const setGap = (value: number): void => set({ LineGap: Math.max(8, Math.min(120, Math.round(value))) });
	// a number typed: written when there can be such a size, the spacing gone when its field is emptied
	element.addEventListener('change', (event) => {
		const input = event.target as HTMLInputElement;
		const value = Number(input.value);
		if (input.dataset.gap !== undefined) {
			if (input.value.trim() === '') set({ LineGap: undefined });
			else if (Number.isFinite(value)) setGap(value);
		} else if (input.dataset.side) {
			const px = Math.round(value * unitPx[unit]);
			if (px >= 96 && px <= 9600) set({ Page: sizeValue({ ...blankSizeOf(boardPropertyOf(note, key)), [input.dataset.side]: px }) });
		}
		draw();
	});
	back.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') close();
		// (Ctrl+Z is the note's; every other key stays here)
		if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
	});
	back.addEventListener('pointerdown', (event) => {
		const target = event.target as Element;
		if (target === back) close();
		if (!target.closest('header') || target.closest('button')) return;
		// dragged by its name, to see what is under it
		const [x, y] = (element.style.translate || '0px 0px').split(' ').map((part) => Number.parseFloat(part) || 0) as [number, number];
		const move = (next: PointerEvent): void => void (element.style.translate = `${x + next.clientX - event.clientX}px ${y + next.clientY - event.clientY}px`);
		const end = (): void => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
	});

	const stopNote = note.subscribe(() => requestAnimationFrame(draw));
	// another note on screen: this one's window goes
	const stopPage = access.onChange(() => access.current()?.note !== note && close());
	function close(): void {
		closeNow = undefined;
		stopNote();
		stopPage();
		color.stop();
		back.remove();
	}
	closeNow = close;
	document.body.append(back);
	draw();
	element.focus({ preventScroll: true });
}
