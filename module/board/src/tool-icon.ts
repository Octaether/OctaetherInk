// The bar's icons: one line weight, on an 18 px square.

export const svg = (body: string, size = 18, transform?: string): string =>
	`<svg width="${size}" height="${size}" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${transform ? `<g transform="${transform}">${body}</g>` : body}</svg>`;

export const selectIcon = svg('<path d="M4 2.5l10 5.8-4.5 1.2L7.2 14z"/>');
export const textIcon = svg('<path d="M4 5V3.5h10V5M9 3.5v11M7 14.5h4"/>');
export const shapeIcon = svg('<rect x="2.5" y="8" width="7.5" height="7.5" rx="1"/><circle cx="11.5" cy="6.5" r="4"/>');
export const arrowIcon = svg('<path d="M3 15L14.5 3.5M8.5 3.5h6v6"/>');
export const insertIcon = svg('<path d="M9 3.5v11M3.5 9h11"/>');
export const undoIcon = svg('<path d="M6 7h6a3.5 3.5 0 010 7H8"/><path d="M8.5 4.5L6 7l2.5 2.5"/>');
export const redoIcon = svg('<path d="M12 7H6a3.5 3.5 0 000 7h4"/><path d="M9.5 4.5L12 7 9.5 9.5"/>');
export const turnIcon = svg('<path d="M14.5 9a5.5 5.5 0 11-1.7-4"/><path d="M13.5 1.8v3.6H9.9"/>', 14);
export const closeIcon = svg('<path d="M4.5 4.5l9 9M13.5 4.5l-9 9"/>');
export const lassoIcon = svg('<path d="M9 13c4 0 7-1.8 7-4.5S13 4 9 4 2 5.8 2 8.5c0 1.6 1 2.9 2.8 3.7"/><path d="M5 12c0 2-1 3.5-2.5 4"/>');
export const marqueeIcon = svg('<rect x="3" y="4" width="12" height="10" rx="1" stroke-dasharray="2.5 2.5"/>');
export const duplicateIcon = svg('<rect x="6" y="6" width="9" height="9" rx="1.5"/><path d="M12 6V4.5A1.5 1.5 0 0010.5 3h-6A1.5 1.5 0 003 4.5v6A1.5 1.5 0 004.5 12H6"/>');
export const frontIcon = svg('<rect x="3" y="3" width="8" height="8" rx="1" fill="currentColor"/><path d="M13.5 7H15v8H7v-1.5"/>');
export const backIcon = svg('<rect x="3" y="3" width="8" height="8" rx="1"/><path d="M13.5 7H15v8H7v-1.5"/>');
export const menuIcon = svg('<path d="M4 9v.01M9 9v.01M14 9v.01" stroke-width="2.2"/>');
export const deleteIcon = svg('<path d="M3.5 5h11M7 5V3h4v2M5 5l.6 10h6.8L13 5M7.5 8v4.5M10.5 8v4.5"/>');
