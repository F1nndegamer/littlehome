# Main flows

Local app: web on http://127.0.0.1:5173, API on http://127.0.0.1:8787. Test account: `awen` (display name Awen).
Seeded data is disposable and lives only in the local, gitignored `data/` folder.

## Sign in
- Start: `/` while signed out
- Steps: enter Username `awen` and Password, click "Sign in"
- Expect: dashboard heading "Good afternoon, Awen." (or the greeting for the current hour), widget cards, and the sidebar with Home active

## Wrong password shows an error
- Start: `/` while signed out
- Steps: enter Username `awen`, a wrong password, click "Sign in"
- Expect: an inline alert explaining the sign-in failed; the user stays on the sign-in screen

## Show and hide password
- Start: sign-in screen
- Steps: type a password, click the "Show password" button, then click "Hide password"
- Expect: the field switches from hidden to visible text and back without losing the value

## Sidebar navigation
- Start: signed in on Home
- Steps: click "Journal", then "Habits", then "Calendar", then "Settings"
- Expect: each page opens with its title in the topbar; the matching sidebar link is highlighted; the sidebar footer (Settings / theme / Sign out) stays visible without scrolling the page

## Theme switch
- Start: signed in on Home
- Steps: click "Dark theme" in the sidebar footer, then reload
- Expect: dark colors apply, the control reads "Light theme", and the choice survives the reload; switching back restores the light theme

## Sign out
- Start: signed in on Home
- Steps: click "Sign out" in the sidebar footer
- Expect: the "Welcome back" sign-in screen replaces the dashboard

## Habit check-off on Home
- Start: signed in on Home with "Read 20 pages" unticked
- Steps: click the "Read 20 pages" habit circle
- Expect: it becomes ticked and the count rises from "0 of 3 done today" to "1 of 3 done today"; clicking again unticks it and the count returns

## Quick capture a task
- Start: signed in on Home
- Steps: click "Capture" in the topbar, choose "Task", type a title, optionally set a due date, click Save
- Expect: a "Task added" toast; when a due date is set the new task appears under "Upcoming deadlines" with its full-word relative label (undated tasks go to the Tasks list instead)

## Search palette
- Start: signed in on Home
- Steps: click "Search…" in the topbar, type "Hobbit"
- Expect: the "Search LittleHome" dialog opens and lists the reading result for The Hobbit; Escape closes it

## Calendar all-day events
- Start: signed in on Home, with a date-only holiday whose feed timestamps are UTC midnight boundaries
- Steps: open Home and read "Today's calendar"
- Expect: the holiday row reads "All day" instead of "00:00 – 00:00" (or 01:00 – 01:00 in CET)

## Mobile navigation drawer
- Start: signed in on Home at a 390px-wide viewport
- Steps: tap the menu button, click "Journal" in the drawer
- Expect: the drawer opens over the page, closes after navigating, and the Journal page is shown

# Requested polish checks

## Sign-in screen, every theme
- Start: `/` while signed out
- Expect classic: a tidy single card on a soft background, brand, heading "Welcome back", two fields, "Sign in", and the private-by-design note below.
- Expect woodland: the same form joined to a woodland treehouse scene panel on desktop; on a 390px screen the scene sits above the form and the form remains fully visible and usable.
- Expect rain: the form joins a rainy-window scene with a warm mug and lamplight plus the quote "Let the rain wash the day away."; on mobile the scene sits above the form with no clipped text.
- Expect forest: the brand on the form card stays dark and readable; the scene shows layered gradient pines, a cabin, ferns and mushrooms with the quote "Take a slow breath among the pines."; on mobile the scene sits above the form with no clipped text.
- Expect hearth: the form card sits beside a warm fireplace-nook scene (armchair, mug on a side table, string lights, sunset window, sleeping cat) with the quote "Come in, rest by the fire."; in dark mode the room is lamplit; on mobile the scene sits above the form with no clipped text.
- Expect custom: only the user's palette, typeface, radius and pattern apply, with no built-in illustration.
- Expect Moodscape: the sign-in card joins an illustrated recipe scene and caption with the live Moodscape note, while the matching backdrop, frame and typography style apply; the scene sits above the form on mobile with no overflow or clipped text.
- Expect dark mode on every theme: scenes, fields, brand and helper text keep readable contrast; no clipped or overlapping text.
- Expect setup mode (`needsSetup`): headings "Welcome home", fields Username, Display name (optional), Password, Repeat password, and button "Create my LittleHome" still work.

## Sidebar at short desktop heights
- Start: signed in at 1440×766 in every theme
- Expect: brand text and theme ornaments (hanging plant, rain cloud, forest branch, pendant lamp) do not cover the brand; the Hearthside mantel shelf hides below 680px viewport height so the footer stays visible; navigation scrolls inside its own slim, styled scroll area; Settings, theme toggle and Sign out are always visible at the bottom.

## Dashboard polish
- Start: signed in on Home at 1440×900 and 390×844
- Expect: hero and greeting unchanged in structure; all-day holidays show "All day"; deadline relative labels read in full words ("tomorrow", "in 2 days", "1 day overdue") instead of "in 2d"; no horizontal overflow on mobile.

