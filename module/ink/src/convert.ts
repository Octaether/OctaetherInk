// Convert: picked strokes, read by the AI you connected (their picture, sent with a request), and
// given back as text, math, or chemistry in OI text, shown as the note would draw it. Replace puts it in place of
// the strokes, Insert below keeps them; either is one step of Ctrl+Z. On a Board they go where the strokes are (or
// under them); of a writing area in a document, or a block, under that.

import type { NoteModel } from '@octaether/core-model';
import type { PartMap } from '@octaether/module-board';
import { isBoardNote, pageOf } from '@octaether/module-board';
import { placeOnBoard } from '@octaether/module-board/tool';
import { type AiReader, type CommandAccess, type HostContext, type NoteEditor, type PageView, aiReaderExtension, commandExtension, escapeHtml, installStyle, noteEditorExtension, t, tr } from '@octaether/core-sdk';
import { strokeSvg } from './draw';
import { hexOf } from './export';
import { type Box, type Stroke, parseStroke, strokeBox, unionBox } from './stroke';
import { type InkFrame, deleteStroke, inkFrameOf } from './surface';
import { boundTarget } from '@octaether/module-board/bound';

const convertStyle = `
.oi-ink-convert { position: fixed; z-index: 46; width: min(420px, calc(100vw - 24px)); max-height: min(60vh, 520px); display: flex; flex-direction: column; background: var(--oi-color-background); color: var(--oi-color-text); border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-window, 12px); box-shadow: 0 12px 36px rgb(0 0 0 / 0.18); font: 13px/1.4 var(--oi-font-ui, var(--oi-font-body)); }
.oi-ink-convert-body { padding: 12px 14px; overflow: auto; min-height: 48px; }
.oi-ink-convert-wait { color: var(--oi-color-text-muted); }
.oi-ink-convert-problem { color: var(--oi-color-danger); }
.oi-ink-convert-bar { display: flex; gap: 6px; justify-content: flex-end; padding: 8px 10px; border-top: 1px solid var(--oi-color-border); }
.oi-ink-convert-bar button { height: 28px; padding: 0 12px; border: 1px solid var(--oi-color-border); border-radius: var(--oi-radius-control, 6px); background: none; color: inherit; font: inherit; cursor: pointer; }
.oi-ink-convert-bar button[data-convert="Replace"] { background: var(--oi-color-accent); border-color: var(--oi-color-accent); color: var(--oi-color-background); }
.oi-ink-convert-bar button:disabled { opacity: 0.5; cursor: default; }
.oi-ink-convert-model { padding: 6px 12px 0; color: var(--oi-color-text-muted); font-size: 11.5px; }
.oi-ink-convert-model button { padding: 0; border: 0; background: none; color: var(--oi-color-accent); font: inherit; cursor: pointer; }
`;

/** What the AI is asked with the picture. */
export const convertRequest =
	'This picture is handwriting from a note. Write what it says as OI text, nothing else: words as a paragraph (Markdown inside it as written), an equation as a Math block in TeX (or {Math: …} inside a sentence), a chemical structure or reaction as a Chem block in its own syntax, a list as a list. Keep the reading order: top to bottom, left to right. If a part can’t be read, write your best guess and mark it with (?).';

/** The picked strokes on screen, drawn in their print colors on white: the picture the AI reads (PNG, twice as sharp). */
export async function strokePicture(partMap: PartMap, frameOf: (key: string) => InkFrame | undefined, note: NoteModel): Promise<Blob | undefined> {
	const strokeList: Stroke[] = [];
	for (const [key, lineSet] of partMap) {
		const frame = frameOf(key);
		const node = note.get(key);
		if (!frame || !node) continue;
		const lineList = node.body.split('\n');
		for (const line of lineSet) {
			const stroke = parseStroke(lineList[line] ?? '');
			if (stroke) strokeList.push({ ...stroke, width: stroke.width * frame.factor, pointList: stroke.pointList.map((point) => ({ ...point, ...frame.toScreen(point) })) });
		}
	}
	const box = unionBox(strokeList.map(strokeBox));
	if (!box) return undefined;
	const pad = 16;
	const width = Math.ceil(box.maxX - box.minX + pad * 2);
	const height = Math.ceil(box.maxY - box.minY + pad * 2);
	const moved = strokeList.map((stroke) => ({ ...stroke, pointList: stroke.pointList.map((point) => ({ ...point, x: point.x - box.minX + pad, y: point.y - box.minY + pad })) }));
	const body = moved.map((stroke, index) => strokeSvg(stroke, index, { color: hexOf })).join('');
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#ffffff"/>${body}</svg>`;
	const image = new Image();
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	await image.decode();
	const canvas = document.createElement('canvas');
	canvas.width = width * 2;
	canvas.height = height * 2;
	const context = canvas.getContext('2d');
	if (!context) return undefined;
	context.scale(2, 2);
	context.drawImage(image, 0, 0);
	return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/png'));
}

