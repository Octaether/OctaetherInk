// How the blocks of this module are written, for an AI (BlockTypeDefinition.guide). Kept apart from the
// module so it loads only when an AI is first asked; examples stand between <example> lines.

export const codeGuide = String.raw`Code, kept exactly as written. The language goes after the colon and the code on the lines below, each line one TAB deeper than "Code:" with the code's own indentation after that TAB. Highlighted: JavaScript, TypeScript, Python, Rust, C, C++, C#, Java, Kotlin, Swift, Go, Dart, Scala, PHP, Ruby, Lua, Haskell, MATLAB, SQL, Shell, PowerShell, R, Julia, LaTeX, HTML, CSS, JSON, YAML, Markdown, and any language of the user's (.oi/CodeLanguage/, read_skill CodeLanguage); another is shown plain. A Markdown fence (three backquotes and the language) is the same block. Settings: LineNumber (True, or the number of the first line: LineNumber: 10), Wrap (True or False). Inline in text: between single backquotes, or {Code: …}.

<example>
Code {LineNumber: True}: Python
	def rate(k, a, b):
	    return k * a * b
</example>`;
