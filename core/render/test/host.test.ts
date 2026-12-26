// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { sourceOffset } from '@octaether/core-edit';
import { NoteModel } from '@octaether/core-model';
import type { ModuleDefinition } from '@octaether/core-sdk';
import { chemModule, chemReady } from '@octaether/module-chem';
import { codeModule } from '@octaether/module-code';
import { tikzModule, tikzReady } from '@octaether/module-tikz';
import { boardModule } from '@octaether/module-board';
import { layoutModule } from '@octaether/module-layout';
import { mathModule } from '@octaether/module-math';
import { textModule } from '@octaether/module-text';
import { themePlugin } from '@octaether/plugin-theme';
import { type HostService, Registry, RenderHost, ThemeRegistry, resolveColor, sanitizeTokenValue, themeContext } from '../src';

// Chem draws with code that loads on first use: here before the first block is drawn
beforeAll(() => Promise.all([chemReady(), tikzReady()]));

// happy-dom replaces the global URL, so resolve the sample through node:path
const welcome = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../sample/Reference.oi'), 'utf8');

interface Setup {
	host: RenderHost;
	model: NoteModel;
	registry: Registry;
	themeRegistry: ThemeRegistry;
	renderCount: Map<string, number>;
	top: string[];
}

function setup(): Setup {
	const registry = new Registry();
	const themeRegistry = new ThemeRegistry();
	const renderCount = new Map<string, number>();
	// wrap every renderer to count how often each block is drawn
	const counted = (module: ModuleDefinition): ModuleDefinition => ({
		...module,
		blockTypeList: module.blockTypeList.map((blockType) => ({
			...blockType,
			render: {
				mount(frame, block, context) {
					renderCount.set(block.key, (renderCount.get(block.key) ?? 0) + 1);
					const handle = blockType.render.mount(frame, block, context);
					if (!handle?.update) return handle;
					return {
						...handle,
						update(next, nextContext) {
							renderCount.set(next.key, (renderCount.get(next.key) ?? 0) + 1);
							return handle.update!(next, nextContext);
						},
					};
				},
			},
		})),
	});
	for (const module of [textModule, layoutModule, boardModule, mathModule, codeModule, chemModule, tikzModule]) registry.add(counted(module));
	registry.add(themePlugin);
	const service: HostService = {
		registerCommand: () => () => {},
		registerTheme: (theme) => themeRegistry.register(theme),
		setting: () => undefined,
		theme: () => themeContext(themeRegistry.current()),
		applyTheme: (name) => void themeRegistry.apply(name),
		themeList: () => themeRegistry.list(),
	};
	registry.attach(service);
	const root = document.createElement('div');
	document.body.append(root);
	const host = new RenderHost(root, registry, themeRegistry);
	const model = NoteModel.fromText(welcome, registry.formatOption());
	host.mount(model);
	renderCount.clear();
	return { host, model, registry, themeRegistry, renderCount, top: model.document.itemList.map((node) => node.key) };
}

