# Scope

What STITCH-WRIGHT does, what it does not do, and how far its numbers can be trusted.

## What it does

- Turns a blocked swatch into a stitch and row gauge.
- Turns measurements and ease into stitch and row counts, rounded up to a stitch repeat.
- Spreads increases or decreases evenly over a number of rows.
- Edits stitch charts and checks that each row uses exactly the stitches on the needle.
- Writes row-by-row instructions from a chart.
- Shows 2 to 9 graded sizes from one step. Graded sizes are shown, never stored.
- Recalculates counts for a different gauge.
- Tracks yarn lots and picks lots for a pattern, matching dye lots where possible.
- Duplicates a pattern, with its measurements, shaping and notes, for trying a variation.
- Exports instructions, SVG charts, chart JSON and full backups.

## What the numbers mean

Counts are integer arithmetic on what you enter. They do not promise fit, drape or yardage. Work a swatch, block it and measure it.

### Yarn figures are an ESTIMATE

Metres = stitches x factor / 1000, plus your safety margin. The factors are averages, not a measurement of your yarn.

| Family | Metres per 1000 stitches |
| --- | --- |
| stockinette | 26 |
| garter | 30 |
| rib | 34 |
| cable | 40 |
| lace | 18 |
| colourwork | 34 |

Needle size, yarn weight and tension change the real amount.

## Limits

| Item | Limit |
| --- | --- |
| Chart | 500 rows, 300 columns, 100000 cells |
| Pattern | 24 measurements, 120 shaping lines |
| Patterns stored | 2000 |
| Charts stored | 6000 |
| Yarn lots stored | 2000 |
| Revisions | 60 for each record, 5000 in total |
| Chart undo | 200 steps |

- Row 1 is at the bottom of a chart. Right-side rows read right to left.
- A symbol names the stitch worked on that row. Wrong-side rows are not translated.
- Mirror reverses the cells and swaps left and right cables. It does not swap paired decreases such as k2tog and ssk.
- Grading adds the same step to every size. It does not follow a sizing standard.
- Darkroom Amber is a colour choice, not a safelight.

## Browser versions

The app needs Chrome, Edge or Android System WebView 111, Firefox 115, Safari 16.4, or anything later.

## Data and privacy

- Records stay in one IndexedDB database on the device. There is no account, telemetry, advertising or remote font.
- On Android, the app runs inside Android System WebView, a separate app from Google. While any WebView app starts, WebView itself may load fonts from Google Play services. If Play services restarts in those first seconds, Android can close the app. Saved work is not affected; open the app again.
- Android closes and reopens the app's screen when the system text size or colours change. On Android, an unsaved pattern or chart is kept in the vault and comes back as unsaved. Its undo history does not, and neither does a half-filled swatch or yarn form. Backups leave these drafts out. In a browser, the tab asks before it closes with unsaved changes.
- Clearing the site data deletes the work. Export a backup regularly.
- If IndexedDB or Web Crypto is missing, the app runs in memory only and says RESTRICTED. Nothing is kept after the tab closes.
- If WebGL2 is missing, the app draws a simpler background and says SIMULATOR ACTIVE. Every tool still works.
- Backups are readable unless you set a passphrase. A lost passphrase cannot be recovered.

## Sync

Sync is off until you enter your own relay address, workspace id, bearer token and passphrase.

- Records are encrypted on the device with AES-256-GCM. The key comes from the passphrase through PBKDF2 with 600000 rounds.
- The relay sees the workspace id, record type, operation id, size and time. It does not see names or content.
- When two devices change the same record, the higher revision wins. The app does not merge edits inside a record.
- The relay is a small Python server meant for one person or a small group.

## Android

- The offline APK asks for no permissions. The sync APK asks for INTERNET only.
- Files are opened and saved through the system file picker.
- The Content-Security-Policy header is sent by the web host. It does not apply inside the APK.
- The mobile preview in the app is a frame for checking layout. It is not an emulator and grants no native permissions.

## Not included

- PDF export, printing layouts and pattern marketplaces
- Photo or scan import
- Row counters and timers
- Garment size standards or body measurement charts
- Accounts, sharing links and real-time collaboration
- An iOS app