/** Where converted blocks go: under the top-level block the strokes are on (their Board, or the block they are bound to). */
export function placeAfter(note: NoteModel, partMap: PartMap): { parentKey: string | null; afterKey: string | null } {
	const firstKey = partMap.keys().next().value as string | undefined;
	let node = firstKey ? note.get(firstKey) : undefined;
	const bound = node ? boundTarget(note, node.property.get('On')) : undefined;
	if (bound) node = bound;
	while (node) {
		const parent = note.parentOf(node.key);
		// out of Boards (blocks on them would sit at their top left) to the block in the flow that holds the strokes
		if (!parent || parent.type !== 'Board') return { parentKey: parent?.key ?? null, afterKey: node.key };
		node = parent;
	}
	return { parentKey: null, afterKey: note.document.itemList.at(-1)?.key ?? null };
}

/** The Board the strokes are on, when text can stand on it (not a writing area in a document), and what they cover on it. */
export function boardPlace(note: NoteModel, partMap: PartMap): { key: string | null; page: number; box: Box } | undefined {
	const first = note.get(partMap.keys().next().value ?? '');
	if (!first || first.property.has('On')) return undefined;
	const parent = note.parentOf(first.key);
	if (parent ? parent.type !== 'Board' || parent.property.get('Paper') === 'Roll' : !isBoardNote(note)) return undefined;
	const box = unionBox(
		[...partMap].flatMap(([key, lineSet]) => {
			const node = note.get(key);
			const x = Number(node?.property.get('X') ?? 0) || 0;
			const y = Number(node?.property.get('Y') ?? 0) || 0;
			return (node?.body.split('\n') ?? []).flatMap((line, index) => {
				const stroke = lineSet.has(index) ? parseStroke(line) : undefined;
				if (!stroke) return [];
				const own = strokeBox(stroke);
				return [{ minX: own.minX + x, minY: own.minY + y, maxX: own.maxX + x, maxY: own.maxY + y }];
			});
		}),
	);
	return box && { key: parent?.key ?? null, page: pageOf(first.property), box };
}

/** Puts converted OI text in, where the strokes are or under them; Replace takes the strokes out in the same step. */
export function applyConvert(note: NoteModel, partMap: PartMap, text: string, replace: boolean): void {
	const nodeList = note.parseFragment(text.trim());
	const board = boardPlace(note, partMap);
	if (board) {
		note.transact(() => {
			if (replace) deleteStroke(note, partMap);
			placeOnBoard(note, board, { x: board.box.minX, y: replace ? board.box.minY : board.box.maxY + 12 }, nodeList);
		});
		return;
	}
	const place = placeAfter(note, partMap);
	note.transact(() => {
		let afterKey = place.afterKey;
		for (const node of nodeList) afterKey = note.insert(place.parentKey, afterKey, node);
		if (!replace) return;
		deleteStroke(note, partMap);
		// a writing area the strokes were all of goes with them (what they said is under where it was)
		const area = place.afterKey ? note.get(place.afterKey) : undefined;
		if (area?.type === 'Board' && area.property.get('Paper') === 'Roll' && area.childList.length === 0) note.delete(area.key);
	});
}

let panel: HTMLElement | undefined;

