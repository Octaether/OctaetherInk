// A phone's on-screen keyboard. It lies over the page without making the window smaller, so what is typed in could be
// behind it. While it is up, the root has `data-oi-keyboard`, `--oi-view-height` (what is seen of the window above it), and
// `--oi-keyboard` (how much it covers): the page ends where the keyboard begins (app.css), a card with the field in it
// moves up into what is seen, and a field further down its list is scrolled to. A tap beside a field puts it away.
// And two more habits of a phone's browser kept in hand: its zoom into a field, and a file field it forgets.

/** What takes typing. */
const fieldSelector = 'textarea, select, input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="button"], [type="submit"], [type="file"]), [contenteditable="true"]';
/** A browser's own bars that come and go are less than this; a keyboard is more. */
const leastHeight = 120;
/** What moving a card changes of it. */
const placeList = ['top', 'bottom', 'max-height', 'overflow-y'] as const;

const fieldNow = (): HTMLElement | undefined => {
	const active = document.activeElement;
	return active instanceof HTMLElement && active.matches(fieldSelector) ? active : undefined;
};

/** The card a field is in, when it is one that floats over the page by itself (the sidebar and the dialogs are fitted by app.css). */
function cardOf(field: HTMLElement): HTMLElement | undefined {
	for (let element: HTMLElement | null = field; element && element !== document.body; element = element.parentElement) {
		if (getComputedStyle(element).position === 'fixed') return element.matches('.sidebar, .modal-backdrop') ? undefined : element;
	}
	return undefined;
}

/** Where the typing is: the caret's line in rich text, else the field. */
function placeOf(field: HTMLElement): DOMRect {
	const selection = field.isContentEditable ? document.getSelection() : undefined;
	if (selection && selection.rangeCount > 0 && field.contains(selection.focusNode)) {
		const rect = selection.getRangeAt(0).getBoundingClientRect();
		if (rect.height > 0) return rect;
	}
	return field.getBoundingClientRect();
}

/**
 * iOS zooms the page into a field with small text, and doesn't zoom back. A largest zoom of 1 stops that (Safari still
 * lets you pinch); in the app nothing zooms the whole page, which left black around it: a Board and a plot have their own.
 */
function keepZoom(native: boolean): void {
	const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
	if (!meta || (!native && !apple)) return;
	meta.content += native ? ', minimum-scale=1, maximum-scale=1, user-scalable=no' : ', maximum-scale=1';
	if (native) document.addEventListener('gesturestart', (event) => event.preventDefault(), { passive: false });
}

/**
 * iOS may forget a file field that isn't in the page while you choose (and the file never comes): one made just to ask,
 * as the app's are, waits in the page, out of sight, until you have chosen or not.
 */
function keepFileField(): void {
	const click = HTMLInputElement.prototype.click;
	HTMLInputElement.prototype.click = function (this: HTMLInputElement): void {
		if (this.type === 'file' && !this.isConnected) {
			this.hidden = true;
			document.body.append(this);
			for (const type of ['change', 'cancel'] as const) this.addEventListener(type, () => this.remove(), { once: true });
		}
		click.call(this);
	};
}

