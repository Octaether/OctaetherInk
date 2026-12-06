// What draws a TikZ block: the TikZ subset parsed and drawn as SVG, labels with $math$. Loaded the first
// time a TikZ block is drawn (index.ts: lazyCode), or when the page is idle.

import { type RenderContext, type RenderHandle, type ResolvedBlock, escapeHtml, t } from '@octaether/core-sdk';
import { renderDiagram } from './render';
import { parseTikz } from './tikz';

/**
 * A node label: TikZ writes math as `$x$`, so those parts go to the Math renderer and the rest is
 * text (Markdown and `{Type: …}` inline blocks), each keeping its source offset.
 */
function renderLabel(content: string, offset: number, context: RenderContext): string {
	let html = '';
	let at = 0;
	const text = (end: number): void => {
		if (end > at) html += context.renderInline('Text', content.slice(at, end), new Map(), offset + at) ?? escapeHtml(content.slice(at, end));
	};
	for (let index = 0; index < content.length; index++) {
		if (content[index] === '\\') {
			index++;
			continue;
		}
		if (content[index] !== '$') continue;
		const close = content.indexOf('$', index + 1);
		if (close < 0) break;
		text(index);
		const tex = content.slice(index + 1, close);
		html += context.renderInline('Math', tex, new Map(), offset + index + 1) ?? escapeHtml(`$${tex}$`);
		at = close + 1;
		index = close;
	}
	text(content.length);
	return html;
}

function draw(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): void {
	if (block.body.trim() === '') {
		frame.innerHTML = `<p data-oi-s="0" style="margin:0;color:var(--oi-color-text-muted)">${t('Write TikZ, such as')} <code>\\draw[->] (0,0) -- (2,1);</code></p>`;
		return;
	}
	const diagram = parseTikz(block.body);
	const scale = Number.parseFloat(String(context.setting('TikZ.Scale') ?? '100%')) / 100;
	const html = renderDiagram(diagram, {
		scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
		resolveColor: context.resolveColor,
		renderLabel: (content, offset) => renderLabel(content, offset, context),
	});
	const showProblem = context.setting('TikZ.ShowProblem') !== false;
	const problem = diagram.problemList.length
		? showProblem
			? `<div class="oi-tikz-problem" data-oi-problem>${escapeHtml(diagram.problemList.map((item) => item.message).join(' · '))}</div>`
			: '<span data-oi-problem hidden></span>'
		: '';
	frame.innerHTML = `<div class="oi-tikz">${html}</div>${problem}`;
}

/** A TikZ block drawn, and drawn again as it changes. */
export function mountTikz(frame: HTMLElement, block: ResolvedBlock, context: RenderContext): RenderHandle {
	draw(frame, block, context);
	return {
		update(next, nextContext) {
			draw(frame, next, nextContext);
			return 'Done';
		},
	};
}
