// MathNode → MathML Core. Every element carries data-oi-s / data-oi-e source offsets.

import type { MathNode } from './parse';

export interface EmitOption {
	display: boolean;
	/** The block's Limit: Auto follows `place`; Above stacks every big operator's scripts; Side puts them all at the side. */
	limit?: 'Auto' | 'Above' | 'Side';
	/**
	 * Where big operators' scripts go by default, here (a block or a sentence): sums, products, and lim,
	 * and integrals apart (the settings, else the theme). Not given: as TeX (sums stacked in a block only).
	 */
	place?: { sum: 'Above' | 'Side'; integral: 'Above' | 'Side' };
	resolveColor(value: string): string | undefined;
}

/** The operator at the bottom of a script's base (∫ in `\int\limits`, ∑ under its own scripts). */
function baseOperator(node: MathNode): MathNode {
	return node.kind === 'Script' ? baseOperator(node.base) : node;
}

function escapeXml(text: string): string {
	return text.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);
}

function span(node: MathNode): string {
	return ` data-oi-s="${node.span.start}" data-oi-e="${node.span.end}"`;
}

function isFunction(node: MathNode): boolean {
	if (node.kind === 'Identifier') return node.function === true;
	if (node.kind === 'Script') return isFunction(node.base);
	return false;
}

function fence(text: string, form: 'prefix' | 'postfix' | 'infix'): string {
	return text === '' ? '' : `<mo fence="true" form="${form}" stretchy="true" symmetric="true">${escapeXml(text)}</mo>`;
}

class Emitter {
	constructor(readonly option: EmitOption) {}