/** Reads the picked strokes with the AI and offers its answer: Replace, Insert below, Copy. */
export async function convertStroke(host: HostContext, page: PageView, partMap: PartMap, near: DOMRect, done: () => void): Promise<void> {
	installStyle('ink-convert', convertStyle);
	panel?.remove();
	const reader = host.extension<AiReader>(aiReaderExtension);
	const card = document.createElement('div');
	panel = card;
	card.className = 'oi-ink-convert';
	card.dataset.oiToolUi = '';
	card.setAttribute('role', 'dialog');
	card.setAttribute('aria-label', t('Convert handwriting'));
	card.innerHTML =
		`<div class="oi-ink-convert-body"><div class="oi-ink-convert-wait">${escapeHtml(t('Reading the handwriting…'))}</div></div>` +
		// which model reads it (one of its own, apart from the chat's), and a menu of others
		(reader?.model?.() ? `<div class="oi-ink-convert-model"><span></span> · <button type="button" data-convert="Model">${escapeHtml(t('Change'))}</button></div>` : '') +
		`<div class="oi-ink-convert-bar"><button type="button" data-convert="Cancel">${escapeHtml(t('Cancel'))}</button><button type="button" data-convert="Copy" disabled>${escapeHtml(t('Copy'))}</button><button type="button" data-convert="Insert" disabled>${escapeHtml(t('Insert below'))}</button><button type="button" data-convert="Replace" disabled>${escapeHtml(t('Replace'))}</button></div>`;
	document.body.append(card);
	const left = Math.max(12, Math.min(near.left, innerWidth - card.offsetWidth - 12));
	const below = near.bottom + 12;
	card.style.left = `${left}px`;
	card.style.top = `${below + card.offsetHeight < innerHeight - 12 ? below : Math.max(12, near.top - card.offsetHeight - 12)}px`;
	const body = card.querySelector<HTMLElement>('.oi-ink-convert-body')!;
	let abort = new AbortController();
	let answer = '';
	let preview: { update(source: string): void; destroy(): void } | undefined;
	const close = (): void => {
		abort.abort();
		preview?.destroy();
		card.remove();
		if (panel === card) panel = undefined;
	};
	card.addEventListener('pointerdown', (event) => event.stopPropagation());
	card.addEventListener('click', (event) => {
		const action = (event.target as Element).closest<HTMLButtonElement>('button')?.dataset.convert;
		if (!action) return;
		if (action === 'Cancel') close();
		else if (action === 'Model') {
			const rect = (event.target as Element).getBoundingClientRect();
			// another one reads it again, at once
			reader?.chooseModel?.({ x: rect.left, y: rect.bottom + 4 }, () => card.isConnected && void readIt());
		}
		else if (action === 'Connect') {
			close();
			host.extension<CommandAccess>(commandExtension)?.run('AI.Connect');
		} else if (action === 'Copy') void navigator.clipboard?.writeText(answer);
		else if (action === 'Insert' || action === 'Replace') {
			applyConvert(page.note, partMap, answer, action === 'Replace');
			close();
			done();
		}
	});
	const problem = (message: string, connect = false): void => {
		body.innerHTML = `<div class="oi-ink-convert-problem">${escapeHtml(message)}</div>`;
		if (connect) card.querySelector('[data-convert="Copy"]')!.outerHTML = `<button type="button" data-convert="Connect">${escapeHtml(t('Connect an AI'))}</button>`;
	};
	if (!reader?.connected()) {
		problem(t('Convert reads handwriting with the AI you connect (your own key). Connect one in Setting → AI.'), true);
		return;
	}
	const frameOf = (key: string): InkFrame | undefined => {
		const element = page.noteElement.querySelector<HTMLElement>(`.oi-frame[data-oi-key="${key}"]`);
		return element ? inkFrameOf(element) : undefined;
	};
	const buttonList = [...card.querySelectorAll<HTMLButtonElement>('button:disabled')];
	const readIt = async (): Promise<void> => {
		abort.abort();
		const { signal } = (abort = new AbortController());
		preview?.destroy();
		preview = undefined;
		for (const button of buttonList) button.disabled = true;
		body.innerHTML = `<div class="oi-ink-convert-wait">${escapeHtml(t('Reading the handwriting…'))}</div>`;
		const model = card.querySelector('.oi-ink-convert-model > span');
		if (model) model.textContent = tr`Read by ${reader.model?.() ?? ''}`;
		try {
			const picture = await strokePicture(partMap, frameOf, page.note);
			if (signal.aborted) return;
			if (!picture) {
				problem(t('Nothing to read: pick strokes first.'));
				return;
			}
			const read = (await reader.read(picture, convertRequest, signal)).trim();
			if (signal.aborted) return;
			answer = read;
		} catch (error) {
			if (!signal.aborted) problem(error instanceof Error ? error.message : String(error));
			return;
		}
		if (!card.isConnected) return;
		if (answer === '') {
			problem(t('The AI gave nothing back. Try again, or write a little larger.'));
			return;
		}
		// (a note of its own, in an element of its own: it takes that one over)
		const drawn = document.createElement('div');
		body.replaceChildren(drawn);
		preview = host.extension<NoteEditor>(noteEditorExtension)?.preview(drawn);
		if (preview) preview.update(answer);
		else drawn.textContent = answer;
		for (const button of buttonList) button.disabled = false;
	};
	await readIt();
}
