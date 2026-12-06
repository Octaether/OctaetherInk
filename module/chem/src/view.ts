// What draws a Chem block: the scene (atoms, bonds, labels), its SVG, the drawing tool's way in, and chemfig
// drawn inline. Loaded the first time a Chem block is drawn (index.ts: lazyCode), so a note without
// chemistry never fetches it; the page fetches it when idle anyway.

import type { PropertyMap } from '@octaether/core-format';
import { type ColorPicker, type HostContext, type HotkeyLookup, type InlineContext, type PopupMenu, type RenderContext, type RenderHandle, type ResolvedBlock, colorPickerExtension, escapeHtml, hotkeyExtension, menuExtension, t } from '@octaether/core-sdk';
import { openBoardTool } from '@octaether/module-board';
import { chemfigToBoard } from './convert';
import { isOneStructure, loadBoard, oneStructureItem, writeBoard } from './drawing';
import { isStructureText } from './path';
import type { StructureEditorOption } from './editor';
import { type Scene, type SceneOption, buildScene, defaultBondLength, sceneAnchor } from './scene';
import { type RenderOption, renderScene } from './svg';

/** Chem's drawing on Boards: its tools on the bar, and chemfig schemes as Boards. It needs the Board module. */
export const boardFeature = 'Chem.Board';

/** Opens the drawing tool (its code loads the first time). */
function openStructureEditor(option: StructureEditorOption): void {
	void import('./editor').then((module) => module.openStructureEditor(option));
}

const bondLengthMap: Readonly<Record<string, number>> = { Short: 1.9, Normal: defaultBondLength, Long: 2.9 };

/** How a structure on a Board is laid out: as any; the Board scales it (`Scale`), letters and lines too. */
export const placedSceneOption = (host: Pick<HostContext, 'setting'>): SceneOption => sceneOptionOf(host, undefined);

/** How a Chem block is laid out: the bond length (the setting, times the block's Scale in a document) and labels. */
function sceneOptionOf(context: Pick<RenderContext, 'setting'>, property: PropertyMap | undefined): SceneOption {
	const scale = property?.has('X') || property?.has('Y') ? undefined : property?.get('Scale');
	const lengthChoice = context.setting('Chem.BondLength');
	const base = bondLengthMap[typeof lengthChoice === 'string' ? lengthChoice : 'Normal'] ?? defaultBondLength;
	return { bondLength: base * (typeof scale === 'number' && scale > 0 && scale < 10 ? scale : 1), avoid: context.setting('Chem.LabelAvoid') !== false, charge: context.setting('Chem.Charge') === 'Circled' ? 'Circled' : 'Plain' };
}

/** 1em in px where a block is drawn. */
function emPxOf(element: Element): number {
	return Number.parseFloat(getComputedStyle(element).fontSize) || 16;
}

/** The Palette plugin's color picker, when it is on, and your keys for the tools. */
function colorPickerOf(context: RenderContext): { colorPicker?: ColorPicker; hotkey?: HotkeyLookup } {
	const picker = context.extension<ColorPicker>(colorPickerExtension);
	const hotkey = context.extension<HotkeyLookup>(hotkeyExtension);
	return { ...(picker ? { colorPicker: picker } : {}), ...(hotkey ? { hotkey } : {}) };
}

/**
 * Opens the drawing tool on a Chem block: one structure is edited as it is. A chemfig block with more
 * in it (schemes, arrows, labels) turns into a Board, every item pinned where it is, with the tools on it; Ctrl+Z
 * returns it.
 */
function openDrawing(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): void {
	const scene = sceneOptionOf(context, block.property);
	if (isOneStructure(block.body, scene)) {
		// the window has every tool: while there is one structure the block stays a Chem block, with more it is a Board
		const more = context.feature(boardFeature) && !block.property.has('X') && !block.property.has('Y');
		openStructureEditor({
			...(more ? { board: { property: new Map(), itemList: oneStructureItem(block.body, new Map()) }, one: true, emPx: emPxOf(frame) } : { body: block.body }),
			scene,
			resolveColor: context.resolveColor,
			...colorPickerOf(context),
			onDone(body) {
				if (more && /^Board\b/.test(body)) context.replaceWith(body);
				else if (body !== block.body) context.setBody(body);
			},
		});
		return;
	}
	const emPx = emPxOf(frame);
	const metric = { emPx, option: sceneOptionOf(context, undefined) };
	context.replaceWith(writeBoard(loadBoard(new Map(), chemfigToBoard(block.body, scene, emPx), metric)));
	context.extension<PopupMenu>(menuExtension)?.notify?.(t('This chemfig is a Board now: each structure, arrow, and label is a block you can move. Ctrl+Z makes it chemfig again.'));
	requestAnimationFrame(() => openBoardTool('Select'));
}

