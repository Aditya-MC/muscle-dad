# Manual PWA checklist: real devices

Automated tests cover a lot, but iOS standalone mode, real push delivery, the notch and the
on-screen keyboard need a real phone. Run this against a deployed HTTPS build (service workers
and push need HTTPS) before each release that touches the shell, service worker or push.

Record the device, OS version, browser version and the commit SHA.

## iPhone (Safari, iOS 16.4+)

### In a Safari tab (not installed)

- [ ] App loads; no white flash while scrolling past the top or bottom (overscroll shows the grey theme colour).
- [ ] Settings → Reminders shows the **install guide** (“Tap Share, then Add to Home Screen”), **not** a permission prompt (acceptance 12).
- [ ] Settings → App shows the iOS install guide.
- [ ] Today shows the gentle install banner after 3 logged days; ✕ hides it, and it stays hidden after a reload (30 days).

### Install

- [ ] Share → Add to Home Screen. The icon is the mascot on grey, not a screenshot.
- [ ] Launch from the home screen: the splash screen shows the mascot (light and dark mode both match the system setting), then opens at `/today` in standalone mode (no Safari UI).
- [ ] The status bar and notch don’t cover the header; the tab bar sits above the home indicator (acceptance 15).
- [ ] Install banner and install card are hidden once installed.

### Interaction

- [ ] Every button is comfortably tappable (≥ 44 px); Today’s muscle cards are big.
- [ ] Focusing any input (login, timezone, delete confirmation, reminder time) does **not** zoom the page.
- [ ] Open the delete-account sheet and focus the email field: the keyboard doesn’t hide the field or the buttons.
- [ ] Calendar → tap a day → the sheet opens; drag it down to dismiss; the backdrop tap closes it; swiping back from the edge closes the sheet before leaving the page.
- [ ] Switching tabs keeps each tab’s scroll position.
- [ ] With Reduce Motion on, sheets and route changes don’t animate.

### Offline (acceptance 9)

- [ ] Turn on Airplane Mode and launch the installed app: it opens; the status bar says “No signal. Dad will remember this for you.”
- [ ] Tick muscles for today and excuse a past day in Calendar; the pending count appears.
- [ ] Force-quit and relaunch (still offline): the changes and the pending count are still there.
- [ ] Turn Airplane Mode off and bring the app to the foreground: changes sync (“Dad’s got it.”) and appear on a second device or browser.

### Push (acceptance 12)

- [ ] Settings → Reminders → Enable reminders → the iOS permission prompt appears **only after the tap**.
- [ ] “Send test” delivers a notification with the mascot icon.
- [ ] Tapping the notification opens the app at `/today` (whether it was closed or in the background).
- [ ] Deny permission in iOS Settings → reopen the app: Reminders shows the “blocked” message and the server stops sending.

### Updates (acceptance 11)

- [ ] Deploy a new version, then reopen the app: “New version available. Reload” appears; nothing reloads by itself.
- [ ] With an unsynced change queued (offline), tap Reload: after the reload the change is still pending and syncs once online.

## Android (Chrome)

- [ ] Browser tab: Settings → App shows **Install app**; tapping it shows Chrome’s install dialog.
- [ ] Today shows the install banner after 3 logged days; dismissing it hides it for 30 days.
- [ ] Installed app: the maskable icon fills the launcher shape with no clipping of the face; the app opens standalone in portrait.
- [ ] Long-press the icon: **Log today** and **Insights** shortcuts work.
- [ ] Badge: with muscles still pending today, the launcher shows a badge or dot (if the launcher supports it); it clears when everything is done.
- [ ] Haptic tick on muscle toggles; turning Haptics off in Settings stops it.
- [ ] Gesture or hardware back closes an open sheet before leaving the screen.
- [ ] Offline flow as on iPhone; also check Background Sync: queue a change offline, close the app, reconnect, reopen. It syncs immediately.
- [ ] Push: enable, then “Send test”; tapping opens `/today`. Revoke the permission in site settings and reopen: the blocked message shows.
- [ ] Update prompt flow as on iPhone.

## Desktop sanity (Chrome, Safari, Firefox)

- [ ] Left sidebar from the `md` breakpoint up; everything works with the keyboard alone (Tab, Shift+Tab, Enter, Space, Escape closes sheets) and focus rings are visible.
- [ ] Screen reader pass (VoiceOver or NVDA): muscle toggles announce pressed/not pressed; calendar days announce date and status; insight bars announce “N%, x of y sessions”.

## Accounts and privacy (acceptance 10)

- [ ] Log in as A, browse all tabs, go offline, log out. Then log in as B (online) and go offline: none of A’s plan, logs or stats appear anywhere, and the pending count is 0.
