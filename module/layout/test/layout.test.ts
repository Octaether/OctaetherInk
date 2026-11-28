// @vitest-environment happy-dom
// The Layout module's containers drawn in a note: Grid columns and their shares, the stack width,
// Callouts (Obsidian's names, folding as one undo step), and Column titles.

import { NoteModel } from '@octaether/core-model';
import { type HostService, Registry, RenderHost, ThemeRegistry, themeContext } from '@octaether/core-render';
import type { PropertyValue } from '@octaether/core-format';
import { textModule } from '@octaether/module-text';
import { describe, expect, it } from 'vitest';
import { calloutKind, layoutModule } from '../src';

function mount(source: string, setting: Record<string, PropertyValue> = {}) {
	const registry = new Registry();
	const themeRegistry = new ThemeRegistry();
	registry.add(textModule);
	registry.add(layoutModule);
	const service: HostService = {
		registerCommand: () => () => {},
		registerTheme: (theme) => themeRegistry.register(theme),
		setting: (id) => setting[id],
		theme: () => themeContext(themeRegistry.current()),
		applyTheme: (name) => void themeRegistry.apply(name),
		themeList: () => themeRegistry.list(),
	};
	registry.attach(service);
	const root = document.createElement('div');
	document.body.append(root);
	const host = new RenderHost(root, registry, themeRegistry);
	const model = NoteModel.fromText(source, registry.formatOption());
	host.mount(model);
	return { host, model, root };
}

describe('Grid', () => {
	it('columns side by side: a Width in % is a share, a length is fixed, none takes the average share', () => {
		const { root } = mount('Grid:\n\tColumn {Width: 60%}:\n\t\tLeft\n\tColumn {Width: 240px}:\n\t\tMiddle\n\tColumn:\n\t\tRight\n');
		const grid = root.querySelector<HTMLElement>('.oi-frame[data-oi-type="Grid"]')!;
		const columns = [...grid.querySelectorAll<HTMLElement>('*')].map((element) => element.style.gridTemplateColumns).find(Boolean);
		expect(columns).toBe('minmax(0, 60fr) 240px minmax(0, 60fr)');
	});

	it('stacks below the chosen width, or never', () => {
		const stacked = mount('Grid:\n\tColumn:\n\t\tA\n\tColumn:\n\t\tB\n', { 'Layout.StackWidth': '480px' });
		expect(stacked.root.querySelector<HTMLElement>('.oi-frame[data-oi-type="Grid"] [data-oi-stack], [data-oi-stack]')?.dataset.oiStack).toBe('480');
		const never = mount('Grid:\n\tColumn:\n\t\tA\n', { 'Layout.StackWidth': 'Never' });
		expect(never.root.querySelector('[data-oi-stack]')).toBeNull();
	});
});

describe('Callout', () => {
	it('reads Obsidian’s names and aliases; anything else is a Note', () => {
		expect(calloutKind('tip')).toBe('Tip');
		expect(calloutKind('FAQ')).toBe('Question');
		expect(calloutKind('caution')).toBe('Warning');
		expect(calloutKind('tldr')).toBe('Info');
		expect(calloutKind('nonsense')).toBe('Note');
		expect(calloutKind(undefined)).toBe('Note');
	});

	it('its kind colors it; its text is the title, or the kind’s name', () => {
		const { root } = mount('Callout {Kind: Warning}: Mind the step\n\tInside\nCallout:\n\tNo title\n');
		const [warning, plain] = [...root.querySelectorAll<HTMLElement>('.oi-frame[data-oi-type="Callout"]')];
		expect(warning!.classList.contains('oi-callout-warning')).toBe(true);
		expect(warning!.querySelector('.oi-callout-text')?.textContent).toBe('Mind the step');
		expect(plain!.querySelector('.oi-callout-text')?.textContent).toBe('Note');
	});

	it('folding is a property, one step of Ctrl+Z', () => {
		const { root, model } = mount('Callout {Kind: Tip}: Fold me\n\tInside\n');
		const fold = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>('.oi-callout-fold')!;
		expect(fold().getAttribute('aria-expanded')).toBe('true');
		fold().click();
		expect(model.serialize()).toContain('Collapsed: True');
		expect(root.querySelector('.oi-frame[data-oi-type="Callout"]')!.classList.contains('oi-callout-collapsed')).toBe(true);
		model.undo();
		expect(model.serialize()).not.toContain('Collapsed');
	});
});

describe('Column', () => {
	it('a column’s text is its title; none draws nothing', () => {
		const { root } = mount('Grid:\n\tColumn: Plan\n\t\tA\n\tColumn:\n\t\tB\n');
		const titleList = [...root.querySelectorAll('.oi-frame[data-oi-type="Column"] .oi-layout-title')].map((element) => element.textContent);
		expect(titleList).toEqual(['Plan']);
	});
});
