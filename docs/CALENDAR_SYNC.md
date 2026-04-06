# Calendar: Apple Calendar, Google Calendar, and Logiq OS

Logiq OS stores events in the **browser** (localStorage). It does **not** perform two-way sync with Apple or Google APIs by default (that would require OAuth, refresh tokens, and a secure backend).

## What works today

### 1. **Export `.ics` (recommended)**

- Use **Download calendar (.ics)** on the Calendar & tasks page.
- **Apple Calendar**: File → Import, or double-click the `.ics` file.
- **Google Calendar**: Settings → Import & Export → Import.
- **Outlook**: Open the `.ics` file or import via calendar settings.

You can re-export periodically to refresh external calendars (one-way).

### 2. **Open in Google Calendar (single event)**

- In the event detail modal, **Add to Google Calendar** opens a prefilled Google **template** URL.
- No OAuth; you confirm/save in Google’s UI.
- Apple does not offer the same universal URL; use `.ics` for Apple.

### 3. **Hide derived events**

- Earnings / LP / deal-driven events can be **removed from this calendar view** (hidden IDs stored locally). They do not delete CRM or portfolio data.

## If you need live two-way sync

You would need:

- **Google**: Google Calendar API + OAuth (typically a small server or serverless function to hold client secrets and refresh tokens).
- **Apple (iCloud)**: CalDAV with app-specific password or Apple’s newer auth flows — same story: not safe to do purely in a static SPA with secrets.

Those are intentional platform boundaries. For a firm internal tool, **ICS export + periodic import** or a dedicated integration project is the practical path.