describe('RenderHost', () => {
	it('renders one frame per block, with children inside their parent', () => {
		const { host, model, top } = setup();
		expect(host.root.querySelectorAll('.oi-frame')).toHaveLength(39);
		const list = model.get(top[4]!)!;
		const nestedMath = list.childList[1]!.childList[0]!;
		expect(host.frameOf(nestedMath.key)!.closest('.oi-child')!.parentElement).toBe(host.frameOf(list.childList[1]!.key));
		expect(host.contentOf(top[7]!)!.querySelector('math')).not.toBeNull();
		expect(host.contentOf(top[2]!)!.querySelector('.oi-tag')).not.toBeNull();
		expect(host.contentOf(top[2]!)!.querySelector('.oi-chem-formula')).not.toBeNull();
		// the mechanism is a Board: its structures and its text are blocks inside it
		const board = host.frameOf(top[11]!)!;
		expect(board.dataset.oiType).toBe('Board');
		expect(board.querySelector('.oi-frame[data-oi-type="Chem"] svg.oi-chem-svg')).not.toBeNull();
		expect(board.querySelector('.oi-board-area')?.textContent).toContain('inversion');
	});

	it('re-renders only the block that changed', () => {
		const { host, model, renderCount, top } = setup();
		model.setBody(top[7]!, 'a + b');
		expect([...renderCount.keys()]).toEqual([top[7]]);
		expect(host.contentOf(top[7]!)?.textContent).toContain('a+b');
	});

	it('a block replaced by a new one leaves the frames after it where they are (one being typed in keeps its focus)', () => {
		const { host, model, top } = setup();
		const after = host.frameOf(top[9]!)!;
		const text = model.serialize();
		const first = model.get(top[1]!)!;
		const moved: Node[] = [];
		new MutationObserver((list) => {
			for (const record of list) moved.push(...record.removedNodes);
		}).observe(host.root, { childList: true });
		model.setText(text.replace(first.body, `${first.body} (changed elsewhere)`));
		return Promise.resolve().then(() => {
			expect(host.frameOf(top[9]!)).toBe(after);
			expect(moved).not.toContain(after);
		});
	});

	it('keeps notes drawn while another tab is in front, redrawing only what changed meanwhile', () => {
		const { host, model, registry, renderCount, top } = setup();
		host.setKeep(2);
		const frame = host.frameOf(top[7]!);
		const other = NoteModel.fromText('Another note\n', registry.formatOption());
		host.mount(other);
		expect(host.frameOf(top[7]!)).toBeUndefined();
		renderCount.clear();
		// changed while away: only that block draws again on the way back
		model.setBody(top[7]!, 'a + b');
		host.mount(model);
		expect(host.frameOf(top[7]!)).toBe(frame);
		expect(host.root.querySelectorAll('.oi-frame')).toHaveLength(39);
		expect([...renderCount.keys()]).toEqual([top[7]]);
		expect(host.contentOf(top[7]!)?.textContent).toContain('a+b');
		// a note let go of draws afresh
		host.mount(other);
		host.release((kept) => kept === other);
		host.mount(model);
		expect(host.frameOf(top[7]!)).not.toBe(frame);
	});

	it('moves frames without re-rendering them', () => {
		const { host, model, renderCount, top } = setup();
		const frame = host.frameOf(top[9]!);
		model.move(top[9]!, null, null);
		expect(host.root.firstElementChild).toBe(frame);
		expect(renderCount.size).toBe(0);
	});

	it('shows a placeholder with the exact source when a module is off, and restores it', () => {
		const { host, registry, top } = setup();
		registry.setEnabled('Math', false);
		const placeholder = host.contentOf(top[7]!)?.querySelector('.oi-placeholder');
		expect(placeholder?.textContent).toContain('Math: the Math module is off');
		expect(host.frameOf(top[7]!)!.classList.contains('oi-broken')).toBe(true);
		expect(host.frameOf(top[7]!)!.dataset.oiBroken).toBe('Off');
		expect(placeholder?.querySelector('pre')?.textContent).toBe('Math: \\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}');
		expect(host.contentOf(top[2]!)?.querySelector('math')).toBeNull();
		registry.setEnabled('Math', true);
		expect(host.contentOf(top[7]!)?.querySelector('math')).not.toBeNull();
	});

	it('with the Board module off: each Board is its text, what is bound to a block right under that block, the note in flow', () => {
		const registry = new Registry();
		for (const module of [textModule, layoutModule, boardModule]) registry.add(module);
		const root = document.createElement('div');
		document.body.append(root);
		const host = new RenderHost(root, registry, new ThemeRegistry());
		const model = NoteModel.fromText('---\nLayout: Board {Paper: Infinite}\n---\nWords ^aa11\n\nBoard {On: ^aa11}:\n\tShape {X: 0, Y: 0}: Over it\n\nBoard:\n\tShape ^one {X: 20, Y: 0}: Start\n\tArrow {From: ^one, To: ^one}:\n\nLast\n');
		registry.setEnabled('Board', false);
		host.mount(model);
		expect(root.classList.contains('oi-flow')).toBe(true);
		const shown = [...root.querySelectorAll<HTMLElement>(':scope > .oi-frame')].map((frame) => frame.querySelector('pre')?.textContent ?? frame.textContent);
		expect(shown).toEqual(['Words', 'Board {On: ^aa11}:\n\tShape {X: 0, Y: 0}: Over it', 'Board:\n\tShape ^one {X: 20, Y: 0}: Start\n\tArrow {From: ^one, To: ^one}:', 'Last']);
		// (what is in it is its text: no frame of its own)
		expect(root.querySelectorAll('.oi-frame[data-oi-type="Shape"]')).toHaveLength(0);
		registry.setEnabled('Board', true);
		expect(root.querySelector('[data-oi-module-off]')).toBeNull();
		root.remove();
	});

	it('keeps core modules on', () => {
		const { registry } = setup();
		registry.setEnabled('Text', false);
		expect(registry.isEnabled('Text')).toBe(true);
	});

	it('switches themes without re-rendering any block', () => {
		const { host, themeRegistry, renderCount, top } = setup();
		expect(host.frameOf(top[5]!)?.getAttribute('style')).toContain('var(--oi-color-surface2)');
		themeRegistry.apply('Dark');
		expect(host.root.style.getPropertyValue('--oi-color-background')).toBe('#161616');
		expect(host.root.style.getPropertyValue('--oi-code-keyword')).toBe('#ec8e6f');
		expect(renderCount.size).toBe(0);
	});

	it('lets a Grid read column widths', () => {
		const { host, model, top } = setup();
		const grid = model.get(top[14]!)!;
		const area = host.frameOf(grid.key)!.querySelector(':scope > .oi-child') as HTMLElement;
		expect(area.getAttribute('style')).toContain('minmax(0, 50fr) minmax(0, 50fr)');
	});

	it('labels code with its language (no picker) and outlines blocks that can’t render as intended', () => {
		const { host, model, top } = setup();
		const code = model.get(top[5]!)!.childList[1]!;
		const content = host.contentOf(code.key)!;
		expect(content.querySelector('select')).toBeNull();
		expect(content.querySelector('.oi-code-label')?.textContent).toBe('Python');
		expect(content.querySelector('.oi-code-copy')).not.toBeNull();
		// an unknown block type keeps its text and gets an outline
		const sheet = model.insert(null, null, model.parseFragment('Sheet {Rows: 3}:\n\ta,b\n')[0]!);
		expect(host.frameOf(sheet)!.classList.contains('oi-broken')).toBe(true);
		expect(host.frameOf(sheet)!.dataset.oiBroken).toBe('Missing');
		expect(host.contentOf(sheet)!.textContent).toContain('a,b');
		// a block that renders but reports mistakes is outlined too
		const chem = model.insert(null, null, model.parseFragment('Chem:\n\t\\chemfig{A}\n\tArrow x -> y\n')[0]!);
		expect(host.frameOf(chem)!.classList.contains('oi-has-problem')).toBe(true);
		model.setBody(chem, '\\chemfig{A}');
		expect(host.frameOf(chem)!.classList.contains('oi-has-problem')).toBe(false);
	});

	it('maps a position in rendered text back to the exact source offset', () => {
		const { host, model, top } = setup();
		const content = host.contentOf(top[1]!)!;
		const span = [...content.querySelectorAll<HTMLElement>('[data-oi-s]')].find((element) => element.textContent?.includes('Click anywhere'))!;
		const textNode = span.firstChild!;
		const inside = span.textContent!.indexOf('anywhere');
		const offset = sourceOffset(content, { node: textNode, offset: inside })!;
		expect(model.bodyOf(top[1]!).slice(offset, offset + 8)).toBe('anywhere');
	});

	it('removes plugin contributions when the plugin is switched off', () => {
		const { registry, themeRegistry } = setup();
		expect(themeRegistry.get('Paper')).toBeDefined();
		registry.setEnabled('Theme', false);
		expect(themeRegistry.get('Paper')).toBeUndefined();
	});
});

