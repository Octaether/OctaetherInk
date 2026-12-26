// The wheel over hours that scroll in a box of their own: the hours first, then the page, as one motion. A
// browser keeps a turn of the wheel to the box it began in, so at the last hour it would stop dead until you
// pause. A turn that began outside the box stays the page's (reading past a calendar doesn't get caught in it).

/** How long without a wheel event ends a turn (as long as browsers keep one to its box). */
const turnGap = 500;
/** A wheel's notch is this much at once; less is a touchpad, which moves smoothly by itself. */
const notchLeast = 40;
/** How fast a notch eases out (ms). */
const ease = 55;

let lastAt = -Infinity;
/** Where the turn of the wheel going on began. */
let beganAt: EventTarget | null = null;
let watching = false;
function watchTurn(): void {
	if (watching) return;
	watching = true;
	document.addEventListener(
		'wheel',
		(event) => {
			if (event.timeStamp - lastAt > turnGap) beganAt = event.target;
			lastAt = event.timeStamp;
		},
		{ capture: true, passive: true },
	);
}

/** `root`'s box (found anew each time: drawing the calendar again replaces it) and the page around it. */
export function flowWheel(root: HTMLElement, boxOf: () => HTMLElement | null, pageOf: () => HTMLElement | undefined): () => void {
	watchTurn();
	let pending = 0;
	let smooth = false;
	/** The turn began beside the hours: all of it is the page's. */
	let past = false;
	let frame = 0;
	let frameAt = 0;
	/** Moves by whole pixels: the box as far as it goes, the rest to the page. False: neither has room. */
	const move = (step: number): boolean => {
		const box = boxOf();
		if (!box) return false;
		const room = past ? 0 : step > 0 ? Math.max(0, Math.floor(box.scrollHeight - box.clientHeight - box.scrollTop)) : -Math.floor(box.scrollTop);
		const own = step > 0 ? Math.min(step, room) : Math.max(step, room);
		if (own) box.scrollTop += own;
		const rest = step - own;
		if (!rest) return true;
		const page = pageOf();
		if (!page) return own !== 0;
		const before = page.scrollTop;
		page.scrollTop = before + rest;
		return own !== 0 || Math.abs(page.scrollTop - before) >= 0.5;
	};
	const run = (now: number): void => {
		frame = 0;
		const part = smooth ? 1 - Math.exp(-Math.max(1, now - frameAt) / ease) : 1;
		frameAt = now;
		const size = Math.min(Math.trunc(Math.abs(pending)), Math.max(1, Math.round(Math.abs(pending) * part)));
		if (size === 0) return;
		const step = Math.sign(pending) * size;
		pending -= step;
		if (!move(step)) pending = 0;
		else if (Math.abs(pending) >= 1) frame = requestAnimationFrame(run);
	};
	const onWheel = (event: WheelEvent): void => {
		// zoom, sideways, and Alt (which steps out to the block around) aren't this
		if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.deltaY === 0) return;
		const box = boxOf();
		if (!box || !(event.target instanceof Node) || !box.contains(event.target)) return;
		// nothing scrolls inside (the whole day): the browser's own
		if (box.scrollHeight - box.clientHeight <= 1) return;
		// a turn begun beside the hours (on the page, on the bar) goes on past them; one the browser won't give up it keeps to the page itself
		const beside = beganAt instanceof Node && beganAt.isConnected && !box.contains(beganAt);
		if (beside && !event.cancelable) return;
		if (beside !== past) pending = 0;
		past = beside;
		if (event.cancelable) event.preventDefault();
		const delta = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? box.clientHeight : 1);
		if (Math.sign(delta) !== Math.sign(pending)) pending = 0;
		pending += delta;
		smooth = Math.abs(delta) >= notchLeast && !matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!frame) {
			frameAt = performance.now();
			frame = requestAnimationFrame(run);
		}
	};
	root.addEventListener('wheel', onWheel, { passive: false });
	// a press takes hold of it where it is
	const stop = (): void => void (pending = 0);
	document.addEventListener('pointerdown', stop, true);
	return () => {
		cancelAnimationFrame(frame);
		root.removeEventListener('wheel', onWheel);
		document.removeEventListener('pointerdown', stop, true);
	};
}
