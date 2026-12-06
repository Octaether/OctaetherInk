// A Masonry wall laid out (`Board {Arrange: Masonry}`): cards in columns. Loaded with the first wall.

import type { PropertyValue } from '@octaether/core-format';
import type { ChildFrame, ResolvedBlock } from '@octaether/core-sdk';

/** The column a card asks for (`Lane: 2`, from 1), when there are that many; none: the shortest. */
export const ownColumn = (property: ReadonlyMap<string, PropertyValue>, count: number): number | undefined => {
	const value = property.get('Lane');
	return typeof value === 'number' && value >= 1 && value <= count ? Math.floor(value) - 1 : undefined;
};

/** Lays a Masonry Board out: cards in columns, each to the one it asks for or the shortest, in order. */
export function layoutMasonry(area: HTMLElement, container: ResolvedBlock, childList: readonly ChildFrame[], toPx: (value: PropertyValue | undefined, emPx: number) => number | undefined): void {
	area.classList.add('oi-masonry');
	const emPx = Number.parseFloat(getComputedStyle(area).fontSize) || 16;
	const gap = toPx(container.property.get('Gap'), emPx) ?? 12;
	const wanted = Math.max(4 * emPx, toPx(container.property.get('ColumnWidth'), emPx) ?? 15 * emPx);
	const available = area.clientWidth || area.parentElement?.clientWidth || wanted;
	const count = Math.max(1, Math.floor((available + gap) / (wanted + gap)));
	const width = (available - gap * (count - 1)) / count;
	const heightList = Array.from({ length: count }, () => 0);
	area.dataset.oiWall = `${count} ${width} ${gap}`;
	// every card at its width first, so each height is read once
	for (const child of childList) child.element.style.width = `${width}px`;
	const put = (element: HTMLElement, height: number, column: number): void => {
		element.style.left = `${column * (width + gap)}px`;
		element.style.top = `${heightList[column]!}px`;
		element.dataset.oiColumn = String(column);
		heightList[column] = heightList[column]! + height + gap;
	};
	// a card being dragged (the app says where it would go now): an empty slot its size there. Every other card stays in its
	// column meanwhile, so only the ones under the slot make room
	const [slotColumn, beforeKey, slotHeight, dragKey] = (area.dataset.oiSlot ?? '').split('|');
	let slot = area.querySelector<HTMLElement>(':scope > .oi-masonry-slot');
	if (!slotColumn) slot?.remove();
	else if (!slot) {
		slot = document.createElement('div');
		slot.className = 'oi-masonry-slot';
		slot.setAttribute('aria-hidden', 'true');
		area.append(slot);
	}
	if (slot && slotColumn) {
		Object.assign(slot.style, { width: `${width}px`, height: `${slotHeight}px` });
		for (const child of childList) {
			// (its copy follows the pointer)
			child.element.style.visibility = child.key === dragKey ? 'hidden' : '';
			if (child.key === dragKey) continue;
			if (child.key === beforeKey) put(slot, Number(slotHeight), Number(slotColumn));
			put(child.element, child.element.offsetHeight, Math.min(count - 1, Number(child.element.dataset.oiColumn) || 0));
		}
		if (!beforeKey) put(slot, Number(slotHeight), Math.min(count - 1, Number(slotColumn)));
	} else {
		for (const child of childList) {
			if (child.element.style.visibility) child.element.style.visibility = '';
			put(child.element, child.element.offsetHeight, ownColumn(child.property, count) ?? heightList.indexOf(Math.min(...heightList)));
		}
	}
	area.style.height = `${Math.max(0, Math.max(...heightList) - gap)}px`;
}

