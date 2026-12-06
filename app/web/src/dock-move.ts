// The Dock theme's ribbon (a floating bar of the app's buttons) goes to any side of the window: its dots are dragged, the dock
// follows the pointer, the four places it can go show, and it stands or lies as it would at the one the pointer comes near;
// let go, it goes there. The place belongs to the theme: its Layout part says where it starts (Dock side), and where you
// drag it is kept for that theme (main.ts, chrome-theme.ts).

export type DockSide = 'Bottom' | 'Top' | 'Left' | 'Right';
const sideList: readonly DockSide[] = ['Bottom', 'Top', 'Left', 'Right'];

const farFrom = (rect: DOMRect, x: number, y: number): number => Math.hypot(Math.max(rect.left - x, 0, x - rect.right), Math.max(rect.top - y, 0, y - rect.bottom));

/** The grip pressed: the dock follows the pointer to the side it comes near; \`done\` gets that side (loaded with the first drag). */
export function dragDock(event: PointerEvent, done: (side: DockSide) => void): void {
	const root = document.documentElement;
	const ribbon = document.querySelector<HTMLElement>('.ribbon');
	const grip = ribbon?.querySelector<HTMLElement>('.ribbon-grip');
	if (!ribbon || !grip) return;
	const from = (root.dataset.oiDockside ?? 'Bottom') as DockSide;
	// where it would be at each side, as it is drawn there
	const rectOf = new Map<DockSide, DOMRect>();
	for (const side of sideList) {
		root.dataset.oiDockside = side;
		rectOf.set(side, ribbon.getBoundingClientRect());
	}
	root.dataset.oiDockside = from;
	const stripList = sideList.map((side) => {
		const strip = document.createElement('div');
		strip.className = 'ribbon-place';
		const rect = rectOf.get(side)!;
		Object.assign(strip.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
		strip.toggleAttribute('data-now', side === from);
		document.body.append(strip);
		return { side, strip };
	});
	let now = from;
	const last = { x: event.clientX, y: event.clientY };
	/** The dock itself under the pointer, held by its dots, as it stands at the side it would go to. */
	const follow = (): void => {
		Object.assign(ribbon.style, { left: '0px', top: '0px', right: 'auto', bottom: 'auto', translate: 'none' });
		const own = ribbon.getBoundingClientRect();
		const dots = grip.getBoundingClientRect();
		Object.assign(ribbon.style, { left: `${last.x - (dots.left - own.left) - dots.width / 2}px`, top: `${last.y - (dots.top - own.top) - dots.height / 2}px` });
	};
	ribbon.dataset.oiHeld = '';
	follow();
	const move = (moved: PointerEvent): void => {
		if (moved.buttons === 0) {
			end(now);
			return;
		}
		last.x = moved.clientX;
		last.y = moved.clientY;
		const near = sideList.reduce((best, side) => (farFrom(rectOf.get(side)!, last.x, last.y) < farFrom(rectOf.get(best)!, last.x, last.y) ? side : best), now);
		if (near !== now && farFrom(rectOf.get(near)!, last.x, last.y) < farFrom(rectOf.get(now)!, last.x, last.y) - 24) {
			now = near;
			root.dataset.oiDockside = now;
			for (const { side, strip } of stripList) strip.toggleAttribute('data-now', side === now);
		}
		follow();
	};
	const up = (ended: PointerEvent): void => end(ended.type === 'pointercancel' ? from : now);
	const leave = (): void => end(now);
	const key = (pressed: KeyboardEvent): void => {
		if (pressed.key !== 'Escape') return;
		pressed.stopPropagation();
		end(from);
	};
	const end = (side: DockSide): void => {
		window.removeEventListener('pointermove', move, true);
		window.removeEventListener('pointerup', up, true);
		window.removeEventListener('pointercancel', up, true);
		window.removeEventListener('blur', leave);
		window.removeEventListener('keydown', key, true);
		for (const { strip } of stripList) strip.remove();
		delete ribbon.dataset.oiHeld;
		for (const name of ['left', 'top', 'right', 'bottom', 'translate']) ribbon.style.removeProperty(name);
		root.dataset.oiDockside = side;
		if (side !== from) done(side);
		// (what keeps clear of it moves too: the Board's tools)
		window.dispatchEvent(new Event('resize'));
	};
	window.addEventListener('pointermove', move, true);
	window.addEventListener('pointerup', up, true);
	window.addEventListener('pointercancel', up, true);
	window.addEventListener('blur', leave);
	window.addEventListener('keydown', key, true);
}
