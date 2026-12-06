// Shows where a click will land before you click, as the theme says (Hover.Style): the character under
// the pointer in text and code lit (Character), or a thin bar where the caret will go, before or after
// it (Caret). Math, chemistry, and diagrams light up their own pieces through the same color,
// `--oi-hover`. Only in the Edit view.

import type { RenderHost } from '@octaether/core-render';

export interface HoverHighlightOption {
	host: RenderHost;
	/** On (the Edit view, nothing being dragged). */
	enabled(): boolean;
	/** How: the character lit, a bar at the caret's place, or nothing. */
	style(): 'Character' | 'Caret' | 'None';
}

/** The text position under a point (caretPositionFromPoint, or WebKit's caretRangeFromPoint). */
function caretAt(x: number, y: number): { node: Node; offset: number } | undefined {
	const withPosition = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node; offset: number } | null };
	const position = withPosition.caretPositionFromPoint?.(x, y);
	if (position) return { node: position.offsetNode, offset: position.offset };
	const range = (document as Document & { caretRangeFromPoint?(x: number, y: number): Range | null }).caretRangeFromPoint?.(x, y);
	return range ? { node: range.startContainer, offset: range.startOffset } : undefined;
}

/** The box of the character under the point: the one after the caret, or the one before it. */
function characterRect(node: Text, offset: number, x: number, y: number): DOMRect | undefined {
	for (const at of [offset, offset - 1]) {
		if (at < 0 || at >= node.data.length) continue;
		if (/\s/.test(node.data[at]!)) continue;
		const range = document.createRange();
		range.setStart(node, at);
		range.setEnd(node, at + 1);
		for (const rect of range.getClientRects()) {
			if (x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 1 && y <= rect.bottom + 1 && rect.width > 0) return rect;
		}
	}
	return undefined;
}

/** Where the caret goes at `offset`: the left edge of the character after it on this line, else the right edge of the one before. */
export function caretEdge(node: Text, offset: number, line: DOMRect): number {
	const edgeOf = (at: number, side: 'left' | 'right'): number | undefined => {
		if (at < 0 || at >= node.data.length) return undefined;
		const range = document.createRange();
		range.setStart(node, at);
		range.setEnd(node, at + 1);
		const rect = [...range.getClientRects()].find((item) => item.width > 0 && item.top < line.bottom && item.bottom > line.top);
		return rect ? rect[side] : undefined;
	};
	return edgeOf(offset, 'left') ?? edgeOf(offset - 1, 'right') ?? line.left;
}

