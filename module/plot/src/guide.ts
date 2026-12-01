// How the blocks of this module are written, for an AI (BlockTypeDefinition.guide). Kept apart from the
// module so it loads only when an AI is first asked; examples stand between <example> lines.

export const plotGuide = String.raw`A graph, one thing per line as in Desmos, with a line's style in braces at its end. Functions: y = x^2, x = sin(y), f(x) = x^2 then y = f(x) + 1. Implicit curves and regions: x^2 + y^2 = 4, y < x. Polar: r = 1 + cos(θ). Parametric: (cos t, sin t). Points: (1, 2), or named, P = (2, f(2)). A number with a slider: a = 1 {Slider: [0, 5]} (the reader plays it with ▶). A vector field (arrows): F(x, y) = (-y, x), colored by strength along the theme's gradient with every arrow the same length (the color says how strong); {Gradient: [Navy, Teal, Gold]} gives it its own gradient, {Color: Teal} or {Gradient: None} one color (then an arrow is as long as the field is strong); {Density: 2} for more arrows. A surface (makes it 3D): z = sin(x) cos(y), colored by height along the theme's gradient, or its own Gradient, or one Color; in 3D, F(x, y, z) = (…, …, …) is a field in space, and a line in x and y (a curve, a region, points) lies on the plane z = 0, or at {Z: 2}. Dimension: 3 or 2 sets it; Camera keeps a 3D view. # starts a comment, shown to the reader. Multiplication may be implied (2x, a sin(x)); write powers with ^, and functions by name (sin, cos, tan, exp, ln, log, sqrt, abs).
A plot is a graph (the lines above) or a chart of a table, never both: a line of the other kind is not drawn, so put a chart in a Plot of its own, and a pie alone. Data from a table: Plot {Data: its title} (a table that shows a file works too, or name the file itself: Plot {Data: Expense.csv}), then (ColumnX, ColumnY) with the columns' names and {Kind: Scatter, Line, Bar, Area, Pie, or Donut}; Group: Day, Week, Month, or Year and Combine: Sum, Average, or Count total by period; Trend: Linear, Quadratic, or Exponential adds a fitted line. One slice's or bar's color: CategoryColor: {Rice: '#c0643c'} (it wins over the line's); bars colored by height: {Gradient: [Teal, Gold]}. Hole sets a donut's hole.
Line style: {Color, Width, Style: Dashed or Dotted, Opacity, Label, Domain: [a, b], Hidden, DotRadius}. A hex color in braces is quoted ('#c0392b'); a color may be a theme color (Accent, Danger) that follows the theme. Block settings: X: [min, max], Y: [min, max], Height, Aspect, Grid, Axis, Legend, XLabel, YLabel, Interactive: False (a fixed view), DotRadius and BarRadius (the corners of dots and legend keys, and of bars' ends: a length, or a kind of corner from the theme such as Card or Round; a line's own wins, then the plot's, then the theme's).
Aspect: Equal (one unit as long on both axes), Free, or the box's shape: 4:3, 1:1 (in 3D the box's x:y:z, 1:1:0.5). Polar: False makes r and θ plain names (r = 3.2 a number with a slider); without it r = … is a polar curve unless another line reads r as a number. A point's Shape: Round, Square, Cross, Open (else the theme's).
Lines take TeX as Math writes it: \frac{a}{b}, \sqrt{x}, x^{2n}, a_{12}, \mu, \cdot, and sums ∑_{k=1}^{n} k^2 (∏ likewise).
Dynamical systems: x_{n+1} = r x_n (1 - x_n) is a sequence (x_0 = 0.2 is where it starts, a slider; or {Start: 0.2}), drawn against n ({Steps: 50}); {Cobweb} draws its map, y = x, and the cobweb from x_0; {Orbit: r, Skip: 300, Keep: 150} its orbit (bifurcation) diagram over r along x. y = cos(x) {Cobweb: 0.2} draws a cobweb on a function. A solution curve: (1, 0) {Flow: F}, with F(x, y) = (…, …) a field: the path from that point both ways in time, arrows the way time runs; F(x, y) = (…) {Flow: 4} draws paths from a 4 × 4 grid. Complex: w = z^2 + 1 paints w = f(z) over the plane (the hue its angle, the light its size), with i the imaginary unit.
Folder: Name groups the lines indented under it ({Hidden: True} hides them all, {Open: False} folds them in the list).

<example>
Plot {X: [-7, 7], Y: [-2, 2]}:
	y = a sin(x) {Color: Accent}
	a = 1 {Slider: [0, 2]}
	y = cos(x) {Style: Dashed}

Plot {Data: Gym log}:
	(Date, Weight) {Kind: Line, Trend: Linear}

Plot {X: [2.5, 4], Y: [0, 1], XLabel: r, YLabel: x}:
	x_{n+1} = r x_n (1 - x_n) {Orbit: r}
	x_0 = 0.2

Plot {X: [-3, 3], Y: [-3, 3], Aspect: 1:1}:
	F(x, y) = (y, -x - μ (x^2 - 1) y)
	μ = 1
	(0.5, 0) {Flow: F}
</example>`;
