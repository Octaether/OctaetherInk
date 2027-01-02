// A scroll box that doesn't jump when what it holds gets shorter. The browser pulls the view up when the
// end of the content rises past it (a shorter part of the theme editor, a folder closed, a block folded),
// so everything you were looking at moves. Here the length that went stays as empty space at the end, so
// the view stays where it was, and that space goes as you scroll up into the content, as a longer part
// just adds to the end. Code that means to go somewhere else (another page of Setting, another note, another
// vault) says so with `scrollBoxTo`.

/** What keeps a box's length, by the box. */
const holdMap = new WeakMap<HTMLElement, ScrollHold>();

/**
 * Each held box noting where its view is, at the start of every press, click, and key: what changes the
 * content comes after, and a scroll event may not have come yet (a page drawing no frames sends none).
 */
const noteSet = new Set<() => void>();
let noting = false;
function noteAll(): void {
	for (const note of noteSet) note();
}

export interface ScrollHold {
	/** Goes to `top` on purpose: the space kept before goes (only what `top` needs while the content is still coming stays). */
	jump(top: number): void;
	stop(): void;
}

/** Keeps a box's length when what it holds gets shorter (see above). */
export function holdScroll(box: HTMLElement): ScrollHold {
	const existing = holdMap.get(box);
	if (existing) return existing;
	/** Where the view was last, and the empty space kept at the end (drawn by `.scroll-hold::after`). */
	let held = box.scrollTop;
	let extra = 0;
	box.classList.add('scroll-hold');
	const setExtra = (value: number): void => {
		// rounded up: half a pixel short of room and the view slips by one
		const next = Math.max(0, Math.ceil(value - 0.01));
		if (next === extra) return;
		extra = next;
		if (extra) box.style.setProperty('--oi-scroll-hold', `${extra}px`);
		else box.style.removeProperty('--oi-scroll-hold');
	};
	/** The content's own height, without the space kept. */
	const contentHeight = (): number => box.scrollHeight - extra;
	/**
	 * The view at `top`, with room enough at the end. A content shorter than the box reads as the box's
	 * height, so the room is checked where the view landed and made up if short.
	 */
	const reach = (top: number): void => {
		// the top needs no room
		setExtra(top <= 0 ? 0 : top + box.clientHeight - contentHeight());
		box.scrollTop = top;
		if (box.scrollTop < top - 0.5) {
			setExtra(extra + top - box.scrollTop);
			box.scrollTop = top;
		}
		held = box.scrollTop;
	};
	/** Only as much space as the view needs where it is now. */
	const trim = (): void => {
		if (extra) setExtra(Math.min(extra, box.scrollTop + box.clientHeight - contentHeight()));
	};
	// what it holds changed: if the view was pulled up because the content got shorter, it goes back, the
	// length that went kept at the end; else the space no longer needed goes
	const keep = (): void => {
		if (box.clientHeight === 0) return;
		const top = box.scrollTop;
		const max = box.scrollHeight - box.clientHeight;
		// pulled up by as little as a pixel counts (more than half of one: not a fraction's rounding)
		if (held > top + 0.5 && top >= max - 1) {
			reach(held);
			return;
		}
		trim();
		held = box.scrollTop;
	};
	const onScroll = (): void => {
		trim();
		held = box.scrollTop;
	};
	const mutation = new MutationObserver(keep);
	mutation.observe(box, { childList: true, subtree: true, characterData: true });
	const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(keep) : undefined;
	resize?.observe(box);
	box.addEventListener('scroll', onScroll, { passive: true });
	const note = (): void => {
		if (box.isConnected) held = box.scrollTop;
	};
	// What a press in a block that draws itself changes (an event's notes opening under a calendar) moves nothing above
	// it. Safari's scroll anchoring, there to keep the view while blocks above take their real size, takes a part of the
	// calendar drawn anew for one that moved, and the page jumped by a screen or two: none while such a press does its work
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	const onPress = (event: Event): void => {
		if (!(event.target as Element).closest('[data-oi-interactive]:not(button)')) return;
		box.style.setProperty('overflow-anchor', 'none');
		clearTimeout(pressTimer);
		pressTimer = setTimeout(() => box.style.removeProperty('overflow-anchor'), 500);
	};
	for (const type of ['pointerdown', 'click'] as const) box.addEventListener(type, onPress, true);
	noteSet.add(note);
	if (!noting) {
		noting = true;
		for (const type of ['pointerdown', 'click', 'keydown']) document.addEventListener(type, noteAll, true);
	}
	const hold: ScrollHold = {
		jump(top) {
			// the content may still be coming (the theme editor a moment after its page): room for `top` meanwhile
			reach(top);
		},
		stop() {
			mutation.disconnect();
			resize?.disconnect();
			box.removeEventListener('scroll', onScroll);
			noteSet.delete(note);
			for (const type of ['pointerdown', 'click'] as const) box.removeEventListener(type, onPress, true);
			clearTimeout(pressTimer);
			box.style.removeProperty('overflow-anchor');
			setExtra(0);
			box.classList.remove('scroll-hold');
			holdMap.delete(box);
		},
	};
	holdMap.set(box, hold);
	return hold;
}

/** Scrolls a box to `top` on purpose (its kept length, if any, goes). */
export function scrollBoxTo(box: HTMLElement, top: number): void {
	const hold = holdMap.get(box);
	if (hold) hold.jump(top);
	else box.scrollTop = top;
}
