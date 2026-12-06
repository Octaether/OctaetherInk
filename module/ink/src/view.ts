// An Ink block on the page: its strokes as one SVG, as big as what they cover from the block's top left. The pen
// keeps a block's strokes to the right of and below its top left (pen.ts moves the block when a stroke goes past
// it), so the block's box is its drawing's.

import { type RenderContext, type Renderer, type ResolvedBlock, installStyle, paintOn } from '@octaether/core-sdk';
import { anchorOf, observeRoot, watchBound } from '@octaether/module-board/bound';
import { type InkPaint, grainPattern, strokeSvg } from './draw';
import { type Box, commonEnds, readInk } from './stroke';

/** How ink looks on the page: installed when ink is first drawn (the pen's own look comes with the pen). */
export const inkStyle = `
.oi-ink { display: block; line-height: 0; }
.oi-ink-svg { display: block; overflow: visible; }
.oi-ink-pencil { opacity: 0.9; }
.oi-ink-under { opacity: 0.4; mix-blend-mode: multiply; }
[data-oi-mode="Dark"] .oi-ink-under, :root[data-oi-mode="Dark"] .oi-ink-under { mix-blend-mode: screen; opacity: 0.45; }
.oi-ink-empty { display: inline-block; width: 1.5em; height: 1.5em; }
.oi-board-area > .oi-frame[data-oi-type="Ink"] { max-width: none; }
/* bound to a block (On: ^id): drawn over it, out of the flow, letting clicks through to the text under it */
.oi-note.oi-bound { position: relative; }
.oi-note > .oi-frame[data-oi-type="Ink"][data-oi-property-on] { position: absolute; left: 0; top: 0; margin: 0 !important; z-index: 3; pointer-events: none; transform-origin: 0 0; max-width: none; }
/* a file's pages are white paper: ink on them keeps its light-paper colors in dark mode (Text stays dark) */
.oi-board-area[data-oi-document] { --oi-color-text: #1f1d1a; --oi-paint-light: 0; --oi-paint-chroma: 1; }
.oi-board-area[data-oi-document] .oi-ink-under { mix-blend-mode: multiply; opacity: 0.4; }
`;

/** A plain color or a hex code, as it is on this paper; any other name is the theme's (`Text`, `Accent`) or CSS. */
export const paintOf = (context: Pick<RenderContext, 'resolveColor'>): InkPaint => ({ color: (name) => paintOn(name) ?? context.resolveColor(name) ?? 'currentColor' });

let grainCount = 0;

/**
 * A block's drawing, kept line by line: a stroke written, erased, or moved changes only its own part of it, so the
 * thousandth stroke of a page is as quick as the first.
 */
class InkDrawing {
	private svg: SVGSVGElement | undefined;
	private lineList: readonly string[] = [];
	private elementList: (SVGElement | undefined)[] = [];
	private readonly grainMap = new Map<string, string>();

	constructor(private readonly frame: HTMLElement) {
		frame.classList.add('oi-ink');
	}

	draw(block: ResolvedBlock, context: RenderContext): void {
		const read = readInk(block.node, block.body);
		if (!read.box) {
			this.svg = undefined;
			this.lineList = [];
			this.elementList = [];
			this.grainMap.clear();
			this.frame.innerHTML = context.readOnly() ? '' : '<span class="oi-ink-empty" data-oi-s="0"></span>';
			return;
		}
		const svg = this.svg ?? this.begin();
		this.size(svg, read.box);
		const base = paintOf(context);
		const paint: InkPaint = { ...base, grain: (name) => this.grainOf(name, base.color(name)) };
		const { start, end } = commonEnds(this.lineList, read.lineList);
		for (const element of this.elementList.slice(start, this.elementList.length - end)) element?.remove();
		const html = read.strokeList.slice(start, read.strokeList.length - end).map((stroke, index) => (stroke ? strokeSvg(stroke, start + index, paint) : ''));
		const made = this.parse(html);
		const tail = end > 0 ? this.elementList.slice(this.elementList.length - end) : [];
		const elementList = [...this.elementList.slice(0, start), ...made, ...tail];
		// each before the next one of its layer (highlighters lie under the rest)
		const layer = { under: svg.querySelector('.oi-ink-under')!, over: svg.querySelector('.oi-ink-over')! };
		const before: { under: Element | null; over: Element | null } = { under: null, over: null };
		const nameOf = (element: Element): 'under' | 'over' => (element.classList.contains('oi-ink-highlighter') ? 'under' : 'over');
		for (const element of tail) if (element) before[nameOf(element)] ??= element;
		for (const element of [...made].reverse()) {
			if (!element) continue;
			const name = nameOf(element);
			layer[name].insertBefore(element, before[name]);
			before[name] = element;
		}
		if (read.lineList.length !== this.lineList.length) tail.forEach((element, index) => element?.setAttribute('data-oi-line', String(read.lineList.length - end + index)));
		this.lineList = read.lineList;
		this.elementList = elementList;
		// a pencil's grain from where the block's ink starts (its anchor, or the Board's corner), not from where this Ink's
		// box does: the same grain as while it was written, wherever the first stroke began
		const grainAt = `translate(${-(Number(block.node.property.get('X')) || 0)} ${-(Number(block.node.property.get('Y')) || 0)})`;
		for (const pattern of svg.querySelectorAll('defs > pattern')) if (pattern.getAttribute('patternTransform') !== grainAt) pattern.setAttribute('patternTransform', grainAt);
	}