describe('theme safety', () => {
	it('replaces a block with blocks written in OI text, as one undo step', () => {
		const { host, model, top } = setup();
		const before = model.serialize();
		host.context(top[11]!).replaceWith('Board:\n\tChem {X: 0, Y: 0}: O@o^-:3\n\tArrow {From: o.lp, To: [80, 0]}:');
		const board = model.document.itemList[11]!;
		expect(board.type).toBe('Board');
		expect(board.childList.map((node) => node.type)).toEqual(['Chem', 'Arrow']);
		expect(host.frameOf(board.key)!.querySelector('.oi-arrow-svg')).not.toBeNull();
		model.undo();
		expect(model.serialize()).toBe(before);
	});

	it('accepts colors and tokens, rejects injection', () => {
		const known = (token: string): boolean => token === 'Color.Accent';
		expect(resolveColor('Accent', known)).toBe('var(--oi-color-accent)');
		expect(resolveColor('Unknown', known)).toBeUndefined();
		expect(resolveColor('#12ab34', known)).toBe('#12ab34');
		expect(resolveColor('red;x:y', known)).toBeUndefined();
		expect(sanitizeTokenValue('Color.Text', 'url(https://x)')).toBeUndefined();
		expect(sanitizeTokenValue('Font.Body', "'Inter', sans-serif")).toBe("'Inter', sans-serif");
		// a Code rule's names, as blocks write them
		expect(sanitizeTokenValue('Code.Cpp.Language', 'C++, cpp, c#')).toBe('C++, cpp, c#');
		expect(sanitizeTokenValue('Code.Cpp.Language', 'C++; color: red')).toBeUndefined();
		// a gradient a theme keeps: a linear gradient of colors and places, or another's variable; nothing that loads
		expect(sanitizeTokenValue('Color.Gradient', 'linear-gradient(to right, #112233 0%, var(--oi-color-accent) 100%)')).toBe('linear-gradient(to right, #112233 0%, var(--oi-color-accent) 100%)');
		expect(sanitizeTokenValue('Plot.Gradient', 'var(--oi-color-gradient)')).toBe('var(--oi-color-gradient)');
		expect(sanitizeTokenValue('Plot.Gradient', 'linear-gradient(red, url(https://x))')).toBeUndefined();
		expect(sanitizeTokenValue('Plot.Gradient', '#ff0000')).toBeUndefined();
	});
});