export function setupScreenKeyboard(native: boolean): void {
	keepZoom(native);
	keepFileField();
	const view = window.visualViewport;
	if (!view) return;
	const root = document.documentElement;
	/** How each card moved was before, to be put back. */
	const cardMap = new Map<HTMLElement, Record<(typeof placeList)[number], string>>();
	let frame = 0;

	const fit = (): void => {
		const field = fieldNow();
		const covered = Math.round(root.clientHeight - view.height);
		// (a page zoomed in shows less of itself too: no keyboard)
		const shown = field !== undefined && view.scale < 1.05 && covered >= leastHeight;
		root.toggleAttribute('data-oi-keyboard', shown);
		if (!shown || !field) {
			root.style.removeProperty('--oi-view-height');
			root.style.removeProperty('--oi-keyboard');
			for (const [card, was] of cardMap) for (const name of placeList) card.style.setProperty(name, was[name]);
			cardMap.clear();
			return;
		}
		// (a phone's row of keys stands on it, key-row.ts)
		const row = document.querySelector<HTMLElement>('.key-row')?.offsetHeight ?? 0;
		const height = view.height - row;
		root.style.setProperty('--oi-view-height', `${Math.round(height)}px`);
		root.style.setProperty('--oi-keyboard', `${covered + row}px`);
		// iOS pushes the whole window up to show a field: everything in it fits now
		if (window.scrollY !== 0 || view.offsetTop > 0) window.scrollTo(0, 0);
		const card = cardOf(field);
		if (card) liftCard(card, height);
		reveal(field, height);
	};

	const liftCard = (card: HTMLElement, height: number): void => {
		const top = (Number.parseFloat(getComputedStyle(document.querySelector('.app') ?? root).paddingTop) || 0) + 8;
		const rect = card.getBoundingClientRect();
		if (rect.bottom <= height - 8 && rect.top >= top) return;
		if (!cardMap.has(card)) cardMap.set(card, { top: card.style.top, bottom: card.style.bottom, 'max-height': card.style.maxHeight, 'overflow-y': card.style.overflowY });
		// (over a card's own phone layout: the calendar's is at the foot of the window)
		const set = (name: (typeof placeList)[number], value: string): void => card.style.setProperty(name, value, 'important');
		set('max-height', `${Math.round(height - top - 8)}px`);
		if (getComputedStyle(card).overflowY === 'visible') set('overflow-y', 'auto');
		set('bottom', 'auto');
		set('top', `${Math.round(Math.max(top, height - card.getBoundingClientRect().height - 8))}px`);
	};

	/** The field, or the line typed on, scrolled into what is seen of the list, page, or card it is in. */
	const reveal = (field: HTMLElement, height: number): void => {
		for (let box = field.parentElement; box && box !== document.body; box = box.parentElement) {
			if (box.scrollHeight <= box.clientHeight || !/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
			const place = placeOf(field);
			const port = box.getBoundingClientRect();
			const low = Math.min(port.bottom, height) - 12;
			// (one taller than what is seen: its top)
			if (place.bottom > low) box.scrollTop += Math.min(place.bottom - low, place.top - port.top - 12);
			else if (place.top < port.top) box.scrollTop -= port.top - place.top + 12;
			return;
		}
	};

	const update = (): void => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(fit);
	};
	// a field whose text is no prose (a plot's line, a key, a table's formula) is typed as it is: no capitals, no curly
	// quotes, no corrections (said before the keyboard comes up for it)
	for (const type of ['pointerdown', 'focusin'] as const) {
		document.addEventListener(
			type,
			(event) => {
				const field = (event.target as Element | null)?.closest?.('input[spellcheck="false"], textarea[spellcheck="false"]');
				if (!field || field.hasAttribute('autocapitalize') || field.matches('[data-oi-typing="Text"]')) return;
				field.setAttribute('autocapitalize', 'off');
				field.setAttribute('autocorrect', 'off');
			},
			true,
		);
	}
	view.addEventListener('resize', update);
	view.addEventListener('scroll', update);
	document.addEventListener('focusin', update);
	document.addEventListener('focusout', update);

	// a tap beside what is typed in: the keyboard goes, as in any app (a button or another field does its own)
	let press: { x: number; y: number; time: number; field: HTMLElement } | undefined;
	document.addEventListener(
		'pointerdown',
		(event) => {
			const field = fieldNow();
			const target = event.target as Element;
			const aside = field && root.hasAttribute('data-oi-keyboard') && !target.closest(`${fieldSelector}, button, a, label, summary, [role="button"], [role="option"], [role="menuitem"], [data-oi-keep-editor]`);
			press = aside ? { x: event.clientX, y: event.clientY, time: event.timeStamp, field } : undefined;
		},
		true,
	);
	document.addEventListener(
		'pointerup',
		(event) => {
			const was = press;
			press = undefined;
			if (!was || Math.hypot(event.clientX - was.x, event.clientY - was.y) > 8 || event.timeStamp - was.time > 400) return;
			// (after what the tap itself does: it may have opened another block to type in)
			setTimeout(() => document.activeElement === was.field && was.field.blur(), 50);
		},
		true,
	);
	update();
}