	private begin(): SVGSVGElement {
		this.frame.innerHTML = '<svg class="oi-ink-svg" data-oi-s="0" aria-hidden="true"><defs></defs><g class="oi-ink-under"></g><g class="oi-ink-over"></g></svg>';
		this.lineList = [];
		this.elementList = [];
		this.grainMap.clear();
		return (this.svg = this.frame.firstElementChild as SVGSVGElement);
	}

	private size(svg: SVGSVGElement, box: Box): void {
		const width = String(Math.max(1, Math.ceil(box.maxX)));
		const height = String(Math.max(1, Math.ceil(box.maxY)));
		if (svg.getAttribute('width') === width && svg.getAttribute('height') === height) return;
		svg.setAttribute('width', width);
		svg.setAttribute('height', height);
		svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
	}

	/** Lines' markup as elements, read in one go. */
	private parse(html: readonly string[]): (SVGElement | undefined)[] {
		if (html.every((item) => item === '')) return html.map(() => undefined);
		const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		holder.innerHTML = html.join('');
		const list = [...holder.children] as SVGElement[];
		let next = 0;
		return html.map((item) => (item === '' ? undefined : list[next++]));
	}

	private grainOf(name: string, color: string): string {
		let paint = this.grainMap.get(name);
		if (paint === undefined) {
			const pattern = grainPattern(`oi-grain-${++grainCount}`, color);
			const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			holder.innerHTML = pattern.html;
			this.svg!.querySelector('defs')!.append(...holder.children);
			paint = pattern.paint;
			this.grainMap.set(name, paint);
		}
		return paint;
	}
}

/** Draws a bound Ink (`On: ^id`) over its block: from its anchor, `X` and `Y` in its units, at its scale. */
function placeBound(content: HTMLElement, key: string, context: RenderContext): void {
	const frame = content.parentElement;
	const root = frame?.closest<HTMLElement>('.oi-note');
	const node = context.note.get(key);
	if (!frame || !root || !node) return;
	root.classList.add('oi-bound');
	observeRoot(context.note, root);
	const anchor = anchorOf(context.note, node, root);
	if (anchor === 'Keep') return;
	if (!anchor) {
		frame.style.visibility = 'hidden';
		return;
	}
	const rootRect = root.getBoundingClientRect();
	const x = anchor.x + (Number(node.property.get('X')) || 0) * anchor.scale - rootRect.left;
	const y = anchor.y + (Number(node.property.get('Y')) || 0) * anchor.scale - rootRect.top;
	frame.style.visibility = '';
	frame.style.left = `${x}px`;
	frame.style.top = `${y}px`;
	frame.style.transform = anchor.scale !== 1 ? `scale(${anchor.scale})` : '';
}

export const inkRenderer: Renderer = {
	mount(frame, block, context) {
		installStyle('ink', inkStyle);
		const drawing = new InkDrawing(frame);
		drawing.draw(block, context);
		// bound to a block: drawn over it, and again whenever the note changes, the window resizes, or fonts arrive
		let current = { block, context };
		let stop: (() => void) | undefined;
		const bind = (): void => {
			const bound = current.block.property.get('On') !== undefined;
			if (bound && !stop) stop = watchBound(current.context.note, () => placeBound(frame, current.block.key, current.context));
			else if (!bound && stop) {
				stop();
				stop = undefined;
				const element = frame.parentElement;
				if (element) Object.assign(element.style, { left: '', top: '', transform: '', visibility: '' });
			}
			if (bound) requestAnimationFrame(() => placeBound(frame, current.block.key, current.context));
		};
		bind();
		return {
			update(next, nextContext) {
				current = { block: next, context: nextContext };
				drawing.draw(next, nextContext);
				bind();
				return 'Done';
			},
			destroy() {
				stop?.();
			},
		};
	},
};
