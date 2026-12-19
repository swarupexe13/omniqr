# Structured presets — payload notes

Status: **Implemented in Phase 1B** \
Scope: Wi-Fi, contact, email, SMS, phone, location, calendar event

## What these presets are

The presets build familiar text payloads that ordinary scanner applications already understand. They
are **not** a new OmniQR container, are not encrypted, and can be read by anyone who obtains the QR
image. The generated payload is shown in the interface before export so the exact content is not
hidden.

All payloads are UTF-8. The classic QR encoder still enforces its global capacity limit; content is
never silently truncated.

## Wi-Fi

Target format, following the widely used `WIFI:` convention:

```text
WIFI:T:<WPA|WEP|nopass>;S:<ssid>;P:<password>;H:true;;
```

- `S` is the SSID, encoded verbatim. A blank or whitespace-only SSID is rejected.
- `P` is present for WPA and WEP. An open network (`nopass`) omits `P`.
- `H:true;` is present only when the network is marked hidden.
- The characters `\`, `;`, `,`, `:`, and `"` are escaped with a leading backslash inside values.
- The `WPA` token is used for WPA/WPA2/WPA3 personal networks because that is what common scanners
  expect. Enterprise networks using 802.1X are not represented by this preset.
- Passwords are not checked against router-specific rules; the user must enter the real credentials.

**Privacy:** the password is inside the code. Anyone who scans it can join the network. The UI
repeats this warning. A guest network is safer to share publicly.

## Contact

vCard 3.0 text with CRLF line endings:

```text
BEGIN:VCARD
VERSION:3.0
N:<last>;<first>;;;
FN:<first last>
ORG:<organisation>
TITLE:<role>
TEL:<phone>
EMAIL:<email>
URL:<website>
ADR:;;<address>;;;;
NOTE:<note>
END:VCARD
```

- First name is required; all other fields are optional and omitted when empty.
- Values escape `\`, `;`, `,`, and line breaks (`\n`).
- The address is stored in the street component of `ADR`; a full structured postal address is not
  offered yet.
- Email addresses are checked with a practical pattern, not the complete RFC 5322 grammar.
- Websites are not rewritten. Users should include `https://` so scanners can open them directly.
- Long lines are folded at 75 UTF-8 octets with continuation spaces, without splitting characters.

**Privacy:** contact details are encoded in plain text in the code.

## Email

`mailto:` link with percent-encoded optional subject and body:

```text
mailto:hello@example.com?subject=Hello%20there&body=Line%201
```

- The recipient address is required and checked with a practical pattern.
- Empty subject or body parameters are omitted.
- Multiple recipients and display names are not supported yet.
- Scanning opens the mail application; it does not send a message.

## SMS

```text
SMSTO:<number>:<message>
```

- Number formatting characters (spaces, parentheses, dots, hyphens) are removed.
- The number must contain 3–15 digits with an optional leading `+`.
- The message is verbatim and may contain colons. An empty message produces `SMSTO:<number>`.
- Some scanners only open the dialler or prefill the number; message support varies.

## Phone

```text
tel:<number>
```

- The same number normalisation and 3–15 digit rule applies.
- A scan never places a call automatically.

## Location

```text
geo:<latitude>,<longitude>
```

- Decimal degrees in WGS 84.
- Latitude must be between -90 and 90; longitude between -180 and 180.
- The scanner chooses its own map provider; no label, altitude, or place name is included.

## Calendar event

Complete RFC 5545 iCalendar object with `VCALENDAR` and one `VEVENT`:

```text
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//OmniQR//Event QR//EN
CALSCALE:GREGORIAN
BEGIN:VEVENT
UID:<generated>@omniqr.local
DTSTAMP:<UTC timestamp>
DTSTART:<UTC timestamp or VALUE=DATE>
DTEND:<UTC timestamp or VALUE=DATE>
SUMMARY:<title>
LOCATION:<location>
DESCRIPTION:<description>
ORGANIZER;CN=<name>:mailto:<email>
URL:<https://…>
END:VEVENT
END:VCALENDAR
```

- Title and start are required; end, location, description, organizer (name requires email), and
  event URL are optional.
- Timed wall-clock input is interpreted in the selected IANA time zone (or UTC when omitted),
  converted to UTC (`YYYYMMDDTHHMMSSZ`), and emitted with UTC `DTSTART`/`DTEND`. DST gaps are
  rejected; repeated fall-back times resolve to the earlier occurrence.
- An end time before or equal to the start time is rejected.
- All-day events use `VALUE=DATE`. The UI's end date is the inclusive last day; the encoded
  `DTEND` is the exclusive next day (a single-day event ends the following day).
- Text values escape `\`, `;`, `,`, and line breaks; CR/LF injection is rejected. Every content
  line, including the final `END:VCALENDAR`, ends with CRLF. Lines fold at 75 UTF-8 octets
  without splitting characters.
- The form shows a read-only calendar preview built from the exact payload and can download the
  identical content as `omniqr-event.ics`.
- The payload contains no `VTIMEZONE`, recurrence rules, alarms, attendees, attachments, or
  `METHOD`. See the dedicated [iCalendar event specification](icalendar-event.md).
- Phone cameras do not automatically create calendar events from the QR code; recipients need
  a calendar-aware scanner app or must open the downloaded `.ics` file. This limitation is
  stated in the UI.

## Validation and failure behaviour

- Required fields are marked in the UI; incomplete drafts do not produce a partial QR code.
- Invalid values produce a user-safe message that does not echo the entered value.
- The QR preview reports an error rather than showing stale content.
- Nothing is persisted or transmitted; fields live in memory for the current page only.

## Verification

Automated tests assert exact payload strings, escaping, UTF-8 line folding, date/range validation,
and independent jsQR round-trips for every preset. The web tests cover form-to-payload wiring and
validation states. A Wi-Fi payload exported from the real interface was additionally decoded with
OpenCV's independent QR detector as a one-off manual check. These tests prove payload round-trip,
not how every scanner app interprets a preset.

## Known limitations

- Scanner support for each payload schema varies by app and platform.
- vCard and iCalendar folding is tested textually, not against every parser.
- Wi-Fi passwords and contact details are visible to anyone who scans the code.
- No physical compatibility matrix exists yet.
- Structured presets do not add encryption, signing, expiry, or revocation.
