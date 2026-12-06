import { walkNode } from '@octaether/core-format';
import { type BlockTypeDefinition, type ModuleDefinition, type RenderContext, type StatusContext, escapeHtml, loadAssetImage, t } from '@octaether/core-sdk';
import { countWord, headingLevel, listShape, markdownPlainText, renderInline, renderMarkdown, toggleCalloutFold, toggleTask } from './markdown';

export { escapeHtml } from '@octaether/core-sdk';
export {
	countWord,
	headingLevel,
	inlineMathClose,
	inlineStyle,
	listShape,
	markdownPlainText,
	readInlineBlock,
	renderInline,
	renderMarkdown,
	safeUrl,
	toggleCalloutFold,
	toggleTask,
	type ListShape,
	type MarkdownOption,
} from './markdown';

const textStyle = `
.oi-text > :first-child { margin-top: 0; }
.oi-text > :last-child { margin-bottom: 0; }
.oi-text p { margin: 0; min-height: 1.6em; }
.oi-text h1, .oi-text h2, .oi-text h3, .oi-text h4, .oi-text h5, .oi-text h6 { color: var(--oi-text-heading, inherit); line-height: 1.3; margin: 0; font-family: var(--oi-font-heading, inherit); font-weight: var(--oi-heading-weight, 650); letter-spacing: var(--oi-heading-spacing, normal); text-transform: var(--oi-heading-case, none); }
.oi-text h1, .oi-text h2 { padding-bottom: calc(var(--oi-heading-rule, 0px) * 5); border-bottom: var(--oi-heading-rule, 0px) solid color-mix(in srgb, currentColor 75%, transparent); }
/* each level its own size, color, and weight when the theme gives them (Heading.H2.Size), else the shared ones */
.oi-text h1 { font-size: var(--oi-heading-h1-size, 1.8em); color: var(--oi-heading-h1-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h1-weight, var(--oi-heading-weight, 650)); }
.oi-text h2 { font-size: var(--oi-heading-h2-size, 1.45em); color: var(--oi-heading-h2-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h2-weight, var(--oi-heading-weight, 650)); }
.oi-text h3 { font-size: var(--oi-heading-h3-size, 1.2em); color: var(--oi-heading-h3-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h3-weight, var(--oi-heading-weight, 650)); }
.oi-text h4 { font-size: var(--oi-heading-h4-size, 1em); color: var(--oi-heading-h4-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h4-weight, var(--oi-heading-weight, 650)); }
.oi-text h5 { font-size: var(--oi-heading-h5-size, 1em); color: var(--oi-heading-h5-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h5-weight, var(--oi-heading-weight, 650)); }
.oi-text h6 { font-size: var(--oi-heading-h6-size, 1em); color: var(--oi-heading-h6-color, var(--oi-text-heading, inherit)); font-weight: var(--oi-heading-h6-weight, var(--oi-heading-weight, 650)); }
.oi-frame.oi-heading:not(:first-child) { margin-top: 0.6em; }
.oi-text a { color: var(--oi-text-link, var(--oi-color-link, var(--oi-color-accent))); text-decoration: underline; text-underline-offset: 2px; }
.oi-text code { font-family: var(--oi-font-code); font-size: 0.88em; color: var(--oi-text-code, inherit); background: var(--oi-text-code-background, var(--oi-color-surface2)); padding: 0.1em 0.35em; border-radius: var(--oi-radius-inline, 4px); }
.oi-text mark { background: var(--oi-color-highlight); color: inherit; border-radius: var(--oi-radius-inline, 4px); padding: 0 0.15em; }
.oi-text blockquote { margin: 0; padding-inline-start: 0.9em; border-inline-start: 3px solid var(--oi-text-quote, var(--oi-color-border)); color: var(--oi-color-text-muted); }
.oi-text .oi-callout-body { margin-top: 0.3em; }
.oi-text ul, .oi-text ol { margin: 0; padding-inline-start: 1.5em; }
.oi-text li::marker { color: var(--oi-text-bullet, inherit); }
.oi-text li.oi-task { list-style: none; margin-inline-start: -1.35em; }
.oi-text li.oi-task input { margin: 0 0.35em 0 0; vertical-align: -0.1em; cursor: pointer; }
.oi-task-done > .oi-content .oi-text li.oi-task > span { color: var(--oi-color-text-muted); text-decoration: line-through; text-decoration-color: color-mix(in srgb, currentColor 50%, transparent); }
/* a table wider than the page scrolls sideways; a column is never narrower than its longest word */
.oi-text .oi-text-table { max-width: 100%; overflow-x: auto; }
.oi-text table { border-collapse: collapse; }
.oi-text th, .oi-text td { border: 1px solid var(--oi-color-border); padding: 0.3em 0.6em; overflow-wrap: break-word; }
.oi-text th { background: var(--oi-color-surface1); }
.oi-text hr { border: none; border-top: 1px solid var(--oi-color-border); margin: 0.5em 0; }
.oi-text .oi-empty-line::before { content: attr(data-placeholder); color: var(--oi-color-text-muted); opacity: 0.6; }
.oi-tag { color: var(--oi-tag-text, var(--oi-color-accent)); background: var(--oi-tag-back, var(--oi-color-accent-soft)); border-radius: var(--oi-radius-tag, 999px); padding: 0.05em 0.5em; font-size: 0.9em; white-space: nowrap; cursor: pointer; }
.oi-tag-plain .oi-tag { background: none; padding: 0; border-radius: 0; font-size: 1em; }
.oi-wikilink { color: var(--oi-text-link, var(--oi-color-link, var(--oi-color-accent))); cursor: pointer; text-decoration: none; }
.oi-wikilink:hover { text-decoration: underline; text-underline-offset: 2px; }
.oi-wikilink.oi-unresolved { opacity: 0.65; }
.oi-text-empty { color: var(--oi-color-text-muted); opacity: 0.6; }
.oi-read-only .oi-text-empty { display: none; }
.oi-text-image { max-width: 100%; height: auto; border-radius: var(--oi-radius-inline, 4px); vertical-align: bottom; }
.oi-text-image[data-oi-problem] { min-width: 2em; min-height: 1.4em; outline: 1px dashed var(--oi-color-warning); }
`;