	node(node: MathNode): string {
		switch (node.kind) {
			case 'Row': {
				if (node.childList.length === 1) return this.node(node.childList[0]!);
				let inner = '';
				node.childList.forEach((child, index) => {
					inner += this.node(child);
					// U+2061 FUNCTION APPLICATION after a function's name; MathML Core gives it no space, so the thin
					// space TeX puts in "sin x" is its own (none before a bracket: "sin(x)")
					if (isFunction(child) && index < node.childList.length - 1) {
						const next = node.childList[index + 1]!;
						const bracket = next.kind === 'Fenced' || next.kind === 'Space' || (next.kind === 'Operator' && (next.fence === 'Open' || /^[([{|‖⟨⌊⌈]$/.test(next.text)));
						inner += bracket ? '<mo>&#x2061;</mo>' : '<mo rspace="0.1667em">&#x2061;</mo>';
					}
				});
				return `<mrow${span(node)}>${inner}</mrow>`;
			}
			case 'Identifier': {
				const normal = node.normal && [...node.text].length === 1 ? ' mathvariant="normal"' : '';
				return `<mi${span(node)}${normal}>${escapeXml(node.text)}</mi>`;
			}
			case 'Number':
				return `<mn${span(node)}>${escapeXml(node.text)}</mn>`;
			case 'Operator': {
				let attribute = '';
				if (node.stretchy !== undefined) attribute += ` stretchy="${node.stretchy}"`;
				if (node.large) attribute += ' largeop="true" movablelimits="false"';
				if (node.size) attribute += ` symmetric="true" minsize="${node.size}" maxsize="${node.size}"`;
				if (node.fence === 'Middle') attribute += ' fence="true" form="infix"';
				return `<mo${span(node)}${attribute}>${escapeXml(node.text)}</mo>`;
			}
			case 'Text': {
				const style = [node.bold ? 'font-weight: bold' : '', node.italic ? 'font-style: italic' : ''].filter(Boolean).join('; ');
				return `<mtext${span(node)}${style ? ` style="${style}"` : ''}>${escapeXml(node.text)}</mtext>`;
			}
			case 'Space':
				return `<mspace${span(node)} width="${node.width}"></mspace>`;
			case 'Script':
				return this.script(node);
			case 'Fraction': {
				const thickness = node.thickness !== undefined ? ` linethickness="${node.thickness}"` : '';
				const fraction = `<mfrac${span(node)}${thickness}>${this.wrap(node.numerator)}${this.wrap(node.denominator)}</mfrac>`;
				return node.display === undefined ? fraction : `<mstyle displaystyle="${node.display}">${fraction}</mstyle>`;
			}
			case 'Root':
				return node.index
					? `<mroot${span(node)}>${this.wrap(node.base)}${this.wrap(node.index)}</mroot>`
					: `<msqrt${span(node)}>${this.node(node.base)}</msqrt>`;
			case 'Accent': {
				// a line over (under) a group: a rule as wide as it, crisp at any size (style: .oi-overline); a font's
				// stretched bar is built from pieces not every font has
				if (node.stretchy && (node.under ? node.accent === '_' : node.accent === '‾')) return `<mrow${span(node)} class="${node.under ? 'oi-underline' : 'oi-overline'}">${this.node(node.base)}</mrow>`;
				// over one slanted letter, a small accent sits a little right, over the letter's top (TeX's skew); a
				// vector's arrow is drawn small, as TeX's is
				const slanted = !node.under && !node.stretchy && node.base.kind === 'Identifier' && !node.base.normal && [...node.base.text].length === 1;
				// over a short lowercase letter (x, not b) the accent is lifted a little: a math font draws it for a
				// capital's height, and some (Latin Modern, the default) set it into a short letter's top. The lift is the
				// math font's (--oi-math-accent-lift, 0 for a font that places it itself)
				const short = !node.under && !node.stretchy && node.base.kind === 'Identifier' && /^[acemnorsuvwxzαγεηικμνοπρστυχω]$/u.test(node.base.text);
				const shiftX = slanted ? `${node.accent === '˙' || node.accent === '¨' ? 0.14 : node.accent === '→' ? 0.12 : 0.1}em` : '0';
				const shiftY = short ? 'var(--oi-math-accent-lift, -0.1em)' : '0';
				const style = [node.accent === '→' && !node.stretchy ? 'font-size: 0.65em' : '', slanted || short ? `transform: translate(${shiftX}, ${shiftY})` : ''].filter(Boolean).join('; ');
				const accent = `<mo stretchy="${node.stretchy}"${style ? ` style="${style}"` : ''}>${escapeXml(node.accent)}</mo>`;
				return node.under
					? `<munder${span(node)} accentunder="true">${this.wrap(node.base)}${accent}</munder>`
					: `<mover${span(node)} accent="true">${this.wrap(node.base)}${accent}</mover>`;
			}
			case 'Fenced':
				return `<mrow${span(node)}>${fence(node.open, 'prefix')}${this.node(node.child)}${fence(node.close, 'postfix')}</mrow>`;
			case 'Table':
				return this.table(node);
			case 'Style': {
				if (node.display !== undefined) return `<mstyle${span(node)} displaystyle="${node.display}">${this.node(node.child)}</mstyle>`;
				if (node.box) return `<mrow${span(node)} style="border: 1px solid currentColor; padding: 0.15em 0.3em">${this.node(node.child)}</mrow>`;
				const color = node.color !== undefined ? this.option.resolveColor(node.color) : undefined;
				const style = color ? ` style="color: ${escapeXml(color)}"` : '';
				return `<mrow${span(node)}${style}>${this.node(node.child)}</mrow>`;
			}
			case 'Phantom':
				return `<mphantom${span(node)}>${this.node(node.child)}</mphantom>`;
			case 'Error':
				return `<mtext${span(node)} class="oi-math-error" title="${escapeXml(node.message)}">${escapeXml(node.text)}</mtext>`;
		}
	}

	/** Children of fixed-arity elements must be exactly one element; every node emits exactly one. */
	private wrap(node: MathNode): string {
		return this.node(node);
	}

	private script(node: Extract<MathNode, { kind: 'Script' }>): string {
		const under = this.stacked(node);
		const base = this.wrap(node.base);
		const sub = node.sub ? this.wrap(node.sub) : '';
		const sup = node.sup ? this.wrap(node.sup) : '';
		if (node.sub && node.sup) {
			const tag = under ? 'munderover' : 'msubsup';
			return `<${tag}${span(node)}>${base}${sub}${sup}</${tag}>`;
		}
		const tag = node.sub ? (under ? 'munder' : 'msub') : under ? 'mover' : 'msup';
		return `<${tag}${span(node)}>${base}${sub}${sup}</${tag}>`;
	}

	/**
	 * Whether scripts go above and below: as the writer put them (`^^`, `__`, \limits, \nolimits), else
	 * as the block says (Limit), else as the settings or theme say for this kind of operator, here.
	 */
	private stacked(node: Extract<MathNode, { kind: 'Script' }>): boolean {
		if (node.chosen) return node.limit === 'Always';
		// over and under by their nature (\overset, \overbrace, \xrightarrow); plain symbols at the side
		if (node.limit === 'Always') return true;
		const base = baseOperator(node.base);
		const big = node.limit === 'Display' || (base.kind === 'Operator' && base.large === true);
		if (!big) return false;
		if (this.option.limit === 'Above') return true;
		if (this.option.limit === 'Side') return false;
		const integral = base.kind === 'Operator' && base.integral === true;
		const place = this.option.place;
		if (!place) return node.limit === 'Display' && !integral && this.option.display;
		return (integral ? place.integral : place.sum) === 'Above';
	}

	private table(node: Extract<MathNode, { kind: 'Table' }>): string {
		const rowText = node.rowList
			.map((cellList) => {
				const cellText = cellList
					.map((cell, index) => {
						const align = node.columnAlignList[index] ?? 'center';
						let padding = '';
						if (node.spacing === 'Align') padding = index % 2 === 0 ? 'padding-inline-end: 0' : 'padding-inline-start: 0';
						return `<mtd style="text-align: ${align}${padding ? `; ${padding}` : ''}">${this.node(cell)}</mtd>`;
					})
					.join('');
				return `<mtr>${cellText}</mtr>`;
			})
			.join('');
		const display = node.spacing === 'Matrix' ? '' : ' displaystyle="true"';
		const table = `<mtable${span(node)}${display} class="oi-math-table-${node.spacing.toLowerCase()}">${rowText}</mtable>`;
		if (!node.open && !node.close) return table;
		return `<mrow>${fence(node.open, 'prefix')}${table}${fence(node.close, 'postfix')}</mrow>`;
	}
}

export function toMathML(root: MathNode, option: EmitOption): string {
	const display = option.display ? ' display="block"' : '';
	return `<math class="oi-math"${display}>${new Emitter(option).node(root)}</math>`;
}
