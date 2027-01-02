// The plain text field: a textarea that grows with its text. Used until the live editor has loaded,
// where it can't load, and when Setting turns live preview off.

import { type TextField, type TextFieldEngine, type TextFieldOption, registerTextField } from '@octaether/core-sdk';

/** Where a position is drawn in an input or a textarea, in the window: measured on a copy of its text. */
export function fieldCaretRect(field: HTMLInputElement | HTMLTextAreaElement, at: number): { left: number; top: number; bottom: number } {
	const style = getComputedStyle(field);
	const mirror = document.createElement('div');
	for (const name of ['font', 'letter-spacing', 'word-spacing', 'text-transform', 'text-indent', 'padding', 'border', 'box-sizing', 'line-height', 'tab-size'] as const) mirror.style.setProperty(name, style.getPropertyValue(name));
	const rect = field.getBoundingClientRect();
	const line = field instanceof HTMLInputElement;
	Object.assign(mirror.style, { position: 'fixed', visibility: 'hidden', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, whiteSpace: line ? 'pre' : 'pre-wrap', overflowWrap: 'break-word' });
	mirror.textContent = field.value.slice(0, at);
	const mark = document.createElement('span');
	mark.textContent = '\u200b';
	mirror.append(mark);
	document.body.append(mirror);
	const markRect = mark.getBoundingClientRect();
	mirror.remove();
	const left = Math.min(markRect.left - field.scrollLeft, rect.right);
	// a one-line field (a plot's line) centers its text: its own edges are the line's
	return line ? { left, top: rect.top, bottom: rect.bottom } : { left, top: markRect.top - field.scrollTop, bottom: markRect.bottom - field.scrollTop };
}

class PlainField implements TextField {
	readonly element: HTMLTextAreaElement;

	constructor(option: TextFieldOption) {
		const textarea = document.createElement('textarea');
		this.element = textarea;
		textarea.className = option.className;
		textarea.value = option.text;
		textarea.rows = 1;
		textarea.spellcheck = option.spellcheck;
		// (math, code, and the like: no capitals and no corrections by a phone's keyboard)
		textarea.setAttribute('autocapitalize', option.preview ? 'sentences' : 'off');
		textarea.setAttribute('autocorrect', option.preview ? 'on' : 'off');
		textarea.setAttribute('aria-label', option.label);
		if (option.typing) textarea.dataset.oiTyping = option.typing;
		textarea.addEventListener('input', () => {
			this.resize();
			option.onChange();
		});
		textarea.addEventListener('keydown', (event) => option.onKey(event));
		textarea.addEventListener('blur', (event) => option.onBlur(event.relatedTarget as Element | null));
		registerTextField(this);
	}

	get focusElement(): HTMLElement {
		return this.element;
	}

	get value(): string {
		return this.element.value;
	}

	get selectionStart(): number {
		return this.element.selectionStart;
	}

	get selectionEnd(): number {
		return this.element.selectionEnd;
	}

	setSelectionRange(start: number, end: number): void {
		this.element.setSelectionRange(start, end);
	}

	setRangeText(text: string, start: number, end: number, select: 'end' | 'select' | 'preserve' = 'preserve'): void {
		this.element.setRangeText(text, start, end, select);
		this.resize();
	}

	setValue(text: string): void {
		if (this.element.value === text) return;
		this.element.value = text;
		this.resize();
	}

	changed(): void {
		this.element.dispatchEvent(new Event('input', { bubbles: true }));
	}

	focus(option?: FocusOptions): void {
		this.element.focus(option);
	}

	hasFocus(): boolean {
		return document.activeElement === this.element;
	}

	caretRect(at: number): { left: number; top: number; bottom: number } {
		return fieldCaretRect(this.element, at);
	}

	selectionRect(): DOMRect {
		return this.element.getBoundingClientRect();
	}

	atEdge(direction: -1 | 1): boolean {
		const { value, selectionStart, selectionEnd } = this.element;
		return direction < 0 ? !value.slice(0, selectionStart).includes('\n') : !value.slice(selectionEnd).includes('\n');
	}

	refresh(): void {
		this.resize();
	}

	destroy(): void {
		this.element.remove();
	}

	private resize(): void {
		const field = this.element;
		field.style.height = 'auto';
		field.style.height = `${field.scrollHeight}px`;
	}
}

export const plainFieldEngine: TextFieldEngine = {
	create: (option) => new PlainField(option),
};
