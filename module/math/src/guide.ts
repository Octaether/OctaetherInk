// How the blocks of this module are written, for an AI (BlockTypeDefinition.guide). Kept apart from the
// module so it loads only when an AI is first asked; examples stand between <example> lines.

export const mathGuide = String.raw`An equation in LaTeX math, with no $ or \[ \] around it. A short one goes after the colon; a long or many-line one on the lines below. Numbered: True gives it a number. Supported: fractions, roots, sums, integrals, limits, Greek letters, accents, \mathrm, \mathbf, \mathbb, \text{words}, \color{Accent}, \left( \right), and the environments aligned, cases, rcases, matrix, pmatrix, bmatrix, Bmatrix, vmatrix, Vmatrix, smallmatrix. Not supported: \label, \ref, \ce, \begin{equation} or {align} (use aligned). Inline in text: {Math: x^2}. Doubled ^^ and __ put a script right above or below anything (\sum__{k=1}^^n, x^^*); a block's Limit: Above stacks every big operator's scripts, Limit: Side puts them all at the side (otherwise the theme and Setting decide: in a block, sums above and below, integrals at the side). A symbol may be written as its character, and the editor turns \pi into π as it is typed: π, ∑, ∫, ∂, ∞, →, ≤ read exactly as \pi, \sum, \int, \partial, \infty, \to, \le, so keep the characters a note already has. Singular names read too: \exist, \imply, \limit, \nolimit, \begin{case}. The user's typing shortcuts are the setting Math.Shortcut: a list of [Trigger, Becomes, Group, When, Also] (When: Typed, Tab, Off, or Removed (a built-in row taken away); Group: one of the app's or any name of yours; Also: other triggers, with spaces between, such as ":e"; a trigger that starts with a sign fires at once), and a one-item entry [Name] for each group, in the order the groups go (only when that order isn't the app's). In Trigger, {letter} stands for any letter; in Becomes, {} and # are places Tab goes to. A built-in row listed there with the same Trigger is changed (or turned off); keep the rows already there.

<example>
Math {Numbered: True}: E = mc^2

Math:
	\begin{aligned}
	a &= b + c \\
	  &= d
	\end{aligned}
</example>`;
