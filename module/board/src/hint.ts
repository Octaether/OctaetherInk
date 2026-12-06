// Where what is drawn next would go, shown lightly under the pointer before you draw: the Board it is over, the block of the
// document it would stay with (over it, or from the margin beside it), or the space to draw in that would be made there.

import type { PageView } from '@octaether/core-sdk';
import { anchorAt, blockAround } from './bound';

/** The same box the app draws around the block under the pointer (`.hover-box`), still; with words where a space would be made. */
export const hintStyle = `
.oi-tool-where-word { position: fixed; z-index: 4; transform: translate(-50%, -50%); padding: 1px 7px; border-radius: 999px; background: var(--oi-color-background); color: var(--oi-color-text-muted); font: 11px/1.4 var(--oi-font-ui, var(--oi-font-body)); white-space: nowrap; pointer-events: none; box-shadow: 0 0 0 1px color-mix(in srgb, var(--oi-color-accent) 32%, transparent); }
@media print { .oi-tool-where, .oi-tool-where-word { display: none !important; } }
`;

export interface ToolHint {
	/** `word`: what the space between blocks is for (Draw, Type, Insert). */
	show(view: PageView, area: HTMLElement | undefined, target: Element | null, x: number, y: number, space: () => HTMLElement | undefined, word: string): void;
	hide(): void;
}

export function toolHint(): ToolHint {
	/** Boxes like the block outline (two: the blocks a space would come between), and the words between them. */
	const make = (): HTMLElement => {
		const element = document.createElement('div');
		element.className = 'oi-tool-where hover-box';
		element.dataset.oiToolUi = '';
		element.setAttribute('aria-hidden', 'true');
		return element;
	};
	const boxList = [make(), make()];
	const word = document.createElement('div');
	word.className = 'oi-tool-where-word';
	word.dataset.oiToolUi = '';
	word.setAttribute('aria-hidden', 'true');
	const hide = (): void => {
		for (const element of boxList) element.remove();
		word.remove();
	};
	type Rect = { left: number; top: number; right: number; bottom: number };
	const put = (view: PageView, kind: string, rectList: readonly Rect[]): void => {
		// (only what is seen of the page: not over the tabs or the bars)
		const port = (view.pageElement.closest('.view-content') ?? view.pageElement).getBoundingClientRect();
		boxList.forEach((element, index) => {
			const rect = rectList[index];
			const left = rect ? Math.max(rect.left, port.left + 2) : 0;
			const top = rect ? Math.max(rect.top, port.top + 2) : 0;
			const width = rect ? Math.min(rect.right, port.right - 2) - left : 0;
			const height = rect ? Math.min(rect.bottom, port.bottom - 2) - top : 0;
			if (width < 4 || height < 4) {
				element.remove();
				return;
			}
			element.dataset.kind = kind;
			Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
			if (!element.isConnected) document.body.append(element);
		});
	};
	const around = (rect: DOMRect, by: number): Rect => ({ left: rect.left - by, top: rect.top - by, right: rect.right + by, bottom: rect.bottom + by });
	return {
		hide,
		show(view, area, target, x, y, space, wordText) {
			word.remove();
			if (area) {
				// (one in use has its own outline; over the page a Board is only what is on it)
				if (area === view.noteElement || area.dataset.oiOpen !== undefined || area.offsetWidth === 0) hide();
				else put(view, 'Board', [area.getBoundingClientRect()]);
				return;
			}
			const anchor = anchorAt(view, target, x, y);
			if (anchor) {
				put(view, anchor.kind, [around(anchor.frame.getBoundingClientRect(), 6.5)]);
				return;
			}
			const roll = space();
			if (roll) {
				put(view, 'Board', [roll.getBoundingClientRect()]);
				return;
			}
			// between two blocks: both outlined, and where the space goes said between them
			const { above, below } = blockAround(view, y);
			put(view, 'Space', [above, below].filter((element) => element !== undefined).map((element) => around(element.getBoundingClientRect(), 6.5)));
			const column = view.noteElement.getBoundingClientRect();
			const upper = above?.getBoundingClientRect().bottom ?? y - 12;
			const lower = below?.getBoundingClientRect().top ?? y + 12;
			word.textContent = wordText;
			Object.assign(word.style, { left: `${column.left + column.width / 2}px`, top: `${(upper + lower) / 2}px` });
			document.body.append(word);
		},
	};
}
