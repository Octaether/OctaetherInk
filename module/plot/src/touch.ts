// A finger on a plot: it scrolls the page past it until a tap picks the plot; then it moves what the plot shows, until a tap
// beside it lets go (style.ts: `touch-action` goes with it). A mouse and a pen move it at once.

/** True when a finger is on a plot not picked yet: a tap picks it, and anything else is the page's. */
export function waitsForTap(host: { focused(): boolean; focus(): void }, element: HTMLElement, event: PointerEvent): boolean {
	if (event.pointerType !== 'touch' || host.focused()) return false;
	const { pointerId, clientX, clientY, timeStamp } = event;
	const stop = (): void => {
		element.removeEventListener('pointerup', up);
		element.removeEventListener('pointercancel', stop);
	};
	const up = (now: PointerEvent): void => {
		if (now.pointerId !== pointerId) return;
		stop();
		if (Math.hypot(now.clientX - clientX, now.clientY - clientY) < 10 && now.timeStamp - timeStamp < 400) host.focus();
	};
	element.addEventListener('pointerup', up);
	element.addEventListener('pointercancel', stop);
	return true;
}