## No regressions
- Every flow above still passes, and the browser console has no errors.

## Visual themes: Cozy Rain, Forest and Hearthside
- Start: signed in, Settings → Appearance → Visual theme
- Steps: choose "Cozy Rain", "Forest", then "Hearthside"; check Home, Journal, Books and Settings in both Light and Dark
- Expect rain: blue-grey rainy palette, subtle falling rain streaks and shimmer, cloud sidebar ornament, rain-window hero scene and dividers; light is misty daylight, dark is rainy lamplight; text and controls stay readable.
- Expect forest: light morning clearing and dark moonlit forest with warm cabin windows; dark-green sidebar with cream/gold links, branch at the top, mini grove above the footer, fern header ornament, forest hero scene and layered treeline along the bottom; pine shapes use green gradients, never flat black.
- Expect hearth: warm oat paper and terracotta/amber controls; dark walnut sidebar with cream/gold links, hanging pendant lamp and illustrated mantel shelf above the footer; terracotta-toned page headers with a mantel ornament on pages without actions; the hero shows the fireplace room scene and a warm flame divider; dark mode is a lamplit espresso room with glowing embers; text and controls stay readable.
- Expect: the choice is saved in this browser as `lh-skin` and survives reload.

## Your own theme
- Start: signed in, Settings → Appearance → choose "Your own theme"
- Steps: edit colors on Light palette, switch to Dark palette and edit colors, change Typeface, Corner roundness and Backdrop pattern; check the mini preview updates live; reload; then press Reset
- Expect: every edit applies immediately, persists in `lh-custom-theme` across navigation and reload, and dark edits show when Theme is Dark. Contrast status shows "easy to read" at 4.5:1 or higher and a warning below that. The editor opens on the palette matching the current Light/Dark theme.
- Expect Reset restores the default custom palette, typeface, radius and pattern (button disabled when already default).
- Expect mobile (390px): the editor stacks to one column, all fields fit the viewport, and Settings has no horizontal overflow.

## Random each visit
- Start: signed in, Settings → Appearance → choose "Random each visit"
- Steps: read the visit note and helper copy, open Home, reload several times, then open a new tab
- Expect: `lh-skin` stores `random`; the page applies one concrete theme from Classic, Cozy Woodland, Cozy Rain, Forest, Hearthside or Your own theme; the visit note reads "This visit: <name>." and the Light/Dark helper text describes that theme; the picker description mentions six looks.
- Expect: reloading or opening a new tab picks a new theme each time and never repeats the immediately previous pick (tracked in sessionStorage `lh-last-random-skin`); sidebar, hero art, ornaments and sign-in scene all match the applied theme.

## Moodscape: 100 complete recipes
- Start: signed in, Settings → Appearance → Visual theme
- Steps: choose "Moodscape"
- Expect: `lh-skin` stores `dynamic`; the panel shows "Moodscape · 100 complete recipes", a unique recipe name, a scene preview and six dimensions (Scene, Backdrop, Frame, Shape, Type, Light). The page explains 20 illustrated scenes, 12 backdrops, 4 shape languages, 3 typefaces, 5 frame treatments and 100 distinct names. The recipe is persisted in `lh-dynamic-state` with a `changedAt` timestamp. Home shows the same scene in the hero and a Moodscape tag; the sidebar shows the recipe card on desktop.

## Moodscape: context and 10-minute hold
- Start: signed in on Moodscape with weather and journal mocked or available
- Steps: select Moodscape, note the active recipe, let the time cross a phase boundary (for example afternoon to dusk), wait, then advance past 10 minutes from the original selection; reload
- Expect: the first selection is locked with copy such as "Holding this theme for 10 more minutes. Moodscape changes at most once every 10 minutes." Crossing a phase inside the hold keeps the current recipe and its `changedAt` unchanged, while showing the remaining minutes. Once the original hold expires, a fitting recipe for the new context takes over once, `changedAt` is rewritten and the new recipe is locked again. Reloading keeps the same recipe and hold. Once the hold is ready, a recipe that still fits stays; when it no longer fits, the next selection may take over.

## Moodscape: mood and weather controls
- Start: signed in on Moodscape, Settings → Moodscape panel
- Steps: check "From your journal" with a recent journal mood, pick a mood face, then press "Follow journal mood"; enter a city and press "Set city"; press "Reset place" or test with `/api/weather` unavailable
- Expect: the newest journal mood from the last seven days feeds the recipe when present. A manual mood persists in `lh-dynamic-mood`, updates the mood label immediately and can be released with "Follow journal mood". City lookup updates place, conditions and temperature, saves `lh-dynamic-place` with source `city`, and never calls a weather service from the browser. Reset clears the saved place and weather; if the helper returns `{ available: false }`, the panel reads "Weather unknown" and the page keeps working without console errors. "Use my location" asks the browser for precise location only when pressed.

