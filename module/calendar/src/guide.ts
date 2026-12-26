// How the blocks of this module are written, for an AI (BlockTypeDefinition.guide). Kept apart from the
// module so it loads only when an AI is first asked; examples stand between <example> lines.

export const calendarGuide = String.raw`A calendar that holds Event blocks. Show is the view it opens with: Month, Week, Day, or Agenda; Date is the day it opens on; TimeZone shows it in another place's time (Europe/Berlin). Data: a table's title adds that table's rows on their dates. Notes as events: Source: "tag:Exam" or "Lectures/" (or a list) shows each matching note on its Start (else Date, or DateProperty: the property to read), and Folder is where an event saved as its own note goes. From: "[[Note]]" shows a calendar kept in another note. Height: 700px makes the Week and Day views' hours that tall; Height: Full shows the whole day. In a calendar with Wide: True an open event's notes keep the page's text width; NoteWidth: Wide makes them as wide as the calendar.

<example>
Calendar {Show: Week}:
	Event {Start: 2026-09-07 09:00, End: 10:30, Repeat: {Every: Week, On: [Mon, Wed]}, Place: Room 204}: Linear Algebra
		Bring the problem set.
	Event {Start: 2026-09-12}: Field trip
</example>`;

export const eventGuide = String.raw`One event, usually inside a Calendar; its name goes after the colon and its notes on the lines below, indented under it: any blocks a note holds (paragraphs, lists, Math, tables, [[links]]), but never a Calendar. Start is a date and time (2026-09-07 09:00), or a date alone for all day. End is a time on the same day (10:30) or a date; or give Duration (1h30m). Repeat: Day, Week, Month, Year, or {Every: Week, Interval: 2, On: [Mon, Wed], Until: 2026-12-18}. Skip: [2026-11-23..2026-11-29] leaves days out. AllDay: True for a whole day. Also Place, Color, Tag.`;
