// Where the ribbon and the sidebar sit, as a grid: the window's (layout.css reads it from
// --oi-app-columns, --oi-app-rows, --oi-app-areas) and a theme card's little picture of it. One rule
// for every combination: the ribbon on any side (or floating, or hidden), the sidebar left or right
// (floating at the left; an overlay is outside the grid).

export interface LayoutGrid {
	columns: string;
	rows: string;
	areas: string;
}

/** The grid for a ribbon and sidebar place; `size`: each part's width (or height, for a ribbon across). */
export function layoutGrid(ribbon: string, sidebar: string, size: { ribbon: string; sidebar: string; main: string }, name = { ribbon: 'ribbon', sidebar: 'sidebar', main: 'workspace' }): LayoutGrid {
	const column: { area: string; size: string }[] = [];
	if (ribbon === 'Left') column.push({ area: name.ribbon, size: size.ribbon });
	if (sidebar === 'Left' || sidebar === 'Float') column.push({ area: name.sidebar, size: size.sidebar });
	column.push({ area: name.main, size: size.main });
	if (sidebar === 'Right') column.push({ area: name.sidebar, size: size.sidebar });
	if (ribbon === 'Right') column.push({ area: name.ribbon, size: size.ribbon });
	const middle = column.map((item) => item.area).join(' ');
	const across = column.map(() => name.ribbon).join(' ');
	const rowList: { areas: string; size: string }[] = [{ areas: middle, size: 'minmax(0, 1fr)' }];
	if (ribbon === 'Top') rowList.unshift({ areas: across, size: size.ribbon });
	if (ribbon === 'Bottom') rowList.push({ areas: across, size: size.ribbon });
	return {
		columns: column.map((item) => item.size).join(' '),
		rows: rowList.map((row) => row.size).join(' '),
		areas: rowList.map((row) => `'${row.areas}'`).join(' '),
	};
}