## Moodscape: theme gallery
- Start: signed in on Moodscape, Settings → Moodscape panel
- Steps: open "All 100 Moodscape themes", inspect cards, filter by Dawn, then return to All 100; switch Light and Dark; repeat at 390px
- Expect: all 100 recipes render as preview cards inside a contained scroll area. Each card shows its scene preview, Scene, Backdrop, Frame, Shape, Type and Moment labels, and Light/Dark palette rows with five swatches each. Exactly one card is marked Current and matches the active recipe name, including after reload and after switching Light/Dark while the previews repaint. Filtering Dawn shows 20 dawn recipes and hides the Current badge until an afternoon recipe is in that filtered set; All 100 restores every card and the badge. On mobile the gallery is one column, fits the panel with no horizontal overflow, and keeps the Current card marked.

## Moodscape: Home status and mood history
- Start: signed in on Moodscape on Home with mocked or available weather and several dated journal moods
- Steps: read the Moodscape right now card and What shapes this theme card; then set a manual mood in Settings and return Home; finally test with no journal moods
- Expect: the compact status card names the active recipe, weather, temperature, place, mood, mood source and 10-minute hold state, with a "Tune in Settings" link. The signals card plots the latest ten unique journal mood days chronologically, names the newest journal mood and date, and explains the seven-day journal rule. The signal list shows the current time of day, weather, mood, season, weekday/weekend and hold state, even while an older recipe is being held. A manual mood leaves the plotted history unchanged, adds a dashed manual line with an override legend and updates the status card. With no journal moods, the chart is replaced by a calm "No journal moods yet" state and the status reads "Default calm". Desktop and 390px layouts have no clipped chart or horizontal overflow.

## Moodscape: mobile and sign-in
- Start: `/` while signed out with `lh-skin` set to `dynamic`; also signed in on Moodscape at 390px
- Expect: the sign-in screen shows a Moodscape scene, note and atmosphere; Home shows the dynamic hero scene, status widget, mood chart and two-column signal list; Settings stacks the recipe panel, controls and gallery to one column; no horizontal overflow or clipped controls. A signed-in flow with mocked sync has no console errors.

## Old themes and random remain intact
- Start: signed out or signed in, switch through Classic, Cozy Woodland, Cozy Rain, Forest, Hearthside and Your own theme
- Expect: each applies its original `data-skin`, artwork and styling with no Moodscape atmosphere or scene. "Random each visit" still chooses only those six handmade looks and never picks Moodscape.

## Installable app (PWA)
- Start: signed in on a phone or desktop browser
- Steps: open the browser menu and choose "Install app" / "Add to Home Screen", then open LittleHome from the home screen or app list
- Expect: the app opens full screen with the LittleHome leaf icon and name, starts at `/`, and does not show browser tabs. In DevTools → Application, `sw.js` is active and no `/api/` responses appear in the cache. `/sw.js` is served with `Cache-Control: no-cache`.

## Today flow on Home
- Start: signed in on Home `/`
- Steps: check a habit in step 1, write and save a short journal line in step 2, pick a top task in step 3, then press "Close the day", answer the three questions and pick a task for tomorrow, then press "Close the day"
- Expect: each step shows its done state. The journal line saves once and edits in place. "Close the day" creates one guided journal entry titled "End of day · <date>" with the three questions, and the chosen task's due date becomes tomorrow. Closing again edits the same entry. On Sunday the card also shows the weekly review nudge with real numbers and links to Insights → Weekly review.

## Rediscover card on Home
- Start: signed in with at least one resting project, stale goal or old note
- Steps: open Home `/`
- Expect: a small Rediscover card shows resting projects, stale goals and old notes as links. It is hidden when there is nothing to show and is hidden while customizing the dashboard.

## Quick mood check-in on Home
- Start: signed in on Home `/`
- Steps: click one mood face (Rough, Low, Okay, Good, Great) on the Quick mood card; try a second face within 15 minutes; click Edit on the saved check-in, pick another face and press "Save mood"; after 15 minutes, click a face again
- Expect: one click saves the mood with a "Mood saved" toast; the card shows the time, face and label under "Today's mood check-ins" and the count rises. Until 15 minutes pass, the faces are disabled and the card reads "Next check-in in N min". Editing changes that check-in's mood without adding a new one or resetting the wait; the mood buttons stay disabled until the original 15 minutes pass. After 15 minutes a new face adds a second check-in for the same day. The card is hidden while customizing the dashboard. When the server answers 429, an error toast shows the server message, for example "You can check in again in 12 minutes", and the card reloads its countdown.

## Push notifications and reminders
- Start: signed in as the owner, desktop browser or installed phone app, Settings → Notifications & reminders
- Steps: press "Turn on notifications for this device", allow the permission, press "Send test"; turn on the morning reminder, evening nudge and Sunday weekly review times and press "Save reminder settings"; close all LittleHome tabs or windows; wait for the reminder time
- Expect: the test notification arrives with the LittleHome icon; at the set times the server sends a morning summary (events, due tasks, habits done), an evening nudge (skipped if the day is already closed) and, on Sunday, a weekly review message with real week numbers that opens `/insights?tab=weekly`. Each reminder is sent at most once per day (weekly once per week). "Turn off on this device" removes only this device.
