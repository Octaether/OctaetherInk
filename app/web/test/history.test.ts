import { describe, expect, it } from 'vitest';
import { type HistorySource, HistoryRouter } from '../src/history';

/** A history of named steps, each made at a time: Undo takes the last back, Redo makes it again. */
function source(): HistorySource & { make(name: string, time: number): void; done: string[]; undone: string[] } {
	const done: { name: string; time: number }[] = [];
	const undone: { name: string; time: number }[] = [];
	return {
		make(name, time) {
			done.push({ name, time });
			undone.length = 0;
		},
		undoTime: () => done.at(-1)?.time,
		canRedo: () => undone.length > 0,
		step(kind) {
			if (kind === 'Undo') {
				const step = done.pop();
				if (step) undone.push(step);
			} else {
				const step = undone.pop();
				if (step) done.push(step);
			}
		},
		get done() {
			return done.map((step) => step.name);
		},
		get undone() {
			return undone.map((step) => step.name);
		},
	};
}

function router(noteShown = true) {
	const note = source();
	const setting = source();
	const shown = { note: noteShown };
	return { note, setting, shown, history: new HistoryRouter({ note: () => (shown.note ? note : undefined), setting }) };
}

describe('Ctrl+Z: the note’s history and Setting’s, in the order the steps were made', () => {
	it('takes back the latest step of the two, whichever history it is in', () => {
		const { note, setting, history } = router();
		note.make('typed', 1);
		setting.make('theme', 2);
		note.make('typed more', 3);
		expect(history.step('Undo')).toBe('Note');
		expect(history.step('Undo')).toBe('Setting');
		expect(history.step('Undo')).toBe('Note');
		expect(history.step('Undo')).toBeUndefined();
		expect(note.done).toEqual([]);
		expect(setting.done).toEqual([]);
	});

	it('Ctrl+Shift+Z makes them again in the opposite order', () => {
		const { note, setting, history } = router();
		note.make('typed', 1);
		setting.make('language', 2);
		history.step('Undo');
		history.step('Undo');
		expect(history.step('Redo')).toBe('Note');
		expect(history.step('Redo')).toBe('Setting');
		expect(note.done).toEqual(['typed']);
		expect(setting.done).toEqual(['language']);
		expect(history.step('Redo')).toBeUndefined();
	});

	it('a new step after Ctrl+Z: Redo makes again what is still there to make', () => {
		const { note, setting, history } = router();
		setting.make('mode', 1);
		note.make('typed', 2);
		history.step('Undo'); // the note's
		history.step('Undo'); // the setting's
		note.make('typed again', 3); // the note's redo is gone
		expect(history.step('Redo')).toBe('Setting');
		expect(setting.done).toEqual(['mode']);
		expect(history.step('Redo')).toBeUndefined();
	});

	it('with no note in front (the graph): only Setting’s', () => {
		const { note, setting, history } = router(false);
		note.make('typed', 5);
		setting.make('theme', 1);
		expect(history.step('Undo')).toBe('Setting');
		expect(history.step('Undo')).toBeUndefined();
		expect(note.done).toEqual(['typed']);
	});

	it('a setting changed at the same moment as a note edit: the note’s first (it was made in the note)', () => {
		const { note, setting, history } = router();
		setting.make('tag color', 4);
		note.make('typed', 4);
		expect(history.step('Undo')).toBe('Note');
	});
});