/** Draws the block; returns its scene (for named points) or undefined when it is empty. */
function draw(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): Scene | undefined {
	const editable = !context.readOnly();
	const sceneOption = sceneOptionOf(context, block.property);
	const renderOption: RenderOption = {
		resolveColor: context.resolveColor,
		renderLabel: (content, offset) => context.renderInline('Text', content, new Map(), offset) ?? escapeHtml(content),
	};
	if (block.body.trim() === '') {
		frame.innerHTML =
			`<div class="oi-chem oi-chem-empty"><p data-oi-s="0">${t('Write a structure, a formula, or chemfig.')}</p>` +
			`${editable ? `<button type="button" class="oi-chem-draw-new" data-oi-interactive>${t('Draw a structure')}</button>` : ''}</div>`;
		frame.querySelector('.oi-chem-draw-new')?.addEventListener('click', () => openDrawing(frame, block, context));
		return undefined;
	}
	const scene = buildScene(block.body, sceneOption);
	const html = renderScene(scene, renderOption);
	const showProblem = context.setting('Chem.ShowProblem') !== false;
	const problem = scene.problemList.length
		? showProblem
			? `<div class="oi-chem-problem" data-oi-problem>${escapeHtml(scene.problemList.map((item) => item.message).join(' · '))}</div>`
			: '<span data-oi-problem hidden></span>'
		: '';
	frame.innerHTML = `<div class="oi-chem">${html}</div>${problem}`;
	// a chemfig scheme opens as a Board, which needs the Board feature (and the Board module)
	if (!editable || (!isOneStructure(block.body, sceneOption) && !context.feature(boardFeature))) return scene;
	const edit = document.createElement('button');
	edit.type = 'button';
	edit.className = 'oi-chem-edit';
	edit.dataset.oiInteractive = '';
	const one = isOneStructure(block.body, sceneOption);
	edit.title = one ? t('Edit this structure in the drawing tool') : t('Turn this chemfig into a Board, where every structure, arrow, and label can be moved');
	edit.textContent = one ? t('Edit') : t('Convert to Board');
	edit.addEventListener('click', () => openDrawing(frame, block, context));
	frame.querySelector('.oi-chem')?.append(edit);
	return scene;
}

/** A named point of the drawn block on screen (RenderHandle.anchor), for arrows on a Board. */
function anchorOf(frame: HTMLElement, scene: Scene | undefined, name: string, toward: { x: number; y: number } | undefined): { x: number; y: number } | undefined {
	const element = frame.querySelector<HTMLElement>('.oi-chem-scene');
	if (!scene || !element) return undefined;
	const rect = element.getBoundingClientRect();
	const width = scene.box.maxX - scene.box.minX;
	const em = rect.width > 0 && width > 0 ? rect.width / width : emPxOf(element);
	const toScene = (point: { x: number; y: number }): { x: number; y: number } => ({ x: (point.x - rect.left) / em + scene.box.minX, y: scene.box.maxY - (point.y - rect.top) / em });
	const point = sceneAnchor(scene, name, toward ? toScene(toward) : undefined);
	return point ? { x: rect.left + (point.x - scene.box.minX) * em, y: rect.top + (scene.box.maxY - point.y) * em } : undefined;
}

/** A chemfig drawing as the Board it becomes (for the templates). */
export function boardSource(chemfig: string): string {
	const metric = { emPx: 16, option: {} };
	return writeBoard(loadBoard(new Map(), chemfigToBoard(chemfig, metric.option, metric.emPx), metric));
}

/** A Chem block drawn, and drawn again as it changes; its named points for arrows on a Board. */
export function mountChem(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): RenderHandle {
	let scene = draw(frame, block, context);
	return {
		update(next, nextContext) {
			scene = draw(frame, next, nextContext);
			return 'Done';
		},
		anchor: (name, toward) => anchorOf(frame, scene, name, toward),
	};
}

/** `{Chem: \\chemfig{…}}` inside text: the structure drawn small, in line. */
/** Whether inline Chem draws a structure: chemfig, or text in OI's own syntax with a bond at an angle that reads through; Kind decides when given. */
export function isInlineStructure(content: string, kind: unknown): boolean {
	if (kind === 'Structure') return true;
	if (kind === 'Formula') return false;
	if (content.includes('\\chemfig')) return true;
	return /(?:^|[\s(])(?:[-=#~]|<:?|>:?)\d{1,3}(?!\d)|&\d/.test(content) && isStructureText(content);
}

export function inlineChemfig(content: string, context: InlineContext, offset: number): string {
	const scene = buildScene(content, { bondLength: 1.4, charge: context.setting('Chem.Charge') === 'Circled' ? 'Circled' : 'Plain' });
	const shifted = renderScene(scene, { resolveColor: context.resolveColor, renderLabel: (text) => escapeHtml(text) }).replace(
		/data-oi-([se])="(\d+)"/g,
		(_, letter: string, value: string) => `data-oi-${letter}="${Number(value) + offset}"`,
	);
	// in line, inside a paragraph: spans, not divs (a div would end the paragraph and drop below it)
	return `<span class="oi-chem-inline">${shifted.replace(/<div\b/g, '<span').replace(/<\/div>/g, '</span>')}</span>`;
}