function draw(frame: HTMLElement, body: string, context: RenderContext): void {
	frame.classList.add('oi-text');
	frame.classList.toggle('oi-tag-plain', context.setting('Text.TagPill') === false);
	if (body.trim() === '') {
		frame.innerHTML = `<p class="oi-text-empty" data-oi-s="0">${t('Type something, or press / for a block')}</p>`;
		return;
	}
	frame.innerHTML = renderMarkdown(body, { resolveColor: context.resolveColor, renderInline: context.renderInline });
	// pictures (![](photo.png), ![[photo.png]]) come from the vault once it answers
	loadAssetImage(frame, context);
}

/** A note's prose: Text blocks without Markdown marks (for word counts). */
function notePlainText(context: StatusContext): string {
	const partList: string[] = [];
	walkNode(context.note.document.itemList, (node) => {
		if (node.type === 'Text') partList.push(markdownPlainText(node.body));
	});
	return partList.join('\n');
}

/** A heading, a paragraph with a link and code, a quote, and a list, in the text tokens, for the theme editor. */
function textTokenSample(): string {
	const part = (token: string, css: string, html: string): string => `<span data-token="${token}" style="${css}">${html}</span>`;
	return (
		'<div style="display:flex;flex-direction:column;gap:7px;font-size:13px;line-height:1.5;color:var(--oi-color-text)">' +
		part('Text.Heading', 'font:var(--oi-heading-weight, 650) 17px/1.25 var(--oi-font-heading, inherit);color:var(--oi-text-heading, var(--oi-color-text))', escapeHtml(t('A heading'))) +
		`<span class="plain">${escapeHtml(t('A sentence with'))} ${part('Text.Link', 'color:var(--oi-text-link);text-decoration:underline;text-underline-offset:2px', escapeHtml(t('a link')))} ${escapeHtml(t('and'))} ${part('Text.CodeBackground', 'padding:0.1em 0.35em;border-radius:var(--oi-radius-inline, 4px);background:var(--oi-text-code-background)', part('Text.Code', 'font:0.88em var(--oi-font-code);color:var(--oi-text-code, var(--oi-color-text))', 'x = 1'))}.</span>` +
		part('Text.Quote', 'display:block;padding-inline-start:0.8em;border-inline-start:3px solid var(--oi-text-quote);color:var(--oi-color-text-muted)', escapeHtml(t('A quote'))) +
		`<span class="plain">${part('Text.Bullet', 'color:var(--oi-text-bullet, var(--oi-color-text))', '•')} ${escapeHtml(t('An item in a list'))}</span>` +
		'</div>'
	);
}

