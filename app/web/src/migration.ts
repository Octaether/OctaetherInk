// Settings kept by earlier versions, read as this one keeps them. Each step says the version whose
// settings it reads; once settings that old no longer need to carry over, it can go (they then fall
// back to the default). Theme files have their own steps (plugin/theme/src/migration.ts); README §5.10
// lists every one, with the few that live where they are read (the Classic theme's old names in
// core-render, the tabs' old shape in workspace.ts).


export interface AppMigration {
	/** Settings kept before this version need it. */
	before: string;
	explain: string;
}

/** What each step below carries over (for README and for whoever drops one). */
export const appMigrationList: readonly AppMigration[] = [
	{ before: '1.1.0', explain: 'The TikZ module was called Diagram: its on/off switch carries over (enabledOf)' },
	{ before: '1.2.0', explain: 'Theme.Active held the mode (Light, Dark, System): it means Classic in that mode (themeChoiceOf, modeMoved)' },
	{ before: '1.2.0', explain: 'Accent and background colors, the hover highlight, and the text size were over every theme: with the Theme plugin on, they go into the theme in use, once (fold-look.ts)' },
];

/** The plugins' and modules' on/off switches, with names they had before. */
export function enabledOf(saved: Record<string, boolean>): Record<string, boolean> {
	const state = { ...saved };
	if ('Diagram' in state && !('TikZ' in state)) state.TikZ = state.Diagram!;
	return state;
}

/** Names Theme.Active had for a mode. */
const oldModeName = new Set(['System', 'Light', 'Dark']);

/**
 * The theme and mode the two settings ask for: `Theme.Active: Dark` (an earlier version's) is the
 * default theme, dark. `name` is undefined when the setting names no theme.
 */
export function themeChoiceOf(active: string, mode: string): { name: string | undefined; mode: 'Light' | 'Dark' | 'System' } {
	if (oldModeName.has(active)) return { name: undefined, mode: active === 'System' ? (mode === 'Light' || mode === 'Dark' ? mode : 'System') : (active as 'Light' | 'Dark') };
	return { name: active, mode: mode === 'Light' || mode === 'Dark' ? mode : 'System' };
}

/** Whether Theme.Active still holds a mode, as an earlier version kept it. */
export function holdsMode(active: string): boolean {
	return oldModeName.has(active);
}

/**
 * The settings to write when a theme (or, with `System`, `Light`, `Dark`, a mode) is chosen while
 * Theme.Active may still hold a mode: the mode moves to Theme.Mode first.
 */
export function modeMoved(active: string, chosen: string): { 'Theme.Active'?: string; 'Theme.Mode'?: string } {
	// a mode in Theme.Active was Classic in that mode (the default then), and stays so
	if (oldModeName.has(chosen)) return { ...(oldModeName.has(active) ? { 'Theme.Active': 'Classic' } : {}), 'Theme.Mode': chosen };
	return { ...(active === 'Light' || active === 'Dark' ? { 'Theme.Mode': active } : {}), 'Theme.Active': chosen };
}
