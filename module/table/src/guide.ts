// How the blocks of this module are written, for an AI (BlockTypeDefinition.guide). Kept apart from the
// module so it loads only when an AI is first asked; examples stand between <example> lines.

export const tableGuide = String.raw`Rows of data, as CSV on the lines below: the column names first, then one row per line (a cell with a comma goes in "quotes"; dates as 2026-11-02). For data, prefer a Table over a Markdown table: it sorts, sums, and feeds plots. Title names the table, and is how a Plot or a Calendar finds it (Data: the title). Other settings: Column: {Name: {Type, Unit, Decimal, Summary, Formula, Width}} with Type one of Text, Plain, Number, Date, DateTime, Checkbox, Tag, Link, Math, Chem, Code (guessed when not given). A Text cell is a line of a paragraph: **bold**, [links](https://…), [[notes]], #tags, and inline blocks ({Math: x^2}, {Chem: H_2O}, {Chem {Kind: Structure}: …}); Plain shows the text as it is; a Math, Chem, or Code cell is drawn as that block. A Tag cell holds one or more tags separated by commas ("Ada Lovelace, Lab"), and Tag: [To do, Done] gives the tags in order. Summary is one of Count, Sum, Average, Median, Min, Max, Range; Formula an expression over the other columns (Calorie - Burned; a name with a space is written with _); Width is Narrow, Normal, or Wide (widths are otherwise automatic). Sort: {Date: Down}; Filter: "Calorie > 300"; Group: {Date: Month}; Hidden: [Column]; Show: Table, Board, Gallery, or List.
"Table: Expense.csv" shows a .csv, .tsv, or .xlsx file of the vault instead of rows (Sheet: a workbook's sheet). A table of notes: Source: "tag:Book" or "Reading/" (or a list of them) makes each note a row and its properties the columns; Order: a list of [[notes]] keeps an order of the table's own. From: "[[Note]]" shows a table kept in another note.

<example>
Table {Title: Gym log, Column: {Calorie: {Unit: kcal, Summary: Average}, Weight: {Unit: kg}}, Sort: {Date: Down}}:
	Date,Workout,Calorie,Weight
	2026-11-02,Legs,520,72.4
	2026-11-04,Push,410,72.1

Table {Source: "tag:Book", Column: {Rating: {Type: Number}, Note: {Type: Text}}}:
</example>`;