const textBlockType: BlockTypeDefinition = {
	name: 'Text',
	textBody: true,
	emptyName: 'Fixed',
	// a line of markup for other blocks (a table's Text column): drawn as a paragraph's line is
	inlineMarkup: (text, option, offset) => renderInline(text, option, offset),
	// its parts a theme's CSS may name (Hook 1)
	hookList: [
		{ selector: '.oi-text :is(h1, h2, h3, h4, h5, h6)', explain: 'A heading, by its level' },
		{ selector: '.oi-text p', explain: 'A paragraph' },
		{ selector: '.oi-text :is(ul, ol) > li', explain: 'A list item; li.oi-task is a to-do' },
		{ selector: '.oi-text blockquote', explain: 'A quote' },
		{ selector: '.oi-text a, .oi-wikilink', explain: 'A link, and a [[link]] to a note' },
		{ selector: '.oi-tag', explain: 'A #tag' },
		{ selector: '.oi-text .oi-text-table table', explain: 'A table written in Markdown' },
		{ selector: '.oi-text hr', explain: 'A dividing line' },
	],
	// a theme can color headings, links, inline code, quotes, and the bullets of lists ('inherit': the text's own color)
	token: {
		'Text.Heading': { Light: 'inherit', Dark: 'inherit', title: 'Heading' },
		'Text.Link': { Light: 'var(--oi-color-accent)', Dark: 'var(--oi-color-accent)', title: 'Link' },
		'Text.Code': { Light: 'inherit', Dark: 'inherit', title: 'Inline code' },
		'Text.CodeBackground': { Light: 'var(--oi-color-surface2)', Dark: 'var(--oi-color-surface2)', title: 'Behind inline code' },
		'Text.Quote': { Light: 'var(--oi-color-border)', Dark: 'var(--oi-color-border)', title: 'Quote bar' },
		'Text.Bullet': { Light: 'inherit', Dark: 'inherit', title: 'Bullet' },
	},
	tokenSample: textTokenSample,
	content: 'Item',
	guide: () => import('./guide').then((module) => module.textGuide),
	render: {
		mount(frame, block, context) {
			let current = { body: block.body, context };
			draw(frame, block.body, context);
			// ticking a task box or folding a callout changes the source: `- [ ]` ↔ `- [x]`, `[!tip]-` ↔ `[!tip]+`
			const onClick = (event: Event): void => {
				const target = event.target as HTMLElement;
				if (target instanceof HTMLInputElement && target.hasAttribute('data-oi-task')) {
					if (current.context.setting('Text.TaskToggle') === false) {
						event.preventDefault();
						return;
					}
					current.context.setBody(toggleTask(current.body));
				}
				if (target.closest('[data-oi-callout-fold]')) current.context.setBody(toggleCalloutFold(current.body));
			};
			frame.addEventListener('click', onClick);
			return {
				update(next, nextContext) {
					current = { body: next.body, context: nextContext };
					draw(frame, next.body, nextContext);
					return 'Done';
				},
				destroy() {
					frame.removeEventListener('click', onClick);
				},
			};
		},
	},
	edit: { kind: 'InlineText' },
	inline: {
		render(content, property, context, offset) {
			return renderInline(content, { resolveColor: context.resolveColor, renderInline: context.renderInline }, offset);
		},
	},
	frameClassList(block) {
		const list = listShape(block.body);
		if (list) return ['oi-list-item', ...(list.task ? ['oi-task-item'] : []), ...(list.task === 'Done' ? ['oi-task-done'] : [])];
		const level = headingLevel(block.body);
		return level > 0 ? ['oi-heading', `oi-heading-${level}`] : [];
	},
	templateList: [
		{ title: 'Text', icon: '¶', source: '', keywordList: ['paragraph', 'plain'], explain: 'Plain writing' },
		{ title: 'Heading 1', icon: 'H1', source: '# ', keywordList: ['title'] },
		{ title: 'Heading 2', icon: 'H2', source: '## ', keywordList: ['subtitle'] },
		{ title: 'Heading 3', icon: 'H3', source: '### ' },
		{ title: 'Bulleted list', icon: '•', source: '- ', keywordList: ['bullet', 'unordered'] },
		{ title: 'Numbered list', icon: '1.', source: '1. ', keywordList: ['ordered'] },
		{ title: 'To-do', icon: '☐', source: '- [ ] ', keywordList: ['task', 'checkbox'] },
		{ title: 'Quote', icon: '❝', source: '> ' },
		{ title: 'Markdown table', icon: '▦', explain: 'Plain Markdown; for one you can sort, sum, and plot, use Table', keywordList: ['markdown', 'pipe'], source: '| Column | Column |\n| --- | --- |\n| | |' },
	],
	style: textStyle,
	plainText: (block) => markdownPlainText(block.body),
};

