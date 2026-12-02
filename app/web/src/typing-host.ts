// Typing help in every field: a field says what it is for (`data-oi-typing`: Math, Plot, Text), and the add-ons
// of the modules that are on (Math's \ list and shortcuts) get its keys and what is typed in it. A field is an
// input, a textarea, or a text field from the app (plain or live): add-ons see them all as one TypingField.
// Loaded when the first such field takes the focus; each add-on loads when a field of its kind first does.

import { fieldCaretRect } from '@octaether/core-edit';
import type { Registry } from '@octaether/core-render';
import type { PropertyValue } from '@octaether/core-format';
import { type PopupMenu, type TypingAddOn, type TypingField, type TypingKind, textFieldOf } from '@octaether/core-sdk';

export interface TypingHostOption {
	registry: Registry;
	menu(): PopupMenu | undefined;
	setting(id: string): PropertyValue | undefined;
}

const kindList: readonly TypingKind[] = ['Math', 'Plot', 'Text', 'Note'];
const kindOf = (element: HTMLElement): TypingKind | undefined => {
	const kind = element.dataset.oiTyping as TypingKind | undefined;
	return kind && kindList.includes(kind) ? kind : undefined;
};

export function installTypingHost(option: TypingHostOption): void {
	const loaded = new Map<string, TypingAddOn | Promise<unknown>>();
	/** A change an add-on makes fires the field's own input event: not typing to hand back to the add-ons. */
	let busy = false;

	/** The add-ons for a kind of field, loading any not loaded yet (they help from the next key on). */
	const addOnList = (kind: TypingKind): TypingAddOn[] => {
		const list: TypingAddOn[] = [];
		for (const { name, typing } of option.registry.typingList()) {
			if (!typing.kindList.includes(kind)) continue;
			const addOn = loaded.get(name);
			if (addOn === undefined) {
				loaded.set(
					name,
					typing.load({ setting: option.setting, menu: option.menu() }).then(
						(made) => loaded.set(name, made),
						() => loaded.delete(name),
					),
				);
			} else if (!(addOn instanceof Promise)) list.push(addOn);
		}
		return list;
	};

	/** The field an event is from, for add-ons; `input`: an input event, said by the field's own box. */
	const fieldOf = (target: EventTarget | null, input: boolean): TypingField | undefined => {
		if (!(target instanceof Element)) return undefined;
		const textField = textFieldOf(target);
		if (textField) {
			// the live editor's content also sends the browser's input events: the field's box says what was typed
			if (input ? target !== textField.element : !textField.focusElement.contains(target)) return undefined;
			const kind = kindOf(textField.element);
			if (!kind) return undefined;
			return {
				kind,
				focusElement: textField.focusElement,
				get value() {
					return textField.value;
				},
				get selectionStart() {
					return textField.selectionStart;
				},
				get selectionEnd() {
					return textField.selectionEnd;
				},
				setSelectionRange: (start, end) => textField.setSelectionRange(start, end),
				setRangeText: (text, start, end, select) => textField.setRangeText(text, start, end, select),
				changed: () => textField.changed(),
				caretRect: (at) => textField.caretRect(at) ?? textField.element.getBoundingClientRect(),
				focus: () => textField.focus(),
			};
		}
		if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return undefined;
		const kind = kindOf(target);
		if (!kind) return undefined;
		const element = target;
		return {
			kind,
			focusElement: element,
			get value() {
				return element.value;
			},
			get selectionStart() {
				return element.selectionStart ?? element.value.length;
			},
			get selectionEnd() {
				return element.selectionEnd ?? element.value.length;
			},
			setSelectionRange: (start, end) => element.setSelectionRange(start, end),
			setRangeText: (text, start, end, select) => element.setRangeText(text, start, end, select),
			changed: () => element.dispatchEvent(new Event('input', { bubbles: true })),
			caretRect: (at) => fieldCaretRect(element, at),
			focus: () => element.focus(),
		};
	};

	const run = (work: () => void): void => {
		busy = true;
		try {
			work();
		} finally {
			busy = false;
		}
	};

	document.addEventListener(
		'input',
		(event) => {
			if (busy) return;
			const field = fieldOf(event.target, true);
			if (!field) return;
			const input = event as InputEvent;
			const said = { inputType: input.inputType ?? '', data: input.data ?? null };
			run(() => {
				for (const addOn of addOnList(field.kind)) addOn.input?.(field, said);
			});
		},
		true,
	);

	document.addEventListener(
		'keydown',
		(event) => {
			if (event.defaultPrevented || event.isComposing) return;
			const field = fieldOf(event.target, false);
			if (!field) return;
			run(() => {
				for (const addOn of addOnList(field.kind)) {
					if (!addOn.key?.(field, event)) continue;
					event.preventDefault();
					event.stopPropagation();
					return;
				}
			});
		},
		true,
	);

	// a field left: its add-ons put away what goes with it (the \ list), unless the focus came back
	document.addEventListener('focusout', (event) => {
		const field = fieldOf(event.target, false);
		if (!field) return;
		setTimeout(() => {
			if (document.activeElement === field.focusElement) return;
			for (const addOn of addOnList(field.kind)) addOn.leave?.(field);
		}, 0);
	});

	// the add-ons of the field that brought this in start loading now
	const first = fieldOf(document.activeElement, false);
	if (first) addOnList(first.kind);
}
