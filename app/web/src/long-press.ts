// A finger held still on a file, a tab, or a tag is a right-click: its menu opens (Rename, Delete, its color, a new
// tab). Android's browsers send that themselves; an iPhone and an iPad send nothing. Blocks have their own (gutter.ts).

/** Where a held finger opens a menu; a tab opens its own when let go, since holding it and moving drags it. */
const holdSelector = '.file-tree, .tab-bar .tab, .search-tag';
const holdMs = 450;

/** A right-click where the finger is, on what it is on; true when something took it. */
export function sendMenu(target: Element, x: number, y: number): boolean {
	return !target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
}

export function setupLongPress(): void {
	let hold: { id: number; x: number; y: number; target: Element; timer: number; ripe: boolean } | undefined;
	let swallow = false;
	const drop = (): void => {
		if (hold) window.clearTimeout(hold.timer);
		hold = undefined;
	};
	document.addEventListener(
		'pointerdown',
		(event) => {
			drop();
			swallow = false;
			const target = event.target as Element;
			if (event.pointerType !== 'touch' || !event.isPrimary || !target.closest(holdSelector) || target.closest('input')) return;
			const begun = { id: event.pointerId, x: event.clientX, y: event.clientY, target, timer: 0, ripe: false };
			begun.timer = window.setTimeout(() => {
				if (hold !== begun) return;
				begun.ripe = true;
				if (target.closest('.tab-bar')) return;
				hold = undefined;
				swallow = sendMenu(target, begun.x, begun.y);
			}, holdMs);
			hold = begun;
		},
		true,
	);
	document.addEventListener('pointermove', (event) => hold?.id === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 8 && drop(), true);
	document.addEventListener(
		'pointerup',
		(event) => {
			if (!hold || event.pointerId !== hold.id) return;
			const { ripe, target, x, y } = hold;
			drop();
			// (its click would only bring that tab to the front)
			if (ripe) swallow = sendMenu(target, x, y);
		},
		true,
	);
	document.addEventListener('pointercancel', drop, true);
	// the browser's own came: not a second one
	document.addEventListener('contextmenu', (event) => event.isTrusted && drop(), true);
	// the finger let go after its menu opened: no click on the file under it
	document.addEventListener(
		'click',
		(event) => {
			if (!swallow) return;
			swallow = false;
			if ((event.target as Element).closest('.menu')) return;
			event.stopPropagation();
			event.preventDefault();
		},
		true,
	);
}