export function setupHoverHighlight(option: HoverHighlightOption): { hide(): void } {
	const box = document.createElement('div');
	box.className = 'hover-character';
	box.hidden = true;
	box.setAttribute('aria-hidden', 'true');
	document.getElementById('layer')!.append(box);
	let frame = 0;
	let point: { x: number; y: number } | undefined;

	const hide = (): void => {
		box.hidden = true;
	};

	/** The bar in math: inside a piece written as it shows (12, x), between its characters; else at the piece's nearer edge. */
	const showMathCaret = (target: Element): boolean => {
		const piece = target.closest<HTMLElement>(':is(mi, mn, mo, mtext)[data-oi-s]');
		if (!piece || !option.host.root.contains(piece) || piece.closest('[data-oi-editing], [data-oi-interactive], .oi-read-only')) {
			hide();
			return true;
		}
		const whole = piece.getBoundingClientRect();
		const text = piece.textContent ?? '';
		const start = Number(piece.dataset.oiS);
		const end = piece.dataset.oiE !== undefined ? Number(piece.dataset.oiE) : start + text.length;
		let at = point!.x < whole.left + whole.width / 2 ? whole.left : whole.right;
		const caret = end - start === text.length && text.length > 1 ? caretAt(point!.x, point!.y) : undefined;
		if (caret && caret.node.nodeType === Node.TEXT_NODE && piece.contains(caret.node)) {
			const rect = characterRect(caret.node as Text, caret.offset, point!.x, point!.y);
			if (rect) at = caretEdge(caret.node as Text, caret.offset, rect);
		}
		box.classList.add('caret');
		box.style.left = `${at - 1}px`;
		box.style.top = `${whole.top}px`;
		box.style.width = '2px';
		box.style.height = `${whole.height}px`;
		box.hidden = false;
		return true;
	};

	const update = (): void => {
		frame = 0;
		const style = option.style();
		if (!point || style === 'None' || !option.enabled()) {
			hide();
			return;
		}
		const target = document.elementFromPoint(point.x, point.y);
		// on a Board with its tools out, a click picks the block: no character waits for it
		if (document.documentElement.dataset.oiTool && target?.closest('.oi-board-area, .oi-draw-here, .oi-frame[data-oi-type="Board"]') && !target.closest('[data-oi-entered]')) {
			hide();
			return;
		}
		// math lights its own pieces as Character; as Caret, the bar goes where a click puts the cursor, as in text
		if (style === 'Caret' && target?.closest('math') && showMathCaret(target)) return;
		// text and code pieces that copy their source one to one; math and drawings have their own highlight.
		// Inside a block that handles its own clicks, text it marks `data-oi-text` (a table's picked cell) lights too.
		const own = target?.closest<HTMLElement>('[data-oi-text]');
		const piece = own ?? target?.closest<HTMLElement>('[data-oi-s]');
		const away = own ? target!.closest('math, svg, input, textarea, .oi-read-only') : piece?.hasAttribute('data-oi-e') || piece?.closest('math, svg, [data-oi-editing], [data-oi-interactive], .oi-read-only');
		if (!target || !piece || !option.host.root.contains(piece) || away) {
			hide();
			return;
		}
		// a word that stands for its source as a whole (a month's name, written 11): lit whole, or the bar at its nearer end
		const whole = target.closest<HTMLElement>('[data-oi-whole]');
		if (whole && piece.contains(whole)) {
			const rect = whole.getBoundingClientRect();
			const bar = style === 'Caret';
			box.classList.toggle('caret', bar);
			box.style.left = `${bar ? (point.x < rect.left + rect.width / 2 ? rect.left : rect.right) - 1 : rect.left}px`;
			box.style.top = `${rect.top}px`;
			box.style.width = `${bar ? 2 : rect.width}px`;
			box.style.height = `${rect.height}px`;
			box.hidden = false;
			return;
		}
		const caret = caretAt(point.x, point.y);
		if (!caret || caret.node.nodeType !== Node.TEXT_NODE || !piece.contains(caret.node)) {
			hide();
			return;
		}
		const rect = characterRect(caret.node as Text, caret.offset, point.x, point.y);
		if (!rect) {
			hide();
			return;
		}
		box.classList.toggle('caret', style === 'Caret');
		if (style === 'Caret') {
			// the caret's place: the edge of the character nearer the pointer, as a click puts it
			const at = caretEdge(caret.node as Text, caret.offset, rect);
			box.style.left = `${at - 1}px`;
			box.style.top = `${rect.top}px`;
			box.style.width = '2px';
			box.style.height = `${rect.height}px`;
		} else {
			box.style.left = `${rect.left}px`;
			box.style.top = `${rect.top}px`;
			box.style.width = `${rect.width}px`;
			box.style.height = `${rect.height}px`;
		}
		box.hidden = false;
	};

	document.addEventListener(
		'pointermove',
		(event) => {
			if (event.pointerType !== 'mouse') return;
			point = { x: event.clientX, y: event.clientY };
			if (!frame) frame = requestAnimationFrame(update);
		},
		{ passive: true },
	);
	document.addEventListener('pointerleave', hide);
	document.getElementById('viewContent')?.addEventListener('scroll', hide, { passive: true });
	// a click opens the editor, which has its own caret
	option.host.root.addEventListener('pointerdown', hide);
	return { hide };
}
