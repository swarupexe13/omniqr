# Calendar event payload — RFC 5545 iCalendar

Status: **Implemented** \
Scope: Event structured preset, live calendar preview, downloadable `.ics`, QR payload

## What is produced

The Event preset emits a complete RFC 5545 iCalendar object containing one `VEVENT`:

```text
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//OmniQR//Event QR//EN
CALSCALE:GREGORIAN
BEGIN:VEVENT
UID:<generated or supplied>@omniqr.local
DTSTAMP:<UTC timestamp>
DTSTART:<UTC timestamp or VALUE=DATE>
DTEND:<UTC timestamp or VALUE=DATE>
SUMMARY:<escaped title>
LOCATION:<escaped location>
DESCRIPTION:<escaped description>
ORGANIZER[;CN=<escaped name>]:mailto:<email>
URL:<validated http(s) URL>
END:VEVENT
END:VCALENDAR
```

The exact same string is encoded in the QR code, shown in the calendar preview, and saved when
the user downloads the `.ics` file (with CRLF line endings). The QR payload and `.ics` download
are byte-for-byte identical.

## Fields and rules

- **Title / `SUMMARY`**: required; trimmed; must not be empty.
- **Start**: required. For timed events the UI supplies a wall-clock local date-time interpreted
  in the selected IANA time zone. For all-day events the UI supplies a date.
- **End**: optional. A timed end must be strictly after the start. In the all-day UI the end date
  is the inclusive last day; the emitted `DTEND` is the RFC 5545 **exclusive** next day, and the
  preview states the exclusive end date. If no end is supplied, a single all-day event ends the
  next day.
- **Time zone**: optional IANA name for timed wall-clock input (defaults to the viewer's
  browser zone in the form, UTC in the core when omitted). Wall-clock times are converted to UTC
  by probing the actual zone offset with `Intl.DateTimeFormat` (including DST changes) and are
  emitted as `YYYYMMDDTHHMMSSZ`.
  - A wall time skipped by a daylight-saving gap (for example 02:30 on 2026-03-08 in
    `America/New_York`) is rejected with a clear message.
  - A wall time repeated during a fall-back overlap resolves to the earlier occurrence.
- **Location, description**: optional; trimmed; omitted when empty.
- **Organizer**: optional email; an optional organizer name requires an email. Emitted as
  `ORGANIZER:mailto:...` or `ORGANIZER;CN=...:mailto:...`. Parameter values obey RFC 5545
  quoting/escaping rules.
- **URL**: optional `http://` or `https://` URL; other schemes and embedded line breaks are
  rejected.
- **UID / DTSTAMP**: generated when not supplied (`DTSTAMP` is the current UTC time; the UID is
  random and ends in `@omniqr.local`). Injected CR/LF or invalid values are rejected.

## Serialization requirements

- **Escaping**: text values escape backslash, semicolon, comma, and line breaks (`\\`, `\;`,
  `\,`, `\n`). CR/LF input cannot inject new content lines.
- **Line endings**: every content line ends with CRLF, including the final `END:VCALENDAR` line.
  No bare CR or LF is emitted.
- **Folding**: physical lines longer than 75 UTF-8 octets are folded with CRLF followed by a
  single space. Folding never splits a multi-byte UTF-8 character; continuation-line octets
  including the leading space stay within 75. Values are unfolded by generic iCalendar parsers.
- **Formatting**: all date-times are UTC (`Z`); all-day dates use `VALUE=DATE` with no time
  component. No `VTIMEZONE` is emitted because no local-time values are stored.

## Preview and download

The form parses the produced payload into a read-only calendar preview (title, formatted local
start/end, all-day date, location, description, organizer, URL) before offering download. The
preview is built from the exact payload that will be encoded, not from separate form state.
Download uses filename `omniqr-event.ics` and MIME type `text/calendar;charset=utf-8`.

## Compatibility and limitations

- iCalendar is an open standard, but **phone cameras do not automatically create calendar
  events** from a QR code. Recipients need a scanner/calendar app that recognises iCalendar
  content or must open the downloaded `.ics` file in a calendar app.
- The payload contains one event only. Recurrence rules (`RRULE`), reminders/alarms (`VALARM`),
  attendees, attachments, `METHOD`, and multi-event calendars are not supported.
- iCalendar text is not confidential: anyone who scans or opens the `.ics` sees the title,
  time, location, description, organizer, and URL. Use OmniQR Secure separately if the whole
  payload must be confidential; that requires an OmniQR-aware recipient.
- Automated tests cover exact field output, escaping, injection rejection, DST gaps/overlaps,
  all-day exclusive ends, 75-octet UTF-8 folding, trailing CRLF, preview parsing, .ics equality,
  and independent decoder round-trips.