export const textModule: ModuleDefinition = {
	kind: 'Module',
	name: 'Text',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.4.0',
	title: 'Text',
	explain:
		'Paragraphs, headings, lists, to-dos, quotes, Obsidian callouts (> [!tip]), and tables written in Markdown, with tags (#Tag, #[Tag With Space]), [[links]], pictures (![](photo.png), ![[photo.png]]), styled words [text]{Color: Accent}, and any block inline as {Type: …}, such as {Math: x^2}. Text blocks can hold other blocks. Always on.',
	core: true,
	settingList: [
		{ id: 'Text.TaskToggle', title: 'Tick to-dos by clicking', type: 'Toggle', default: true, explain: 'Clicking a to-do’s box ticks it (in every view). Off: boxes only change when you edit the text.' },
		{ id: 'Text.TagPill', title: 'Tags as pills', type: 'Toggle', default: true, explain: 'Shows #tags as small rounded labels. Off: tags are colored words.' },
		{ id: 'Text.SpellCheck', title: 'Spell check', type: 'Toggle', default: true, explain: 'Underlines misspelled words while you type in a text block.' },
	],
	statusItemList: [
		{
			id: 'Text.WordCount',
			title: 'Word count',
			order: 20,
			text(context) {
				if (context.selection.trim() !== '') return t('{selected} of {count} words', { selected: countWord(context.selection).toLocaleString(), count: countWord(notePlainText(context)).toLocaleString() });
				const count = countWord(notePlainText(context));
				return count === 1 ? t('1 word') : t('{count} words', { count: count.toLocaleString() });
			},
		},
		{
			id: 'Text.CharacterCount',
			title: 'Character count',
			order: 21,
			text(context) {
				const count = [...(context.selection.trim() !== '' ? context.selection : notePlainText(context)).replace(/\s+/g, ' ').trim()].length;
				return count === 1 ? t('1 character') : t('{count} characters', { count: count.toLocaleString() });
			},
		},
	],
	blockTypeList: [textBlockType],
};
