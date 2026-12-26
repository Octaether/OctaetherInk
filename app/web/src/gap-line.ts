// Text between two blocks that aren't text: below a table, between two tables, above a plot at the top.
// The gap between two such blocks shows a thin line with a + while the pointer is in it; a click (a tap
// on a touch screen, where nothing hovers) opens an empty paragraph there. Left empty, it goes again.
// Only in the flow of a page or of a block that holds blocks one under another (a list item, a column,
// an event's notes), never on a Board or in Masonry, which place blocks their own way.

import type { NoteModel } from '@octaether/core-model';
import type { EditSession } from '@octaether/core-edit';

export interface GapLineOption {
	note: HTMLElement;
	session: EditSession;
	model(): NoteModel | undefined;
	/** On: the Edit view, no drawing tool out, nothing being dragged. */
	enabled(): boolean;
	/** Whether blocks inside this one (null: the page) stand one under another, so text can go between them. */
	flowArea(parentKey: string | null): boolean;
}

/** A gap found under a point: where a paragraph would go, and the line to draw. */
interface Gap {
	/** The page or block whose blocks the gap is between (it shows the pointing hand while the line is there). */
	area: HTMLElement;
	parentKey: string | null;
	afterKey: string | null;
	left: number;
	width: number;
	y: number;
}

/** How far above the first block and below the last one still counts (px). */
const edgeReach = 16;
/** The least height a gap answers to, around its middle (blocks closer than this still have one to hit). */
const leastGap = 12;

export function setupGapLine(option: GapLineOption): void {
	const line = document.createElement('div');
	line.className = 'gap-line';
	line.hidden = true;
	line.setAttribute('aria-hidden', 'true');
	line.innerHTML = '<span class="gap-line-plus">+</span>';
	document.getElementById('layer')!.append(line);

	const isText = (key: string | undefined): boolean => {
		if (key === undefined) return false;
		return option.model()?.get(key)?.type === 'Text';
	};

	/** The gap under a point, if the point is beside the blocks of a flow (not over one) and text could go there. */
	const gapAt = (target: EventTarget | null, x: number, y: number): Gap | undefined => {
		if (!option.enabled() || !(target instanceof HTMLElement)) return undefined;
		const area = target.matches('.oi-note, .oi-child') ? target : undefined;
		if (!area) return undefined;
		const parentFrame = area.matches('.oi-child') ? area.closest<HTMLElement>('.oi-frame') : null;
		const parentKey = parentFrame?.dataset.oiKey ?? null;
		if (!option.flowArea(parentKey)) return undefined;
		const frameList = [...area.querySelectorAll<HTMLElement>(':scope > .oi-frame')].filter((frame) => frame.offsetParent !== null && frame.getBoundingClientRect().height > 0);
		if (frameList.length === 0) return undefined;
		const areaRect = area.getBoundingClientRect();
		const place = (afterIndex: number, top: number, bottom: number): Gap | undefined => {
			const above = frameList[afterIndex];
			const below = frameList[afterIndex + 1];
			// only where it helps: one side isn't text (between two paragraphs, a click at the end of one and Enter does it)
			if (isText(above?.dataset.oiKey) && isText(below?.dataset.oiKey)) return undefined;
			if (!above && isText(below?.dataset.oiKey)) return undefined;
			if (!below && isText(above?.dataset.oiKey)) return undefined;
			// blank lines there already open a paragraph where clicked (EditSession.clickSpace)
			if (below?.dataset.oiSpace !== undefined) return undefined;
			const middle = (top + bottom) / 2;
			const half = Math.max((bottom - top) / 2, leastGap / 2);
			if (y < middle - half || y > middle + half) return undefined;
			return { area, parentKey, afterKey: above?.dataset.oiKey ?? null, left: areaRect.left, width: areaRect.width, y: middle };
		};
		const first = frameList[0]!.getBoundingClientRect();
		if (y < first.top) return place(-1, first.top - edgeReach, first.top - 2);
		for (let index = 0; index < frameList.length - 1; index++) {
			const bottom = frameList[index]!.getBoundingClientRect().bottom;
			const top = frameList[index + 1]!.getBoundingClientRect().top;
			if (y >= bottom - 1 && y <= top + 1) return place(index, bottom, top);
		}
		const last = frameList.at(-1)!.getBoundingClientRect();
		if (y > last.bottom) return place(frameList.length - 1, last.bottom + 2, last.bottom + edgeReach);
		return undefined;
	};

	/** The area showing the pointing hand (a click there opens the paragraph). */
	let handArea: HTMLElement | undefined;
	const show = (gap: Gap | undefined): void => {
		line.hidden = gap === undefined;
		if (handArea !== gap?.area) {
			handArea?.classList.remove('gap-hand');
			handArea = gap?.area;
			handArea?.classList.add('gap-hand');
		}
		if (!gap) return;
		line.style.left = `${gap.left}px`;
		line.style.width = `${gap.width}px`;
		line.style.top = `${gap.y}px`;
	};

	option.note.addEventListener('pointermove', (event) => {
		if (event.pointerType === 'touch' || event.buttons !== 0) return show(undefined);
		show(gapAt(event.target, event.clientX, event.clientY));
	});
	option.note.addEventListener('pointerleave', () => show(undefined));
	document.addEventListener('scroll', () => show(undefined), true);
	// a tap: the browser moves a tap to a button near it (a table's New row), the press too, so what is right
	// under the finger says where it was. The press keeps the browser from focusing that button; the click
	// that follows (also moved there) is the gap's, and opens the paragraph once the tap is over.
	let tap: { x: number; y: number; time: number; gap: Gap } | undefined;
	document.addEventListener(
		'pointerdown',
		(event) => {
			tap = undefined;
			if (event.pointerType !== 'touch' || !event.isPrimary) return;
			const gap = gapAt(document.elementFromPoint(event.clientX, event.clientY), event.clientX, event.clientY);
			if (!gap) return;
			tap = { x: event.clientX, y: event.clientY, time: event.timeStamp, gap };
			event.preventDefault();
		},
		true,
	);
	document.addEventListener(
		'pointerup',
		(event) => {
			const held = tap;
			tap = undefined;
			if (!held || event.pointerType !== 'touch' || Math.hypot(event.clientX - held.x, event.clientY - held.y) > 10 || event.timeStamp - held.time > 600) return;
			let done = false;
			const open = (): void => {
				if (done) return;
				done = true;
				document.removeEventListener('click', onClick, true);
				option.session.insertParagraph(held.gap.parentKey, held.gap.afterKey);
			};
			const onClick = (click: Event): void => {
				click.preventDefault();
				click.stopPropagation();
				open();
			};
			document.addEventListener('click', onClick, true);
			setTimeout(open, 500);
		},
		true,
	);
	// before the editor's own click (which would close what is open and select nothing)
	option.note.addEventListener(
		'click',
		(event) => {
			if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
			const gap = gapAt(event.target, event.clientX, event.clientY);
			if (!gap) return;
			event.preventDefault();
			event.stopPropagation();
			show(undefined);
			option.session.insertParagraph(gap.parentKey, gap.afterKey);
		},
		true,
	);
}
