// How the blocks of this module are written, for an AI (BlockTypeDefinition.guide). Kept apart from the
// module so it loads only when an AI is first asked; examples stand between <example> lines.

export const boardGuide = String.raw`A block that holds blocks, in one of two arrangements. Free (the default): each block sits at its X and Y (px from the Board's top left), or beside a named point of another block (Near: c, Side: Below), for whiteboards, diagrams, flowcharts (Shape), and reaction mechanisms, with Arrow blocks between them. Text with a place is a paragraph with its properties after it, or Text {X: 0, Y: 0}: …. Width (px) wraps a block; Rotate (degrees) and Scale turn and size it. Height is how tall the Board is at least. Paper: Page makes it paper: pages one under another (PageCount; Roll: True joins them into one that gets longer; Page: A4, Letter, A5, Legal, Slide, or [width, height] in px, 96 to the inch; Background: a PDF, slides, or a picture; Lines: Lined, Grid, Dotted, Triangle, TriangleDot, Hexagon, Cube, Octahedron; LineGap in px, LineColor; PaperColor; Sideways: [2] turns page 2), each block on its Page (from 1) at X and Y in px (A4 is 794 wide). A whole note is a canvas that goes on in every direction with the header Layout: Board {Paper: Infinite, Lines: Dotted}, its blocks at the note's top level (Background: a picture there is repeated under all of it). Shapes, arrows, and text put over a block of a document are a Board bound to it, Board {On: ^id}, right under that block in the file, its blocks at X and Y from the block's top left; it goes when the block goes. Masonry: a wall of cards in columns (ColumnWidth, 15em by default; Gap, 12px), each block one card, with a blank line between cards.

<example>
Board:
	Text {X: 0, Y: 0}: An idea
	Text {X: 220, Y: 60}: Another
	Arrow {X: 90, Y: 30, Length: 110, Angle: -15}:
		leads to {Side: Above}

Board {Arrange: Masonry, ColumnWidth: 12em}:
	A card

	Math: E = mc^2
</example>`;

export const arrowGuide = String.raw`An arrow on a Board. Either placed by itself (X, Y, Length in px, Angle in degrees), or drawn between named points: From and To name an atom, lone pair, or bond of a Chem block on the same Board (o.lp, c, cb), or a block that has an ID: ^a (the edge facing the other end) or a side of it (^a.east). Route: Elbow runs in right angles around the blocks it joins, for flowcharts; its corners are round unless Radius: 0; Curve: 0 is straight; Dash: Dashed, Dotted; Tip: Open draws its heads as two lines, not filled. From: o.lp starts at the lone pair facing the other end; o.lp2 is the pair at 2 × 45°. Kind: Single, Fishhook, Equilibrium, Retro, NoReaction, Line. Head: End, Start, Both. Curve: degrees of bend, to the left of where the arrow goes (negative: to the right); without it, an arrow between two names bows away from what is around. A hop shorter than a bond still draws a clear arc, and one from a bond to its own labelled atom (a leaving group: From: cb, To: br) is a hook up from the bond and down onto the label; a larger Curve makes the hook taller (up to 170). Text under an arrow is its label, with Side (Above, Below) and At (0 to 1 along it).

<example>
Board:
	Chem {X: 14.7, Y: 37.8}: O@o^-:3
	Chem {X: 76.4, Y: 0}: H >35 C@c (-0@cb Br@br) (-100 H) <:250 H
	Arrow {From: o.lp, To: c}:
	Arrow {From: cb, To: br, Curve: 70}:
	Arrow {X: 8.8, Y: 206, Length: 51.2}:
		slow {Side: Below}
</example>`;

export const shapeGuide = String.raw`A shape with text in it, on a Board: a flowchart's boxes. Kind: Box (a process, the default; Radius rounds its corners in px, Radius: Full for a start or an end), Diamond (decision), Parallelogram (input, output), Cylinder (data), Document, Ellipse, Hexagon (preparation), Triangle. X, Y, Width, and Height in px (it grows when what is in it needs more); Fill is the inside (a color laid lightly, or None), Line the edge, Dash: Dashed; TextAlign (Left, Center, Right) and TextPlace (Top, Middle, Bottom) place its words. Blocks indented under it (a list, math, a table) are under its words. The body is the text (Markdown; \$math\$). Give each an ID and join them with Arrow {From: ^a, To: ^b, Route: Elbow}; a word along an arrow is its label. About 60 px between shapes leaves room for the arrows.

<example>
Board:
	Shape ^s1 {Radius: Full, X: 20, Y: 0, Width: 120, Height: 44}: Start
	Shape ^s2 {Kind: Diamond, X: 0, Y: 104, Width: 160, Height: 96}: Enough data?
	Shape ^s3 {X: 240, Y: 120, Width: 140, Height: 64, Fill: Blue}: Measure again
	Shape ^s4 {Radius: Full, X: 20, Y: 260, Width: 120, Height: 44}: Report
	Arrow {From: ^s1, To: ^s2, Route: Elbow}:
	Arrow {From: ^s2.east, To: ^s3, Route: Elbow}:
		no {Side: Above}
	Arrow {From: ^s3.north, To: ^s1.east, Route: Elbow}:
	Arrow {From: ^s2, To: ^s4, Route: Elbow}:
		yes {Side: Below}
</example>`;
