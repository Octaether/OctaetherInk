// How Ink blocks are written, for an AI (BlockTypeDefinition.guide), loaded only when an AI first asks.

export const inkGuide = String.raw`Handwriting and drawing, kept as text: one stroke per line, "Tool Color Width: points". Tool: Pen (smooth, wider where pressed harder), Pencil (grainy, wider when tilted), Highlighter (wide, see-through, drawn under everything). Color: #hex as on light paper (drawn lighter in dark mode), a plain one by name (Red, Orange, Yellow, Green, Blue, Purple, Pink), or a theme color (Text, Accent, TextMuted). Width: px at 100%. Points after the colon: the first is where the stroke starts (x y, px from the block's top left), each next one a step from the one before (dx dy); a third number is the pen's pressure (0 to 1), a fourth the pencil's tilt in degrees. Extras go in braces after the width: Dash (Dashed, Dotted), Opacity, Head (End, Start, Both: an arrow head where the stroke ends or starts). Where it is: on a Board at its X and Y; on a page of a Board in pages at Page, X, and Y (px, 96 to the inch); or over a block of a document, bound to it: Ink {On: ^id, At: 132, X: -4, Y: 9} right under that block in the file (At: the character of its text the ink starts from, so it follows typing; a picture's or a plot's has Width instead, the width it was written at). A block taken away takes what is bound to it, so when you move a block to another note, move its Ink {On: …} along. A writing area is a Board with Paper: Roll (as wide as the page, Height in px, Lines as a Board's), which grows as you write. Keep the lines as they are when you edit a note: they are the user's handwriting.

<example>
Board {Paper: Roll, Height: 240, Lines: Lined}:
	Ink {X: 40, Y: 30}:
		Pen Text 2: 0 20, 6 -12, 6 12, 6 -12, 6 12
		Highlighter Yellow 14: 0 24, 60 0
		Pen Red 2 {Head: End}: 70 20, 40 0
</example>`;
