// The drawing tool's commands, apart from the tool itself so they register before it ever loads
// (the tool is a chunk of its own, loaded when it first opens).

/**
 * The drawing tool's commands (`Drawing.<tool>`): a key picks a tool while the tool is open. They are
 * listed, and changed, in Setting → Hotkey; their context is `Drawing`, so they never act in the note.
 * Keys that act on what the pointer is over come first (an element letter on an atom, 1–3 on a bond).
 */
export const drawingCommandList: readonly { tool: string; title: string; key: readonly string[] }[] = [
	{ tool: 'Select', title: 'select and move', key: ['V'] },
	{ tool: 'Erase', title: 'erase', key: ['E'] },
	{ tool: 'Single', title: 'single bond', key: ['1'] },
	{ tool: 'Double', title: 'double bond', key: ['2'] },
	{ tool: 'Triple', title: 'triple bond', key: ['3'] },
	{ tool: 'Wedge', title: 'wedge bond', key: ['W'] },
	{ tool: 'Hash', title: 'hashed wedge bond', key: ['Shift+W'] },
	{ tool: 'Benzene', title: 'benzene ring', key: ['R'] },
	{ tool: 'Ring6', title: 'cyclohexane', key: ['6'] },
	{ tool: 'Ring5', title: 'cyclopentane', key: ['5'] },
	{ tool: 'Ring4', title: 'cyclobutane', key: ['4'] },
	{ tool: 'Ring3', title: 'cyclopropane', key: [] },
	{ tool: 'LonePair', title: 'lone pair', key: ['D'] },
	{ tool: 'Radical', title: 'radical', key: ['Shift+D'] },
	{ tool: 'Plus', title: 'positive charge', key: ['Plus', 'Shift+Plus'] },
	{ tool: 'Minus', title: 'negative charge', key: ['-'] },
	{ tool: 'Curved', title: 'curved arrow', key: ['A'] },
	{ tool: 'Fishhook', title: 'fishhook arrow', key: ['Shift+A'] },
	{ tool: 'Reaction', title: 'straight (reaction) arrow', key: ['Y'] },
	{ tool: 'Equilibrium', title: 'equilibrium arrow', key: ['Shift+Y'] },
	{ tool: 'Retro', title: 'retrosynthesis arrow', key: [] },
	{ tool: 'Text', title: 'text', key: ['T'] },
	{ tool: 'Color', title: 'color', key: ['G'] },
];

/** The open drawing tool picks a tool (a Drawing command run from a macro or the hotkey list). */
let activeChoose: ((tool: string) => void) | undefined;

/** The drawing tool, when it opens and closes: how a tool is picked in it. */
export function setDrawingChoose(choose: ((tool: string) => void) | undefined): void {
	activeChoose = choose;
}

export function chooseDrawingTool(tool: string): void {
	activeChoose?.(tool);
}
