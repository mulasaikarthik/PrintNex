# Manual printer tests (Windows)

These need a real Windows PC and printer. Record pass/fail and the printer
model for each. Use the sample files in `tests/fixtures`.

Start the app: `npm run desktop:start` from the repository root.

| # | Steps | Expected |
| --- | --- | --- |
| 1 | Open the app | Every installed printer is listed by name. Status shows a value or "Not reported by the system" |
| 2 | Choose your printer, press **Print test page** | One A4 page prints. Message says "Windows accepted…". Ruler measures 150 mm; the 10 mm border is complete on all 4 sides; colours print in colour |
| 3 | In history, press **Printed** | Status becomes "Printed (confirmed)" |
| 4 | Open `a4-3-pages.pdf`, Pages `1,3`, Copies `2`, press Print | 4 sheets: pages 1, 3, 1, 3 (collated) |
| 5 | Press Print again for the same file | A confirmation asks before printing again. Cancel prints nothing |
| 6 | Double-click Print quickly on a new file | Only one job prints |
| 7 | Open `mixed-sizes.pdf`, Scaling **Actual size**, Pages `1` | The border is 10 mm from the paper edges (±1 mm) |
| 8 | Open `landscape-photo.jpg`, Colour **Grayscale** | Prints landscape, no colour, not stretched |
| 9 | Two-sided **long edge** on a duplex printer, 2+ pages | Prints on both sides. On a printer without duplex: one-sided |
| 10 | Turn the printer off or unplug it, then print | App shows "Sent to Windows print queue" or "Outcome unknown" (not "Printed"). Job waits in the Windows queue. Nothing reprints automatically |
| 11 | Remove the printer in Windows Settings while it is selected, press Refresh | Printer shows "(not found)" and Print is disabled. No other printer is used |
| 12 | Close the app with Task Manager while a long job is "Sending", reopen | The attempt shows "Outcome unknown" and asks you to check the printer |
| 13 | Try a `.exe` renamed to `.pdf` | Rejected: "not a valid PDF, JPG or PNG file" |
