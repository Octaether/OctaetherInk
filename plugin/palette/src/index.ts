// Palette plugin: one panel for everything that colors (the drawing tool, the pens, text colors, a setting's color, the theme
// editor). Other modules reuse it through the `ColorPicker` extension; with the plugin off they show no color choice, or the
// browser's own where a color must be had.
//
//   one panel   the theme's colors (they follow the theme), a palette, the colors you used lately, and any color in a field
//               of its own (a square, a ring, or a wheel; a hex code; a color taken from the screen), with No color
//               (panel.ts, field.ts, loaded when it first opens)
//   palettes    every theme's own colors (this theme's first), and yours: made, imported (.ase, .gpl, hex
//               codes), named, their colors moved, changed, and taken away, in the same panel (Edit), or in Setting →
//               Plugin → Palette (with your gradients, Gradients). The Board's bar uses them, and the theme editor has the panel in place for a theme's pens
//               (`ColorPicker.mount`)
//   kept        palettes and recent colors are kept in this browser
//
// What it gives back is a theme color's name (`Accent`) or `#rrggbb`, so notes keep plain values.

import { useStorage } from './storage';
import { createPaletteAccess } from './state';
import { type ColorPicker, type GradientPicker, type HotkeyLookup, type PaletteAccess, type PluginDefinition, colorPickerExtension, gradientPickerExtension, hotkeyExtension, paletteExtension, storageOf } from '@octaether/core-sdk';

export { createPaletteAccess, cssOf, freeName, readPaletteState, recentColorList, rememberColor, themeColorList, writePaletteState } from './state';

/** The panel's code, loaded when it is first wanted. */
let panelCode: typeof import('./panel') | undefined;
const loadPanel = async (): Promise<typeof import('./panel')> => (panelCode ??= await import('./panel'));

let pluginContext: Parameters<NonNullable<PluginDefinition['activate']>>[0] | undefined;
let pluginAccess: ReturnType<typeof createPaletteAccess> | undefined;

export const palettePlugin: PluginDefinition = {
	kind: 'Plugin',
	name: 'Palette',
	publisher: 'Octaether',
	language: { 'zh-Hans': () => import('./language/zh-Hans').then((module) => module.default) },
	version: '1.5.0',
	title: 'Palette',
	explain:
		'One panel for everything that colors (the pens; atoms, bonds, arrows, and text in the drawing tool; text colors; a setting’s color; a vector field’s gradient): the theme’s colors, a palette (every theme’s own colors, this theme’s first; or your own, made or imported from Adobe .ase, GIMP .gpl, or any list of hex codes), the colors you used lately, and any color in a square, a ring, or a wheel, or by its hex code. Without it, nothing offers colors.',
	provide: ['ColorPicker', 'GradientPicker', 'Palette'],
	settingList: [
		{
			id: 'Palette.List',
			title: 'Palettes',
			type: 'Custom',
			default: null,
			explain: 'Every theme’s colors, then yours: click to pick (Shift: all between), drag to move, the field changes the one picked, Delete takes away what is picked; a theme’s, changed, become a palette of yours. Each change is a step of Ctrl+Z.',
			mount(element) {
				let stop: (() => void) | undefined;
				let gone = false;
				const context = pluginContext;
				const access = pluginAccess;
				if (!context || !access) return;
				void loadPanel().then((module) => {
					if (gone) return;
					element.classList.add('oi-palette-inline');
					stop = module.mountPanel(element, context, access, undefined, () => undefined).destroy;
				});
				return () => {
					gone = true;
					stop?.();
				};
			},
		},
		{
			id: 'Palette.Gradient',
			title: 'Gradients',
			type: 'Custom',
			default: null,
			explain: 'Yours, kept in this browser, as a vector field or a surface offers them: click one to change it, type its name, or delete it; Import reads GIMP .ggr, SVG, CSS, or hex codes. A ready one clicked is kept as yours, to change.',
			mount(element) {
				let stop: (() => void) | undefined;
				let gone = false;
				const context = pluginContext;
				if (!context) return;
				void import('./gradient').then((module) => {
					if (!gone) stop = module.mountGradientList(element, () => context.extension<GradientPicker>(gradientPickerExtension), () => module.themeGradientList(context.themeList()));
				});
				return () => {
					gone = true;
					stop?.();
				};
			},
		},
	],
	activate(context) {
		useStorage(storageOf(context));
		pluginContext = context;
		const access = createPaletteAccess(context);
		pluginAccess = access;
		// (opened again before its code came: the last one asked for is the one shown)
		let asked = 0;
		let gone = false;
		const picker: ColorPicker = {
			open(option) {
				const mine = ++asked;
				void loadPanel().then((module) => mine === asked && !gone && module.openPicker(context, access, option));
			},
			close() {
				asked++;
				panelCode?.closePicker();
			},
			// (in place, for a list kept elsewhere: drawn once its code is here)
			mount(element, list) {
				let panel: ReturnType<typeof import('./panel').mountPanel> | undefined;
				let stop = false;
				void loadPanel().then((module) => {
					if (stop || gone) return;
					element.classList.add('oi-palette-inline');
					panel = module.mountPanel(element, context, access, undefined, () => undefined, list);
				});
				return {
					refresh: () => panel?.refresh(),
					destroy() {
						stop = true;
						panel?.destroy();
					},
				};
			},
		};
		const removePalette = context.registerExtension<PaletteAccess>(paletteExtension, access);
		const remove = context.registerExtension<ColorPicker>(colorPickerExtension, picker);
		// the gradient picker loads the first time it opens
		let loaded: GradientPicker | undefined;
		const gradient: GradientPicker = {
			open(option) {
				if (loaded) return loaded.open(option);
				void import('./gradient').then((module) => {
					if (gone) return;
					loaded ??= module.createGradientPicker(() => context.extension<HotkeyLookup>(hotkeyExtension), () => module.themeGradientList(context.themeList()));
					loaded.open(option);
				});
			},
			close: () => loaded?.close(),
		};
		const removeGradient = context.registerExtension<GradientPicker>(gradientPickerExtension, gradient);
		return () => {
			gone = true;
			picker.close();
			gradient.close();
			remove();
			removePalette();
			removeGradient();
			pluginContext = undefined;
			pluginAccess = undefined;
		};
	},
};
