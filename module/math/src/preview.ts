// A row of the `\` list or of the shortcut table, drawn small.

import { escapeHtml } from '@octaether/core-sdk';
import { renderMath } from './index';
import { type ShortcutRow, previewOf } from './shortcut';

/** A row drawn small: its character, or its TeX as MathML (the TeX itself if it doesn't read). */
export function shortcutPreviewHtml(row: ShortcutRow): string {
	const preview = previewOf(row);
	if ('character' in preview) return escapeHtml(preview.character);
	try {
		const { mathml, problemList } = renderMath(preview.tex, { display: false, resolveColor: () => undefined });
		return problemList.length ? escapeHtml(preview.tex) : mathml;
	} catch {
		return escapeHtml(preview.tex);
	}
}
