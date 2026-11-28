// Theme files written by earlier versions, read as this one writes them. Each step says the version
// whose files it reads and when it can go: once files that old no longer need to open as they were
// (they still open after, only without what the step carried over). The app's own steps (settings)
// are in app/web/src/migration.ts; README §5.10 lists both.

/** What a theme file holds once read: its shared tokens, each mode's, and its layout (changed in place). */
export interface ThemeFileToken {
	token: Record<string, string>;
	color: Partial<Record<'Light' | 'Dark', Record<string, string>>>;
	layout: Record<string, string>;
}

export interface ThemeMigration {
	/** Files written before this version need it. */
	before: string;
	/** What it carries over. */
	explain: string;
	run(file: ThemeFileToken): void;
}

export const themeMigrationList: readonly ThemeMigration[] = [
	{
		before: '1.2.0',
		explain: 'The sidebar went with the frame (or a floating one with the page): Glass.Sidebar from them',
		run: ({ token, layout }) => {
			if (token['Glass.Frame'] !== undefined && token['Glass.Sidebar'] === undefined) token['Glass.Sidebar'] = (layout.Sidebar === 'Float' ? token['Glass.Page'] : undefined) ?? token['Glass.Frame'];
		},
	},
	{
		before: '1.2.0',
		explain: 'Liquid glass had one blur for every part: Glass.FrameBlur, SidebarBlur, PageBlur from Glass.Blur',
		run: ({ token }) => {
			if (token['Glass.Style'] !== 'Liquid' || !token['Glass.Blur'] || Object.keys(token).some((key) => /^Glass\.[A-Z][a-z]+Blur$/.test(key))) return;
			for (const part of ['Frame', 'Sidebar', 'Page']) token[`Glass.${part}Blur`] = token['Glass.Blur'];
			token['Glass.Blur'] = '0px';
		},
	},
	{
		before: '1.2.0',
		explain: 'One Chinese font served every kind of text: Font.Chinese.Body, Heading, UI, Code from Font.Chinese',
		run: ({ token }) => {
			if (!token['Font.Chinese']) return;
			for (const role of ['Body', 'Heading', 'UI', 'Code']) token[`Font.Chinese.${role}`] ??= token['Font.Chinese'];
			delete token['Font.Chinese'];
		},
	},
	{
		before: '1.2.0',
		explain: 'Cards were the Board’s own color: Color.Card from Board.Card',
		run: ({ token, color }) => {
			for (const set of [token, ...Object.values(color)]) {
				if (!set || !('Board.Card' in set)) continue;
				set['Color.Card'] ??= set['Board.Card']!;
				delete set['Board.Card'];
			}
		},
	},
];

/** Every step, in order, on a file just read. */
export function migrateThemeFile(file: ThemeFileToken): void {
	for (const migration of themeMigrationList) migration.run(file);
}
