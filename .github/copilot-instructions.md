# EventInfoPage & New Page Conventions (2026 Update)

## New Page/Component Rules

- All pages must extend BasePage (js/pages/base-page.js) for lifecycle, event handling, and UI updates.
- Use appState for all user/session/auth state and event-driven updates.
- Render UI via component classes or functions—no direct DOM manipulation or inline scripts.
- Move all custom styles to CSS files (no inline styles).
- Use EventTarget/event-driven architecture for component communication.
- Clean up all event listeners in cleanup().
- Document new shared patterns in copilot-instructions.md before implementation.

## Example: EventInfoPage

- See js/pages/event-info.js for BasePage inheritance, appState usage, and componentized event cards.
- All custom styles in css/components/event-info.css.
- event-info.html renders via EventInfoPage class, not inline HTML.

## Migration Guidance

- Refactor legacy pages to follow these conventions as features are updated.
- New features/components must follow this pattern for maintainability and consistency.

### Module Import/Export Consistency

For all shared modules (e.g., navigationController, appState, EventBus):

- Always use named exports in the module file.
- Always use named imports in consuming files/pages.
- Example:
  - In js/components/navigation.js:
    export { navigationController };
  - In HTML or JS:
    import { navigationController } from './js/components/navigation.js';
- Do not use default exports for shared modules.
- Ensure the export statement is present in the module file before importing.
- If you need a singleton, export the instance (not the class).

# Unified Code Design Pattern (2026 Update)

## AppState Singleton

All authentication, user, and session state is managed by `appState` (from js/app.js). All pages and components must use `appState.getCurrentUser()`, `appState.getUserId()`, and `appState.getSupabase()` for state access.

## Event-Driven Architecture

All state changes (user loaded, error, logout) are communicated via events. Use `appState.on(eventType, handler)` for subscriptions and always clean up listeners in `cleanup()`.

## BasePage Inheritance

All pages must extend `BasePage` (js/pages/base-page.js), which handles initialization, event subscriptions, and lifecycle. Override `onReady()` for page-specific logic.

## Component Communication

Use EventBus and custom events for all cross-component/page communication. Avoid direct parent-child references.

## Centralized Error Handling

Use `showError()` and `showSuccess()` from BasePage for all user-facing feedback. Do not implement custom error UIs in individual pages.

## UI State Updates

Use provided methods (`setPageTitle`, `updateMarqueeUsername`) for all page-level UI changes. Do not duplicate these in child pages.

## No Direct DOM Manipulation

All DOM updates must go through component/page render methods or APIs.

## Lifecycle Management

Always implement and call `cleanup()` in pages/components to remove event listeners and intervals.

### Global Component Update Policy (2026)

**Global Navigation & Mobile Menu:**

- Any changes to navigation markup, mobile menu treatment, or navigation logic must be applied to ALL pages and components that use navigation.
- Navigation markup and logic are defined in js/components/navigation.js and must be kept consistent across dashboard.html, challenges-submit.html, leaderboard.html, invitation.html, admin-approvals.html, event-info.html, and any new pages.
- When updating navigation or global components, always update all relevant HTML files and shared JS modules.
- Document the global update pattern in copilot-instructions.md before implementation.
- For mobile menu: default is closed, users must open via toggle, and markup/classes must match across all pages.
- The fixed mobile bottom menu (`<bottom-menu>`, `has-bottom-menu`) was removed in 2026; the hamburger nav is the only site navigation. Don't add fixed bottom bars that compete with the wallet portal.

**Instructions for Contributors:**

- When making changes to navigation or global UI components, search for all usages and update them globally.
- Confirm consistency in markup, CSS, and JS logic for navigation and mobile menu.
- Add a note in copilot-instructions.md describing the update and affected files/components.

### Brispace Visitor Navigation Split (2026)

- Brispace visitor surfaces use a dedicated partial: `templates/partials/navigation-visitor.ejs`.
- This split currently applies to:
  - `templates/brispace.ejs`
  - `templates/friends.ejs`
  - `templates/user.ejs`
  - `templates/scoreboard.ejs`
- Keep `templates/partials/navigation.ejs` for participant/event app surfaces (dashboard/challenges/event-info/admin/cocktail pages).
- The visitor partial intentionally keeps visitor-first menu items with reduced participant-specific branching.
- If global navigation shell/markup changes (logo/header/toggle structure), update both partials to avoid drift unless the divergence is intentional.

### Account Center + Notification Badge (2026)

- The top-right `profile-nav-link` now routes to `/account` (Account Center) instead of directly to `/users/:username`.
- `/account` is the signed-in hub for notification inbox + account-facing surfaces (including the dashboard-style achievements section).
- Unread notification state is represented in navigation via `navData.unreadNotificationCount` and rendered as a small badge on the profile icon.
- Any changes to profile icon destination, unread badge markup, or unread count hydration must be applied to both:
  - `templates/partials/navigation-visitor.ejs`
  - `templates/partials/navigation.ejs`
- Keep server-side nav hydration in `server.js` aligned with badge rendering expectations.
- The achievements section is always visible to signed-in users, including users with no awards. Earned badges retain their details and use `image_url` when available (first-letter fallback).
- `js/utils/account-achievements.js` builds the server-filtered payload for the initial HTML and signed-in `GET /api/account/achievements` refresh. Never fetch the full achievement catalog from AccountPage or send unearned secret names/hints to the browser.
- Unearned slots show `???` plus a one-line `metadata.hint` when available, never points (points are also omitted from the locked payload). Only visitor-eligible, profile-visible, non-Walktober achievements get slots; unearned birthday/event achievements and Walktober awards are omitted because these events cannot be earned again. Earned achievements remain visible regardless of these flags.
- Unearned hidden achievements in that discovery scope contribute only to a single `+N secret ones` line. Completion totals count earned badges plus visible locked slots, excluding undiscovered secrets and omitted tiers.
- Hint copy lives in `achievements.metadata.hint`, set per key in `sql/2026_10_28_account_achievement_hints.sql` (edit and re-run). The same file seeds `TODO hint` for any other slot-eligible row without copy (skips `walktober_<year>_*`). New visitor-eligible achievements need a hint row added.
- Locked visuals live in `css/components/account.css`: `--account-locked-opacity`, `--account-locked-grayscale`, `--account-locked-icon` (first image), `--account-locked-icon-2` through `-6`, and `--account-locked-icon-size`. The six `images/*_achievement-lock.gif` assets repeat across locked slots via `data-lock-icon` (1 through 6), independently of the earned badge count. Each slot keeps its assigned GIF; there is no timed image swapping or timer cleanup. GIFs retain their native animation.
- Account achievement groups use `is_visitor_eligible` from the server: non-eligible earned badges go under "Brian's Birthday", without per-badge scoring labels. The section explains that birthday points do not count toward BriSpace rank. This is presentation only; leaderboard scoring remains unchanged, including Walktober points.
- Earned `walktober_<year>_*` achievements appear in earned-only event sections titled "Walktober <year> achievements" (newest year first), without repeating the year beneath icons. Each year's Ghost Writer (streak) and Ghoul Getter (goal_days) ladders show only the highest earned tier; all earned tiers still count toward points and completion totals. Server-supplied year/ladder/tier data is limited to earned badges; show tier numbers over ghost/ghoul art and retain names, descriptions, and earned points. Unearned Walktober awards remain omitted. Size/overlay knobs are `--account-wt-*` in `account.css`.

- Collapsed Walktober ladder icons show the sum of points from every earned tier in that ladder/year, not just the highest tier's points. Aggregation is display-only and must not mutate the earned payload or inflate totals on re-render.
- Earned `advent_<year>_*` achievements get the same treatment: the server tags them with `advent_year` (never a locked slot; `SEASON_KEY` in `account-achievements.js` covers both event prefixes), and the page renders them in earned-only "Yeti, Set, Go <year> achievements" sections (`#accountAdventAchievements`, above Walktober) through the shared `renderEventAchievements()` in `js/pages/account.js`. Advent has no ladders, so nothing collapses; it reuses the `.account-walktober-*` list styles. A new seasonal event = a new year regex/tag on the server, a container in `account.ejs`, and one more `renderEventAchievements()` call.
- Account event-copy spacing and Walktober caption layout use `--account-event-copy-gap`, `--account-wt-caption-width`, `--account-wt-caption-size`, and `--account-wt-caption-gap`. Tier overlays use line-height 1 like Walktober so the number stays in the artwork's top blank space; captions wrap within their badge column.

### Notification Action Destinations (2026)

- Notification payloads should include a context-specific `url` whenever possible so both Account Center links and Web Push clicks land on the relevant surface.
- Use section anchors for profile-context notifications:
  - Wall post notifications should target the recipient profile wall (`#wall-entries`).
  - Top 8 notifications should target the actor profile Top 8 section (`#topn-display`).
- Use optional `action_label` in notification payload data for per-type CTA text in Account Center (fallback remains generic).
- Keep producer routes (`routes/api-users.js`) and Account rendering (`js/pages/account.js`) aligned so action labels and destinations stay consistent.

### Wall Mentions (2026)

- Profile wall comments can tag people with `@username` (typed, picked from the @ dropdown, or added by a comment's Reply button).
- `POST /api/users/:id/wall` parses tags (`@` must start the text or follow a non-word char, so emails don't match), lowercases + dedupes, caps at 10 people, and sends each a `wall_mention` notification (inbox + push). The comment author and wall owner are skipped (the owner already gets `wall_post_received`). Unknown names are ignored. No schema change; tags live only in the message text.
- Any registered user can be tagged, but the dropdown (`GET /api/users/mention-search?q=`, signed-in only) only suggests published profiles. It matches username or display name and always inserts `@username`.
- Dropdown component: `js/components/mention-autocomplete.js` + `css/components/mention-autocomplete.css`.
- `createCommentCard()` takes `highlightMentions` (wraps `@tags` in `.myspace-comment-mention`, text-only, no links) and `onReply`. Mention color uses `--wall-mention-color`, which follows `--profile-theme-link` on themed profiles.
- Account Center groups `wall_mention` under "Mentions".

### Wall Emotes (2026)

- Profile wall comments can include tiny retro GIF emotes. Comments stay plain text in `profile_wall.message`; no server or schema change.
- Syntax: `:key:` (key starts with a letter: `[a-z][a-z0-9_-]*`) or a classic smiley alias (`:)`, `:(` ...). Aliases only match with whitespace/start before and whitespace/end/`.,!?` after, so `http://`, `x:P`, `(8)` stay text. Unknown keys stay text.
- Catalog: `js/constants/wall-emotes.js` (`WALL_EMOTES`: `key`, `src`, `label`, `width`, `height`, optional `aliases`). GIFs live in `images/emotes/` (current set: classic 19×19 MSN Messenger faces). Spec: transparent GIF, about 19px tall, at most ~48px wide, shown at native size.
- Rendering: `createCommentCard({ renderEmotes: true })` (only `js/pages/user-profile.js` turns it on; the event-info wall stays text-only). `<img>` src always comes from the catalog, `alt` is the typed text. Max `MAX_EMOTES_PER_COMMENT` (12) per comment; extras render as text.
- Composer: `js/components/emote-picker.js` (grid button next to Post), a second `MentionAutocomplete` instance for `:` (local catalog), and a live preview line under the textarea.
- CSS knobs (`css/components/myspace-comments.css`): `--wall-emote-zoom`, `--wall-emote-nudge`, `--wall-message-line-height`.
- Notifications never include comment text. If a future notification or preview shows comment text, strip emote tokens first.

### Account Notification Center Grouping (2026)

- The Account Center notification feed is compact and grouped by notification type using `<details>` sections.
- The feed shows a rolling 7-day window of notifications (newest-first within each type group).
- Group summaries show unread/total counts and items remain newest-first within each group.
- Read behavior is group-open based: opening a type group marks unread notifications in that group as read.
- Notification cards are full-row clickable (mouse + keyboard) and should navigate to the contextual destination URL.
- The Account feed no longer uses an Unread/All toggle; recent history remains visible after read state changes.
- Keep this behavior aligned between `templates/account.ejs`, `css/components/account.css`, and `js/pages/account.js`.

### Brispace Achievement Leaderboard Scope (2026)

- `achievements.is_visitor_eligible` controls whether an achievement counts toward Brispace rank.
- Keep participant-only achievements (`all_assigned_completed`, `first_challenge`, `three_challenges`, `the_challenger`) excluded from Brispace ranking unless requirements change.
- No schema change is required in `user_achievements` for this split; filtering happens via the achievement catalog flag and leaderboard view.
- `achievements.show_on_profile` (default true) keeps event-only achievements (e.g. Walktober ladder tiers) off Brispace profile badges. Points still count on every leaderboard, and Account Center / dashboard lists still show them. Both profile queries (`routes/users.js`, `js/pages/user-profile.js`) filter on it.
- Profile badges label `walktober_<year>_*` achievements as "Walktober <year>: <name>" unless the name already says Walktober (`profileAchievementName()`, duplicated in both profile files; keep them in sync). This keeps short names like "1st place" readable outside the Account Center's year sections.

### Slot-Based Media System (2026 Ads & GIFs)

**Purpose:** Keep ad/GIF catalog and placement logic out of `server.js`, and allow routes/templates to choose where media appears via slot plans.

**Behavior:**

- Media catalog lives in `js/utils/sidebar-media.js`.
- Catalog metadata is **area-based** (for sizing/placement) via `allowedAreas` such as `sidebar` or `main`.
- Catalog metadata is **not page-targeted**; routes decide slot layout per page.
- Slot selection is done by `buildMediaSlots({ req, isSignedIn, slotPlan })`.
- A slot can request any count (example: 2 sidebar ads) and supports route-level forced content.
- Selection is de-duplicated across the full page render so the same media item does not appear in multiple slots.

**Server Integration:**

- Routes pass a slot plan (for example `mainPromo` and `sidebar`) and receive:
  - `slots` (selected media by slot key)
  - `adKeys` (trackable ad IDs for completion logic)
  - `anyGifStepper` (whether `gif-stepper.js` is needed)
  - `test` (debug test pagination info)
- Keep route files focused on content/query logic; avoid embedding media-catalog arrays in `server.js`.

**Template Integration:**

- Shared slot rendering lives in `templates/partials/media-slot.ejs`.
- `templates/brispace.ejs` and `templates/scoreboard.ejs` each render:
  - one `mainPromo` slot in `myspace-main`
  - one `sidebar` slot configured for two ads
- `templates/friends.ejs` keeps the scam creative explicitly in the page layout (not via catalog metadata), and uses slot-based ads in the sidebar.

**Tracking + Achievement:**

- Click tracking uses media/ad IDs with localStorage key `sidebar-ads-clicked`.
- `ad_completionist` is triggered when all catalog ad keys in `adKeys` have been clicked.
- Tracking is initialized once per page and applies across all rendered slots.

**Global Update Policy:**

- Keep shared slot behavior aligned across `templates/brispace.ejs`, `templates/scoreboard.ejs`, and `templates/friends.ejs`.
- If slot rendering, catalog metadata, or selection behavior changes, verify no-duplicate behavior across all slots on a page.
- For ad additions/edits, update `js/utils/sidebar-media.js` catalog entries with `id`, `allowedAreas`, and any overlay/audio metadata.
- Ad creatives can optionally include `imageMaxWidth` (for example `"320px"`); when set, slot rendering constrains and centers the media block in the container.
- Catalog entries can include `pinUntil: "YYYY-MM-DD"` to be placed first in every matching slot (area/type/audience) through that date; after it, the entry is dropped from the catalog entirely (rotation and `adKeys`), so it never blocks `ad_completionist`.
- Catalog entries can set `partial: "advent-promo"` instead of `src` to render an animated CSS promo (`templates/partials/advent-promo.ejs` + `css/components/advent-promo.css`; the Yeti chase reveals the logo, then wipes it before the next lap). `on-a-stick.html` has a static copy of the same markup; keep them in sync. Promo class/file names avoid "ad" so blockers leave them alone.

### Walktober (2026)

October step-logging event at `/walktober` (Brispace layout, `theme-walktober` body class).

- Schema: `sql/2026_10_03_walktober.sql` — `walktober_seasons` (one row per year; dates, `edit_until`, `min_goal`, `closed_at`), `walktober_participants` (year + user + `daily_goal`), `walktober_entries` (one row per user per day), `walktober_totals` view. RLS on with no policies; all access goes through `routes/api-walktober.js` (service role + signed cookie).
- A row with `steps = 0` is a logged zero; no row means unlogged. Days can be edited but not cleared (no DELETE route), so `created_at` always reflects when the day was first logged.
- Setting a goal = joining. The goal can change until the first entry exists, then it's locked (server-enforced, 409).
- Entries are editable for any season day up to "today" (server cap = UTC+14 date) until `edit_until` or until the season is closed.
- Goal progress % = total ÷ (goal × days in season); daily average shown = total ÷ days logged.
- Community lists and medal ranking include every walker (published or not); names only link to `/users/:username` when the profile is published.
- Sidebar crew box: Most steps Top 4 (medals for 1–3, "you" row appended if outside), then "Latest Big Stepper": the latest day with a leader, up to the viewer's local yesterday, switching over at 10am local (`LEADER_SWITCH_HOUR` / `leaderCutoff()` in `js/components/walktober-lists.js`), capped at `ends_on`, hidden until a leader exists. Both link to the full leaderboard.
- Daily top walkers come from the `walktober_daily_leaders` view (`sql/2026_10_03_walktober_daily_leaders.sql`). Ties all get the day; days where everyone logged 0 have no leader. "Days on top" shows in Your numbers only when ≥ 1.
- `/walktober/leaderboard` (template `walktober-leaderboard.ejs`, page `js/pages/walktober-leaderboard.js`, API `GET /api/walktober/:year/leaderboard`) shows full Most steps + Goal progress boards for everyone who joined; unlogged walkers sit at the bottom of Most steps with no place. It also shows "Latest top steppers" (same day as the sidebar's Latest Big Stepper, listing everyone who logged that day; logged zeros sit last with no place) and "Longest streaks" (longest run of on-time days per walker, same on-time rule as the streak achievement).
- On-time grace: `LAUNCH_GRACE` in `routes/api-walktober.js` lets days before launch count as on time if they were logged by a cutoff (2026: Oct 1–2 also count if logged by the end of Oct 3 Pacific, launch day). Grace only extends the normal deadline, never shortens it. Applies to both the streak board and the streak achievement.
- List row markup is shared via `js/components/walktober-lists.js`.
- Crew distance line: `crewTotal()` adds one Halloween comparison under the crew total (sidebar + leaderboard). The crew total picks the band and the count is live, rounded down. Bands, lengths, and copy live in `js/constants/walktober-distances.js`; re-space the `from` thresholds each year to fit that crew's pace. The first band starts at 1 step, so the line shows as soon as anyone logs. On the results page (hero wrap-up only) the line rotates every `DISTANCE_ROTATE_MS` (8s; letters settle by 25%, hold still until 85%, then float off) through every band with at least 1 of the thing (`distanceLines()`), starting at the current band, with a per-letter "haunted text" animation in Special Elite (self-hosted `fonts/special-elite.woff2`, preloaded only in results mode) (`wt-haunt`, transforms only; knobs `--wt-haunt-*`, keep `--wt-haunt-duration` just under the interval). All lines share one grid cell so the box never changes height.
- Achievements are per-year keys: `walktober_<year>_gold|silver|bronze` (dense rank by total steps, ties share), `walktober_<year>_goal_average` (total ≥ goal × days), and `walktober_<year>_big_day_{1,2,3}` (Biggest Day, 3/2/1 pts, off profile: each walker's single best day, dense-ranked, ties share, so one walker wins at most one place; `sql/2026_10_31_walktober_big_day.sql`). Awarded only by the admin "Close Walktober" action (`POST /api/walktober/:year/close`), which is idempotent, refuses to run if any of these rows are missing, and sends `walktober_award` notifications.
- Results mode: once `closed_at` is set, `buildSeasonPayload` adds `results` (crew wrap-up, podium, Biggest Day, longest streak, most days on top, goal-average and full-month walkers, final steps board, award art by key suffix from the `achievements` rows, and the viewer's best day). `/walktober` then shows a "Congratulations, walkers!" hero with a "That's a wrap" intro and the crew wrap-up stats, then `#walktoberResults` in order: Your Walktober (total, finish place, best day, goal bar), podium, Hall of Fame, final boards (Most steps + "Goal Completed": a checkmark list of walkers who earned goal-average, no percentages), with the viewer's Walktober achievements in the sidebar crew box under Final standings (above the ads), and a "Final standings" sidebar without Latest Big Stepper. Admins can preview it before closing with `/walktober?preview=results` (the API takes the same param; non-admins never get `results` early). `/walktober/leaderboard` stays as-is.
- The 2026 Most Steps achievement artwork uses `/images/1st-walktober-2026.avif`, `/images/2nd-walktober-2026.avif`, and `/images/3rd-walktober-2026.avif`, set via `sql/2026_10_28_walktober_2026_award_art.sql`. Keep artwork in catalog `image_url` so Account Center, Walktober, and profile badges stay aligned; generic leaderboard medal icons are unchanged.
- The 2026 Goal Met achievement (`walktober_2026_goal_average`) uses `/images/frankenstein-finish.gif`, set via the same file. This is the season goal award, not the Ghoul Getter daily-goal ladder or Count von Count full-month logging award.
- The 2026 medal names are "1st place", "2nd place", and "3rd place" (same file); descriptions retain the Most Steps criteria, and achievement keys/points remain unchanged.
- Exception: entry achievements (`sql/2026_10_05_walktober_ladders.sql`) are checked on every step save by `awardEntryAchievements`:
  - Streak ladder `walktober_<year>_streak_{5,10,15,20,25,31}`: longest run of on-time days (`created_at` < `step_date` 00:00 UTC + `ON_TIME_WINDOW_HOURS` (60h = end of the next day in UTC-12), plus `LAUNCH_GRACE`). 1 pt each, `show_on_profile = false`. The page's current streak stays alive while yesterday is unlogged but still inside that window, and the streak chip nudges "Log yesterday's steps to keep it going."
  - Goal ladder `walktober_<year>_goal_days_{5,...,31}`: total days at or above goal, any order. 1 pt each, `show_on_profile = false`.
  - Count von Count `walktober_<year>_full_month`: every season day has an entry (backfills OK). 3 pts, on profile.
  - Tiers live in `LADDER_TIERS` in `routes/api-walktober.js`. The PUT response returns `achievements: []` (new ones only); the page emits `achievement:awarded` per item. One `walktober_award` inbox notification per save (no push). Close also re-runs this check for every walker (with push) so late rule changes or missed tiers still land. Earned achievements are never revoked.
- Walktober page headline: Your Goal, Daily Average, Pace (total − goal × days so far; today counts once logged), progress bar captioned in steps, a streak chip (current on-time streak + a `?` help tip explaining the streak deadline vs. no-deadline goal badges; `.wt-help` shows on hover/focus), then the "Your Walktober achievements" strip (only once one is earned; ladder badges get the tier number overlaid via `--wt-award-*` knobs). Entries in the payload carry `on_time`; `me.achievements` lists the year's earned Walktober achievements.
- New year = new SQL file inserting a season row + the medal/goal-average/big-day rows + the ladder/full-month rows. Add a `LAUNCH_GRACE` entry only if the season launches late.
- Halloween gifs live in `images/walktober/`.
- `isAdminUser(userId)` lives in `js/utils/server-utils.js` for server-side admin checks.
- Initial data ships with the HTML: `renderWalktober` (server.js) calls `buildSeasonPayload` / `buildLeaderboardPayload` (exported from `routes/api-walktober.js`) and embeds the result as `<script type="application/json" id="walktoberData">` via `jsonForScript()`. Pages read it in the constructor and the template calls `page.render()` before `await page.init()`, so nothing waits on Firebase/auth. The GET APIs return the same shapes and are used only to refresh after edits.
- Both Walktober pages use `onStaleReturn()` (`js/components/walktober-lists.js`) to refetch and re-render when a hidden or bfcache-restored tab comes back on a new local day or after `STALE_AFTER_MS`, so "today" on the calendar never goes stale.
- Optional exact entry cutoff: `ENTRIES_CLOSE_AT[year]` (ISO UTC) in `routes/api-walktober.js` (2026: Mon Nov 2, 12:00 PM PST). It ends `is_editable` early (server-enforced, 409 after) and ships as `season.entries_close_at`. While set and the season isn't closed, `/walktober` shows a "Last call for steps!" banner above the layout with a live countdown (`deadlineLabel()` / `countdownText()` in `walktober-lists.js`, mirrored in the template's server render). At zero it flips to "Step entries are closed" and the page refetches once so the calendar locks. Hidden in results mode.
- Season boundaries (`has_ended`, `is_editable`) use the UTC-12 date (`earliestPossibleToday()`), so Oct 31 and `edit_until` last a full day everywhere.
- After a successful write, a failed refresh only warns ("Saved, but…"); achievement events fire before the refresh.
- The server decides which sections are visible from the payload (no `hidden` flip on load). JS-filled slots start with `partials/walktober-loading.ejs`; `walktober.css` holds their space with `--wt-*-reserve` knobs (applied via `:has(> .wt-loading)`), and the calendar reserve follows `data-weeks`.
- Walktober templates don't include the Firebase `<script>` tags; they `preload` them and `firebaseAuth.init()` loads the SDK on demand. `firebaseAuth.init()` only runs once per page (cached promise).
- Hidden "David S Pumpkins" egg (`js/components/david-pumpkins.js`, achievement `david_pumpkins`, `sql/2026_10_04_add_david_pumpkins_achievement.sql`): any `[data-pumpkin-gif]` on `/walktober` plays a dance track on click (zombie = hero right gif, frank = calendar's first blank Tuesday, skull = crew box, werewolf = Your numbers). Signed-in progress lives in localStorage per user; once all four are found and a track ends, David rises (stays until clicked), his clip plays, and the achievement is awarded. Plays once per user. Placement/size knobs are `--wt-*` vars in `walktober.css`.

### Yeti, Set, Go: Advent calendar (2026)

December fitness advent calendar at `/advent` (SkiFree-style pixel ski run, `theme-advent` body class). Keeps the site navigation (`navigation-visitor.ejs`) and wallet portal; everything else is its own skin, nothing shared with Walktober's look.

- Skin: `css/components/advent.css`. Type: Bodoni Moda 900 italic (big logo word, blue, scanline fill + hard extrude), Satisfy (handwritten "Set, Go", yellow-green), IBM Plex Sans (copy), Roboto Mono (stats, dates, labels). Fonts are self-hosted OFL files in `fonts/advent/`. Pixel accents (notched buttons, box-shadow frames, CSS sprites) mix with a calmer day page. Logo lockup: `templates/partials/advent-logo.ejs` (splits `EVENT_NAME` at the first comma). The BriSpace "Vote for Me!" site award is off on these pages (`super({ siteAward: false })`).
- Sprites: SkiFree sheets in `images/advent/*.png` are sliced by `npm run sprites:advent` (`scripts/slice-advent-sprites.js`, dev-only `pngjs`) into transparent per-sprite PNGs in `images/advent/sprites/` (review at `/images/advent/sprites/contact.html`; names in the script's `NAMES`). Sprites render as `<img class="advent-px">` at native size, scaled by `--advent-sprite-scale` (1, 2 at ≥600px); native sizes ship in the scene payload (`layout.sprites`, read from PNG headers). Gifts and gates stay CSS (no CSS cabins/lodge; rest days are normal gates with a "Rest" tag). Credit line on the slope page.
- Slope extras: background critters (`CRITTERS` in `js/constants/advent.js`; frame strips like `dog-walk.png` come from the slicer's `STRIPS`) walk across with CSS `steps()`; chairlifts (`LIFTS`: one entry per lone chair with `chair` kind, `x`, `cycle` seconds, `delay` seconds; negative = mid-ride on load) ride up the slope edges at arbitrary times: each rides during the first 40% of its own cycle, then hides, so loops drift apart and chairs appear unpredictably with long gaps. Just a taste, not a real lift: no cable lines, outside the gates at x 18–84. Reduced motion hides them. Chairs center on their lane and may stick a few px past the slope; they are never clipped (the page margins absorb it, no sideways scroll). Chairs: `obj-07` (empty) and `ski-chair-filled` (riders); optional `crop: [x, width]` windows a sprite via `--cx`/`--cw`. Chair size knob: `--advent-lift-scale` (multiplies the sprite scale). Reduced motion parks them spaced out; the skier sprite always shows (latest opened gate, or the start) and skis to a tapped gate while the day page loads (`skiToGate()` in `js/pages/advent.js` starts the navigation at the tap so server time hides behind the ski; if the load outlasts the ski, the gate's gift shakes via `.is-loading` until the page swaps; skipped for reduced motion and modifier clicks). Copy: there are no gifts or doors anywhere. Each day is a gate the player clears; the group goal is staying ahead of / escaping the Yeti.
- Palette: one green family (`--advent-green`, `-light`, `-dark`, `-ink` for text/button fills), between the SkiFree logo lime and Christmas green, used by the logo script, stats title, cards and actions. Don't add other greens. The slope keeps the logo blue; the sign-up and day pages lean Christmas (green actions/links, red numbers and picks via `--advent-red*`). Cards and panels borrow the logo's look: ink border plus a scanlined hard extrude (`--advent-card-extrude`, `--advent-card-frame*`), green by default, red when picked/done. Sign-up example exercises per category are `CATEGORIES[*].samples` in `js/constants/advent.js`.
- Sign-up (`/advent/join`) is a two-step flow on one page: 1 workouts (category), 2 level + optional 9am reminder + submit. Step numbers use the logo type. `advent-join.js` sets `data-flow` on the form, opens one step at a time, and collapses step 1 to a "Reindeer · Cardio · Change" summary; without JS both steps stay open.
- Crew stats live in `#adventSidebar`: a sticky sidebar at ≥900px, and below that a native `popover` drawer from the left edge (tab `.advent-drawer-tab`; the wallet owns bottom-right), sized `100dvh` so it still fills the screen when the browser toolbar collapses. Stat numbers reuse the logo type treatment. Gate flags alternate pure red / pure blue (`--advent-flag-red`/`--advent-flag-blue`); locked gates never fade the flags.

- Pages: `/advent` (scene), `/advent/join` (onboarding), `/advent/day/:n` (single-day page). Each is server-rendered with its payload embedded as `#adventData` via `jsonForScript()`; `GET /api/advent/:year[...]` returns the same shapes for refreshes. Page classes extend `BrispacePage` and use `onStaleReturn()`.
- Admin gate preview: `/advent/day/:n?preview=1&track=<category>` (and the same params on `GET /api/advent/:year/day/:n`). `readPreview()` in `api-advent.js` honors it only for `isAdminUser()`; others get the normal page. Preview renders any day as open on the chosen track (joined or not, no join redirect), adds `payload.preview = { track }`, and the page shows `#adventPreviewBar`: a 1–24 day strip (rest days dotted), track links, and Wrapped / Open / Picked / Too early state buttons (Picked uses `sampleDone()` on the first option, frozen until another state is chosen). Check-in/undo are blocked client-side, and the write routes ignore preview (they still enforce dates). The content editor's "Preview gate" link opens it on the track being edited.
- Schema: `sql/2026_11_28_advent.sql` (seasons, exercises, days, schedule, participants, checkins, milestones, reminders_sent). Exercise library + generated schedule: `sql/2026_11_28_advent_seed.sql`, produced by `node scripts/generate-advent-schedule.js` (deterministic; re-run and re-apply to change). RLS on, no policies; all access via `routes/api-advent.js`.
- Kickoff offers the shared walk or a track-specific indoor activity (`sql/2026_11_30_advent_kickoff.sql` adds them to an existing 2026 season without resetting its schedule).
- **Content dashboard (`/advent/admin`, admins only via `isAdminUser`):** what players see is editable per day without a deploy. `advent_option_content` (`sql/2026_11_30_advent_content.sql`) holds one row per year/day/track/slot (`a` = `option_a`, `b` = `option_b`): name, short description, a freeform amount per level (`amounts[3]`), how-to, variations (easier/harder ways to do it; stored in the historical `low_impact` column, shown behind a "Variations" toggle on the card, line breaks kept, not recorded on check-in), tutorial links (`[{ label, url }]`, http(s) only) and equipment labels. Day pages merge it over the library via `toOption()` in `js/utils/advent-content.js`; a missing row falls back to the library exercise. `advent_days.title` / `subtitle` override the defaults in `DAY_COPY` (`js/constants/advent.js`; resolved server-side by `resolveDayCopy()`). Check-ins still store the schedule's exercise key, so copy edits never break them. Completion isn't verified; options are suggestions, so editing amounts mid-season is fine. The migration's backfill only inserts missing rows (never overwrites edits); re-run it after seeding a new year. Validation (`normalizeOptionContent()` / `normalizeDayCopy()`) and the shared card renderer (`js/components/advent-option-card.js`, used by the day page and the dashboard preview) are covered by `tests/advent-content.test.js`. API: `GET /api/advent/:year/admin`, `PUT …/admin/days/:day`, `PUT|DELETE …/admin/days/:day/:category/:slot` (DELETE = reset to library). To copy dashboard edits between databases (e.g. dev → prod), run `node scripts/export-advent-content.js` (reads the `.env` project; writes `sql/<date>_advent_content_edits.sql` with option rows saved after the backfill plus custom day headlines), then apply that file on the target after the two migrations. It overwrites those rows on the target. On dev, a Firebase session for another account in the browser can replace the `?devUserId=brianc` cookie on page load, so dashboard saves return 403 "Admins only"; revisit with `?devUserId=brianc` or sign out of Firebase.
- New year = `node scripts/generate-advent-schedule.js --year <year>`, apply its `sql/<year>_11_28_advent_seed.sql` (season row, door kinds, library, schedule; fresh schedule per year), then re-run `sql/2026_11_30_advent_content.sql` to copy the schedule into editable content. Pages always show the latest season. Library amounts only seed new content; once content rows exist, edit copy at `/advent/admin`. Year-specific achievements use `advent_<year>_*` keys. Sign-up awards `advent_<year>_signed_up` (2 pts, `signupAchievementKey()`, seeded by `sql/<year>_11_28_advent_signup_achievement.sql`; copy it for a new year) from `PUT /me`; the join page shows the toast before redirecting.
- Players see categories as "tracks" (Santa / Reindeer / Elf) and levels as "effort levels"; the DB column stays `category`.
- Names are not in the database: categories are `strength|cardio|general`, levels `1|2|3`. Display labels (including the event name `EVENT_NAME`), gate positions and run sections live in `js/constants/advent.js` (CommonJS, server-side; the client gets them through the page payload).
- Door rules: door N opens when Dec N ≤ the player's local date (server caps at UTC+14). Check-ins are allowed until the end of `ends_on` at UTC-12 or `closed_at`. One check-in per player per door (`advent_checkins.kind` = `open|rest`; `open` = opened the gift, `sql/2026_12_02_advent_checkin_open.sql`). That row clears the gate, counts toward the group goal and shows in presence. There's no Undo for opening a gate in the UI; the DELETE route still exists and cascades to its items. `is_backfill` = checked in after the door's local day.
- Check-off list (`sql/2026_12_04_advent_checkin_items.sql`): players mark every exercise they did on an opened gate, from any track, each at the level showing when marked, plus "Did something else today" (item key `own`). One `advent_checkin_items` row per mark (`item_key` = exercise key or `own`). It snapshots `category`, `amount_text` (what the card said), and `unit`/`amount`/`per_side` only when the text still matches the library numbers, so the end-of-season wrap-up can add them up per unit (never across units). Routes: `PUT|DELETE /api/advent/:year/checkins/:day/items/:item` (PUT body `{ level, localDate }`; it opens the gate first if needed, so it can light sections; re-marking updates the level/snapshot and keeps `done_at`). Keep these routes lean: the door guard loads season/day/participant in one parallel round, validation (`buildItem`: schedule rows offering the key + the day's edited copy + the library exercise) runs in parallel with the "already opened?" lookup, and opening is skipped when the row exists. Item keys must match `EXERCISE_KEY_REGEX` (it's interpolated into a PostgREST `or` filter). The day page marks optimistically (`markItem()` in `js/pages/advent-day.js`): the card flips and stamps on tap, saves run in the background with one queue per item key (different cards save in parallel; repeated taps on one card send only the latest state), the success response is merged without a re-render or page refetch, and a failure shows an error toast and refetches. `refresh()` re-applies still-pending taps so a refetch never undoes them. Check-offs don't use the page-wide `busy` lock. Unmarking never un-opens a gate. Rest days have nothing to check off. Marks are wrap-up data only: the group goal and presence count opened gates, never marks, and there are no per-person totals during the event. The old `advent_checkins.exercise_key/level/low_impact` columns are no longer written; old pages sending `kind: exercise|own` to the check-in PUT become marks.
- Gate open flow (day page): on an open, unopened gate the header gift (`#adventDayGift`, a button) grows and wiggles while wrapped (head gets `data-unwrap`); tapping it or "Open it" shakes, pops the lid, then the cards rise in (`data-reveal` on the body, one render only). Unwrapping is remembered in localStorage `advent-unwrapped:<year>:<userId>:<day>`; reduced motion opens instantly. **Opening the gift is the check-in** (like any advent calendar): `unwrap()` sends `PUT …/checkins/:day` with `kind: "open"` alongside the animation (rest days save as `rest`), which clears the gate, lights sections and shows in presence. `open`/`rest` never overwrite an existing check-in. Each card's "Did it" marks it (stamped "Done", `data-stamp-now` for one render); a marked card shows "Undo", plus "Save level" when the Level control differs from the marked level. "Did something else today" marks `own` and shows a stamped "Did my own thing" line with Undo. There's no send-off card: the stamps are the confirmation, followed by `.advent-day__next` (calendar button + ski line). A rest check-in stamps the fireplace panel ("Warmed by the fire"). Once the season closes only the marked cards show, each at its marked level, with no buttons. `me.done` = `{ kind, is_backfill, items }`. Card modes live in `optionCardHtml({ mode, readOnly })` (`todo|done|update`). Track browsing: the day payload carries `tracks` (every track's options for the day, loaded in parallel by `getTrackOptions()`; `options` stays the default track's list). The day page shows a Track stamp row (signed-up track noted "active", plus "N done" per track) above Level; switching is view-only (`this.track`, never saved to the participant). The view opens on the track holding the first marked exercise, else the preview/signed-up track; level and track are only synced from marks on first load, never on refresh. Motion knobs: `--advent-unwrap-gift-size`, `--advent-unwrap-gift-px`, `--advent-reveal-stagger`. Future gates still show on the slope but have no `href` (`aria-disabled`); the server also hides their workouts and rejects early check-ins.
- Slope → day "dive" transition: the slope's `pageswap` stores the tapped gift's viewport position in sessionStorage `advent-zoom-origin`; `js/advent-reveal.js` (classic, `blocking="render"` in the day template's head, since `pagereveal` fires before modules run) adds `html.advent-diving` + `--advent-zoom-origin`. CSS zooms the old slope toward that point, irises the day page open from it in pixel steps, and flies the gift in with an overshoot (`--advent-dive-duration`). The template sets `data-unwrap` server-side (`likelyWrapped`) so the gift lands at wrapped size; the page script corrects it. Reduced motion skips all view transitions.
- Dev-only date override: `ADVENT_DEV_TODAY=YYYY-MM-DD` in `.env` pins "today" on the server (`latestPossibleToday`/`earliestPossibleToday`/`pacificToday`) and, via `<meta name="advent-dev-today">` in `advent-head.ejs`, in the client's `localToday()` (`advent-shared.js`). Ignored when `NODE_ENV=production`. Restart the server after changing it.
- Before Dec 1 the scene shows a "Starts Dec 1" state; players can join early.
- Scene views (`data-advent-view` on body, `view` getter in `advent.js`): `intro` = signed out: description, login box, then the same START + ski-in as `waiting` (START links to the login box, no "Sign up" tag); no crew stats. `waiting` = signed in, not joined: only the top of the slope (`.advent-slope-window`, `--advent-waiting-*`), START with a "Sign up" tag links to `/advent/join` (gate 1's flags/number hidden), the skier skis in from the right and parks above START (`--advent-skier-in-*`, `--advent-skier-wait-lift`). `run` = joined (or season closed): full calendar. The Yeti peeks in from a random page edge in `intro` and `waiting` (`#adventYetiPeek`, `--advent-yeti-*`, timing in `PEEK_*`; jumps edges with `is-moving` so he never starts on screen). Clicking him while he peeks counts one catch for signed-in players (localStorage `advent-yeti-catches:<year>:<userId>`) and he ducks out; at `layout.yetiCatches` (24) the page reports the total once to `POST /api/advent/:year/yeti-catches` (flag `advent-yeti-award:<year>:<userId>`, set only on success) and Yeti Spotter is awarded. He peeks in every view, including after joining.
- Skier placement in `run`: beside the latest cleared gate (gate 1 if none). Red (odd) gates: right side, angled right; blue gates: left side, angled left (`placeAtGate()`, `--advent-skier-at-x/y`).
- EJS gotcha: keep `return` and its value on the same line in template helpers (formatters can split them and ASI returns `undefined`).
- Crew stats meter: a SkiFree "story" sprite rides a bar filled to gates cleared ÷ group target. Stages (`from` %, strip sprite, frames, caption) are `METER_STAGES` in `js/constants/advent.js`; strips are `meter-*` in the slicer's `STRIPS`. Knobs: `--advent-meter-scale`, `--advent-meter-height`, `--advent-meter-frame-ms`.
- Group goal: target = `ceil(target_pct × participants × 24)`. Section k lights at `ceil(k/4 × target)` and is recorded in `advent_milestones`; lights never go out. Lighting a section sends `advent_milestone` (inbox + push) to every participant. Sections are shown to players as checkpoints on the escape from the Yeti; the visual and how crew stats value it are still open.
- Presence is positive-only: who checked in on today's door, never who hasn't; no per-person totals anywhere. Crew stats ("Checked in today") and the day page ("Cleared this gate") show up to 3 random first names via `sampleNames()` in `js/components/advent-shared.js`, plus "and more" when there are others; the pick stays fixed until the data is refetched.
- Daily reminder: `scripts/advent-reminder.js` (push only, no inbox row, via `sendPushOnly()` in `notification-delivery.js`), run by `deploy/advent-reminder.{service,timer}` at 17:00 UTC (9am PST) Dec 1–24. Skips players who opened today's door; `advent_reminders_sent` makes re-runs safe.
- Rest-day meditations: `MEDITATIONS` (keyed by gate: title, blurb, `src` in `audio/advent/`, minutes) + shared `MEDITATION_STEPS` in `js/constants/advent.js`, shipped as `day.meditation`. Opening the gift still clears the gate; the meditation is optional. The day page shows only a card linking to `/advent/day/:n/meditate` (`templates/advent-meditate.ejs`, `js/pages/advent-meditate.js`, `css/components/advent-meditate.css`): a standalone page like the ski game (no nav, wallet or BasePage; just an Exit link back to the gate) with the steps written over a looping pixel snow scene (`js/components/advent-snow-scene.js`: low-res canvas scaled up with `image-rendering: pixelated`, periodic ridges so the drift loops, static frame for reduced motion; seeded by gate number). Begin starts the audio. Reaching `MEDITATION_FINISH_SHARE` (80%) of the recording (playing or seeking there) calls `PUT /api/advent/:year/checkins/:day/meditation`, which sets `advent_checkins.meditation_finished_at` once (`sql/2026_12_07_advent_meditation.sql`). That column is only read on meditation days.

#### Achievements, Close and the wrap-up (2026)

- Catalog: `ACHIEVEMENTS` in `js/constants/advent.js` (suffix, `when`, rule, name, points, `show_on_profile`, hint, art) is the single source for the rules, the SQL seed (`sql/2026_12_24_advent_achievements.sql`, keys `advent_<year>_<suffix>`, idempotent upsert) and the results page. Keep names/points in sync between the two. New year = copy the SQL with the new year.
  - `when: "signup"`: `signed_up` (2, `PUT /me`).
  - `when: "checkin"` (re-checked by `awardPlayerAchievements()` after every check-in write: open/rest, item mark, meditation finish): `gates_12` Halfway Down (2, off profile), `gates_24` Full Run (6), `on_time_12` Fresh Tracks (2, off profile; gates with `is_backfill = false`), `all_tracks` Santa, Reindeer & Elf (2, off profile; exercise items from all three `category` values), `meditated` Inner Yeti (2, off profile; `meditation_finished_at` on every `MEDITATIONS` day).
  - `when: "catch"`: `yeti_spotter` (3) via `POST /yeti-catches`.
  - `when: "close"`: `escaped` We Escaped the Yeti (3; crew total ≥ target → every participant with ≥ 1 check-in), `ski_gold|silver|bronze` (5/3/2; `advent_ski_bests.best_score`) and `gates_gold|silver|bronze` Most Gates (5/3/2; gates cleared per player, `sql/2026_12_25_advent_gate_medals.sql`). Podium ranking: ties share a place and the next place is skipped (`rankCounts()`); medalists who never joined still get theirs.
- Write responses carry `achievements: [...]` (new ones only, `{ key, suffix, name, points, image_url }`); pages call `emitAchievements()` (`advent-shared.js`) so BasePage toasts them. One `advent_award` inbox notification per save (`skipPush` mid-season; push at close). Account Center groups `advent_award` with `advent_milestone` under "Yeti, Set, Go". Never revoke (DELETE routes don't re-check).
- Art: pixel SVGs in `images/advent/awards/` with a Win95 bevel frame, drawn from character grids by `node scripts/draw-advent-awards.js` (review at `/images/advent/awards/contact.html`). Edit the grids there, not the SVGs. `signed_up` art moved from the sprite PNG to `signed-up.svg`.
- `season.has_ended` = Pacific date past `ends_on` (Brian's calendar, so Close is available Christmas morning; closing ends entries for later timezones a few hours early). Between then and Close the slope notice says results are coming soon and day pages link back to `/advent`.
- Close: `POST /api/advent/:year/close` (admin, 409 until `has_ended`, 500 if any catalog row is missing). Awards the close-time achievements, re-runs the check-in sweep for every participant (`closing: true` → push), then sets `advent_seasons.closed_at` / `closed_by` (column added by the achievements SQL). Idempotent. The button lives in the Season panel at the top of `/advent/admin` (`renderSeason()` / `closeSeason()` in `advent-admin.js`, red, disabled until ended), next to a "Preview results" link.
- Results: once `closed_at` is set (or an admin passes `?preview=results`, `readResultsPreview()`), `buildScenePayload` adds `results` from `buildResults()`: `crew` wrap-up (participants, active, gates cleared/target, exercises, meditations, on-time %, busiest day, top-3 exercises, favorite track), `escaped`, `hall` (`HALL_OF_FAME` suffixes → earner display names), `gates_board` (top `GATES_BOARD_SIZE` by gates cleared) and `exercise_board` (top `EXERCISE_BOARD_SIZE` by exercise check-offs), `ski_podium` (overall score top 3), `art` by suffix from the `achievements` rows, and `me` (gates + `gates_place`, on-time, exercises, own, extra-merry, meditations, favorite track, earned achievements, ski best + rank). The wrap-up is the one place per-person totals are shown (the mid-season presence rule still holds everywhere else). `renderResults()` in `advent.js` fills `#adventResults` (hero → Your run → Most gates cleared → Hall of fame → Ski podium → Most exercises (compact) → Crew favorites → "The whole run" heading above the slope); boards share `renderBoard()`; body gets `data-advent-results`. Styles are the `.advent-wrap*`, `.advent-award*`, `.advent-hall*`, `.advent-podium*`, `.advent-favorites*` block in `advent.css`. `refresh()` keeps `?preview=results`; the first-load scroll-to-today is skipped in results mode. The sidebar HUD becomes "Final stats" (no presence line).

### Yeti, Set, Ski: ski mini-game (2026)

Endless downhill ski game at `/advent/ski` (template `advent-ski.ejs`, page `js/pages/advent-ski.js`, CSS `css/components/advent-ski.css`). The route always works. It's linked from two quiet text links (`.advent-ski-link` / `.advent-ski-earned` in `advent.css`): "Need a break?" at the bottom of the crew stats sidebar in `advent.ejs` (outside `#adventHud`, so HUD re-renders don't remove it), and "Go for the high score in Yeti, Set, Ski" under a cleared gate (`renderDone()` in `js/pages/advent-day.js`; the game is never gated, so don't word it as a reward). Keep ski leaderboard data out of the advent crew stats.

- **Outside the site shell on purpose** (like the Competition Kit): no navigation partial, wallet, site award, BasePage or geocities.css. The header is an old-school window title bar: a gray system-menu box (Exit; Back to the calendar on the leaderboard page), the game name on advent blue, and a gray `?` box (Help; Play on the leaderboard page). The rest of `advent-ski.css` reuses the advent look with `--ski-*` copies of the advent tokens: notched buttons/tabs/pad with the inset pixel shadow, cards with the green scanlined extrude (red when `.is-best`), green actions/links, red picks and places. Signed-out visitors can play; only signed-in players save scores.
- **No saved state:** Exit mid-run opens a confirm dialog (Keep skiing / Leave without saving; there's no "end run and save", runs only end when the Yeti catches you) and `beforeunload` warns while a run is live. Help and Exit dialogs pause the run; closing them resumes it. Blur, tab switch and `pagehide` pause with a "tap to resume" overlay. Dialogs close on Escape explicitly (the browser's built-in Escape is unreliable while the game listens for keys).
- **Help stays minimal on purpose:** the `?` dialog only lists how to move (steer, straight down, stop, jump, pause). Don't document tricks, points or the Yeti there; players discover them.
- **Modules** (`js/advent-ski/`): `engine.js` (`SkiGame` + `RULES`: physics, jumps/tricks, collisions, Yeti, world generation; no DOM, no timers, `step(dt)` clamps to 0.05 s and the page drains `drainEvents()`), `renderer.js` (whole device pixels per game pixel, sprites at native size, sorted by ground y; big screens keep a 2×+ CSS zoom, narrow screens zoom out to show about `MIN_VIEW_W` (300) game px across), `input.js` (keyboard + Pointer Events → actions; touch steers by distance from the centered skier, bands `STRAIGHT_ZONE` / `DIAGONAL_ZONE`, exported so the page's touch guide `#skiZones` draws the same bands; the guide plays for each run start on `(hover: none) and (pointer: coarse)` screens and the start card swaps its key hint for a touch hint there), `sprites.js` (built-in pixel sprites drawn from character grids; `loadSprites()` swaps in PNGs listed in `sprite-files.js` and sizes/hitboxes come from the loaded art; a PNG for one turn side is mirrored for the other unless both have one). To replace art, add `"name": "/path.png"` (or `{ src, scale }`) to `SPRITE_FILES`; the file documents every name, built-in size and anchor (bottom-center). Don't put game state in the DOM or the page class.
- **Rules:** score = whole meters + style. One speed (no fast mode): top 37.5 m/s. Style only from ramps/moguls with a clean landing (facing downhill and upright). Ramps and moguls launch the skier straight downhill (heading 0, so they land straight ahead) and add `AIR_SPEED_BOOST`; a hop keeps its line. Ramp chains: a clean ramp landing keeps the extra speed for `CHAIN_WINDOW` s; another ramp inside it launches `CHAIN_LIFT` higher per link (up to `CHAIN_MAX`) and faster (capped at `AIR_SPEED_CAP` × top speed); crashes, wipeouts and a lapsed window end it. air height is drawn at `AIR_DRAW_SCALE` of the physical height (clearance uses physical). In ramp/mogul air moves are stepped by hand, one frame per press (`move()` / `applyMove()`): ←/→ = one quarter turn (`SPIN_FRAMES`, 4 = 360), ↑ (or a vertical swipe on touch, `flip()`) = one flip step forward and ↓ backward (`FLIP_FRAMES`, 3 = flip), Space/Jump held = `skier-hold` pose scoring `HOLD_POINTS` per second (`jump()` / `releaseJump()`; input always delivers `jump-release`, even mid-dialog or on blur). Each step waits `SPIN_STEP`/`FLIP_STEP`; faster presses queue (`QUEUE_MAX`). No flip mid-spin or spin mid-flip, no moves while holding, no hold mid-rotation; landing while holding is a wipeout. The nth full rotation of a kind in one jump scores n × `SPIN_POINTS`/`FLIP_POINTS` (720 = 300, double flip = 225; spins pay more because a 360 takes 4 presses to a flip's 3); 720s and double flips only fit in ramp air. In the air ←/→ never steer; a hop ignores moves. `skier-trick-spread` is currently unused. Jump on flat snow clears rocks/stumps only. A crash shows `skier-ouch` for `OUCH_TIME`, then holds `skier-crash` (after a hit or a bad landing) until the player steers or presses ↓ (`getUp()`). Hitboxes are 65% of sprite width with a shallow base footprint. Generation splits obstacles (density eases from `OBSTACLE_DENSITY_START` to `_MAX` over `OBSTACLE_RAMP_M`) from helpers (ramps/moguls, steady chances that thin by at most `HELPER_FADE`); helper cells have no obstacles, and neither do the cells straight below a helper (`LANDING_CLEAR`: 8 below a ramp, 3 below moguls, sized to where jumps land). The Yeti appears at `YETI_AT_M` (2,000 m) standing just below the bottom of the screen (`YETI_BELOW`), off to one side (`YETI_SIDE`), so he scrolls into view already waiting (never pops in); obstacles stay clear of his spot (`YETI_CLEAR`, also for cells generated after he appears). Skiing into him (`YETI_BUMP`) ends the run, and once the skier is past him he reacts (`YETI_REACT`) and chases at the skier's top speed on visit 1, then a flat +4% of it per visit (`YETI_SPEED` / `YETI_SPEED_STEP`). He gives up after `YETI_GIVE_UP` seconds and returns `YETI_AGAIN_M` later. Eating plays `monster-grab`, then `EAT_CHEW_FRAMES` once each, then `EAT_CLEAN_FRAMES` (teeth cleaning) back and forth until game over; `monster-cheer` is unused.
- **Scores:** `sql/2026_11_29_advent_ski.sql`: `advent_ski_runs` (run tokens on the server clock) + `advent_ski_scores` (best per player per season). RLS on, no policies; all access via `routes/api-advent.js`: `GET /api/advent/:year/ski`, `POST …/ski/runs` (start), `POST …/ski/runs/:runId/finish` (`{ distance, style }`). `advent_ski_finish_run()` computes the score, rejects implausible runs against server-measured time (≤ 45 m/s, style ≤ 150/s + 400, ≤ 60 min), finishes each run once, and only replaces a best with a higher score. If you raise top speeds or style values in `RULES`, raise the SQL limits too.
- **Three leaderboards** (Overall score, Distance, Style), each ranking a player's single best run for that number; the bests can come from different runs. They read the `advent_ski_bests` view (`sql/2026_11_29_advent_ski_boards.sql`, built from finished `advent_ski_runs`, server-only like the tables). `advent_ski_scores` is still written by the finish RPC but the boards don't read it. Ties share a place; order ties by who reached the number first.
- The page ships `buildSkiPayload()` (`{ year, signed_in, me: { best: { score, distance, style }, ranks: { score, distance, style }, runs }, boards: { score, distance, style } }`, rows `{ place, name, value, is_me }`) as `#adventData`; the finish response returns the same shape plus `result: { score, distance, style, new_bests: [...] }`, so the game-over tabs update without a reload and open on the first board you beat.
- Tabs live in `js/advent-ski/boards.js` (`mountBoards()`), shared by the game-over card and `/advent/ski/leaderboard` (`templates/advent-ski-leaderboard.ejs`, same slim header, public, outside the site shell). The game's title and game-over cards link to it.

### Chips Wallet (2026)

Play-money wallet shared with the future prediction market (different frontend, same Supabase project). Contract: `docs/WALLET.md`. SQL: `sql/2026_10_29_chips_wallet.sql` (+ dev-only `_down.sql`).

- **Units:** every amount is a bigint count of units, 1 chip = 100 units. Display `units / 100`. No floats.
- **All money logic is in Postgres.** Never write `wallets`/`wallet_ledger` from JS. Writes go through `wallet_apply()` (internal) via `earn_chips`, `admin_adjust`, `grant_starting_chips`; the market will add its own security-definer functions that call `wallet_apply`.
- Every ledger write needs a unique idempotency key; replay returns the original result. Key formats are in `docs/WALLET.md`.
- Ledger `kind` is a CHECK constraint; new kinds = new migration.
- Express (`routes/api-wallet.js`) uses the service-role `*_for(p_player)` RPCs with the signed `user_id` cookie. JWT clients use `get_wallet` / `get_ledger` / `earn_chips` with a token from `GET /auth/supabase-token` (`mintSupabaseJwt()` in `server-utils.js`, needs `SUPABASE_JWT_SECRET`, `sub = users.id`).
- SQL admin = `users.isadmin` (trigger blocks client changes); Express admin routes still use `isAdminUser()`.
- **Wallet portal:** `templates/partials/wallet-nav-button.ejs` is included in both `navigation.ejs` (both branches) and `navigation-visitor.ejs`, but renders a fixed bottom-right teal piggy-bank portal, not a nav button. The component moves it to body to avoid navigation clipping. Balance comes from `navData.chipBalance`; `null` hides it. A page can pass `compactWallet: true` to the `navigation-visitor` include: the portal renders already tucked (edge tab only, no flash), opens from the tab, tucks itself again on close, and never saves `bric-wallet-tucked` (so the rest of the site keeps the player's preference). All advent pages use it (calendar, join, day, admin; the ski pages have no nav). Tuck-away preference uses `bric-wallet-tucked` in localStorage; an edge tab restores it. Respect safe areas. Size the panel with `svh` (not `dvh`) so it doesn't resize when mobile browser toolbars show/hide; keep `dvh` only for the full-screen expanded scene. The organic shape is an intentional Bric exception. Panel: `js/components/wallet-panel.js` + `css/components/wallet.css`.
- **Actual wallet preview:** render one light Bric wallet surface inside the portal, not separate preview artwork and a legacy dialog. The collapsed circle is 112px and crops its lower-right pig decoration; controls are inert. Expand the same portal as a native modal; grow the circular teal/black opening from the resting circle's measured center, sized to cover the wallet's farthest corner without moving or resizing the white ruled box. Animate the rim, black interior and wallet clip together in both directions; keep clip transitions on the expanded base state and retain modal layout until shrinking finishes. The circle may extend offscreen; wallet controls must fit. The header says Wallet; balance summary shows the latest ledger delta and exact player-filtered transaction count (not the loaded page count). Recent activity reserves four single-line rows and scrolls, with pagination inside the scroll region. Coin-drop preview is localhost-only and opt-in via `?walletPreview=1`, not a regular wallet action. Close/Escape restores the crop and trigger focus; on open, keyboard users land on × (inset 2px ring), while tap/click opens focus the panel box itself with no ring (`lastInputWasPointer`) so phones don't show a focus box over the header; retain coin/sound, drag dismissal and reduced motion. Do not add markets or earning actions.
- Wallet sections (Balance, Recent Activity) use `.wallet-panel__section` with black double borders on white and a white-backed `.wallet-panel__section-title` notch. Check-in is a large centered black/white button, not a section; progress/completion/errors update its text, not a status paragraph. Confirmed credits retain coin/sound. Keep four activity rows; vary bottom coin positions and rotations explicitly, without randomizing on render.
- Resting portal alignment uses `--wallet-resting-circle-x/y` to translate only the collapsed teal/black circle and its wallet crop. Never translate `.wallet-portal__scene` or change the panel's anchoring variables for this adjustment; the scene positions the fixed wallet box when expanded.
- Tucked wallet tab: clicking slides the resting circle out, then opens the wallet. Dragging left at least 44px restores only the circle; short/cancelled drags stay tucked and must not become clicks. Reduced motion skips the slide. Restore animations are cancelled in component cleanup.
- Wallet site rewards (`sql/2026_11_05_wallet_site_rewards.sql`): check-in 20 brics/day, site votes 5 brics per award image type once/day up to 3 distinct types/day, other-person profile wall posts 25 brics once/day; global cap 60 brics in the configured timezone. No ad rewards. `earn_site_vote_for` validates image paths and derives type/day references; generic earn RPCs reject site votes. Keep its SQL allow-list aligned with BasePage's award catalog (covered by wallet API tests). Wall awards run in the insert transaction and validate the entry's author/target. Emit window `wallet:earned` only for confirmed credits so the shared wallet refreshes and animates. Do not re-run the original wallet migration after the wrapper migration.
- `grant_starting_chips` exists but is not run or scheduled: wallets start at 0 until the market launches.
- Vote totals: `record_site_vote_for` writes `site_votes` once per type/identity/configured day, including capped and signed-out votes. Call it from BasePage for all vote clicks; only confirmed signed-in credits emit `wallet:earned`. Account UUIDs and signed httpOnly `site_vote_visitor` cookies are separate identities (no login merge). Seed the cookie on page load, not on simultaneous vote requests. Keep vote identities/totals server-only; no public counts yet.
- Per-vote wallet copy lives in `site_vote_types.transaction_memo` (migration `2026_11_05_wallet_vote_copy.sql`, after site rewards). Apply it again after rerunning site rewards. Save the copy only on new credits in the same transaction, never on replays; catalog edits affect future ledger entries only. Render memo as text, not HTML.
- Wallet coin audio uses the three `audio/coin_drop_*.wav` clips through `audioManager`: preload on wallet initialization, choose randomly without consecutive repeats, and throttle sound requests to one per 500 ms while leaving reward visuals/state updates intact. Retain audio-manager mute, reduced-motion, silence trimming and late-play protection; never interrupt longer vote tracks.
- Achievement conversion activates only on explicit wallet open (`activate_wallet_for` / authenticated `activate_wallet`). Credit each earned catalog achievement with `is_visitor_eligible = true` and positive points once, at 5,000 units per point, using `grant` / `achievement` ledger entries outside earn caps. Activation and award inserts share a per-player advisory transaction lock; an AFTER INSERT trigger credits new awards only after activation. Never alter achievement points/rank or replay credits after award re-insertion.
- Contests only measure: gain = end net worth − start net worth computed from the ledger at `starts_at`/`ends_at` (no snapshots; no ledger rows at start = 0). `compute_positions_value()` is the market hook (returns 0 for now).
- Dev check: `npm run verify:wallet` (dev DB only).

### Competition Kit (2026)

Standalone, re-skinnable judging + recipe pages for food competitions at `/competitions/:slug/{judge,enter,results,rubric,recipes/:recipeSlug}`. On a Stick is the first skin. Data model is the 2026-10-01 platform (`competition_categories`, `competition_judgments`, `competition_registrations`) plus `sql/2026_10_10_competition_kit.sql`.

- **Outside the app shell** like the On a Stick landing and Walktober: no BasePage/appState/geocities.css/navigation partial. Pages are plain ES modules (`js/pages/comp-kit-*.js`) with a `cleanup()`; shared pieces live in `js/components/comp-kit/`.
- **Privacy:** pre-competition recipe details are only ever visible to their author. `revealState()` in `js/utils/competition-kit.js` is the single rule (`hidden` → before `voting_open`; `judging` → dish cards to active registrants only; `public` → `voting_closed_at` set or `event_date` passed at UTC-12). SQL `recipe_competition_is_public()` mirrors it for RLS. Filter on the server before data reaches the page; never ship hidden data and hide it client-side. AFewRecipes uses the same rule via `getSecretCompetitionIds()`.
- Public keys can't read entries/recipes of non-public competitions, `competition_registrations`, or the scoring views (`recipe_detail_view`, `competition_leaderboard_view`, `competition_category_averages_view`). All reads go through the server. Re-run the REVOKEs if a view is ever dropped and recreated.
- **Page data:** judge/enter pages embed `buildCompetitionPayload()` (from `routes/api-competitions.js`) as `#kitData` via `jsonForScript()`; `GET /api/competitions/:slug` returns the same shape for refreshes.
- **Theming:** body gets `kit theme-<theme>`. `css/competitions/base.css` builds everything from `--kit-*` tokens; a skin (`css/competitions/<theme>.css`) overrides tokens and adds flourishes. Optional partials in `templates/competitions/themes/<theme>/` (`header`, `footer`, `head-extra`) replace the defaults in `templates/competitions/partials/`. Theme partial paths are relative to the page templates, so include them only from page templates.
- **Mechanics are shared, presentation is per competition:** skins should carry the event's full look (not just colors). Banded cards (`.kit-card--banded` > `.kit-card__head` + `.kit-card__body`) rotate header colors via `--kit-band-{1,2,3}-bg/ink`; On a Stick uses yellow / red / blue to match its hand-built rubric.
- **Entries:** dish card = title, description, allergens (catalog in `competition-kit.js`; `none` is an explicit answer), ingredients. Missing pieces flag the card "Details missing" but it's still judgeable. Instructions/photo/extras are optional. Authors can edit any time, even after the event (`PATCH /api/competitions/:id/entries/:entryId`). `ingredient_groups` is the source of truth; `ingredients[]` is a flattened copy for older readers.
- **Allergen groups:** `contains` (major allergens; one of these or `none` answers the required question) and `diet` (Vegetarian / Vegan, "Suitable for"). Only `contains` is exclusive with `none`. The editor auto-ticks Vegetarian with Vegan and warns (doesn't clear) on diet/allergen clashes (`DIET_CONFLICTS` in `recipe-editor.js`).
- **Form controls:** typed inputs are flat with squarer corners (`--kit-input-radius`), toggles are raised pills that press in and get a rubber-stamp look when on (`--kit-stamp-*`), section status (`.kit-req`) is plain "Required"/"Optional" text, never a pill. Labels use the display font, inputs/chips/hints use `--kit-font-ui`. Description is capped at 300 client-side (server still allows 2000).
- **Score meter:** the judge scorer has a sticky bottom bar (`js/components/comp-kit/score-meter.js`) with the running total and a toothpick that holds up to 8 shapes (square, circle, triangle, diamond, like the On a Stick loader). One shape per 1/8 of the max score; they slide on left to right and off right to left as the total crosses each step. Colors cycle `--kit-band-{1,2,3}-bg`; motion knobs are `--kit-meter-*`. Save lives in the bar (`form=` attribute), and its status line shows saved/unsaved/errors. The entry nav (All entries + ‹ n of N ›) is sticky at the top. Unsaved scores are kept as drafts (memory + localStorage `kit-judge-drafts:<competitionId>`) across entries and reloads; a fully scored card autosaves ~1s after the last tap or right away when leaving the entry. The entry list sorts by the judge's own total (unscored next, own entry last). Its badge shows the judge's rank for scored entries (ties share), an empty alternating-color circle for unscored ones, and a star for the judge's own entry; the dish card title uses the same badge. The 1–5 buttons share the chips' raised + stamp styles.
- **Photos:** private `recipe-photos` bucket. Server issues signed upload URLs (`POST …/photo-upload`, one for the full photo and one for `{ts}-thumb.jpg`). The client shrinks to a 1600px JPEG plus a 240px thumbnail (3× the list thumb), PUTs both, then PATCHes `photoPath` (server derives `thumb_path`). `image_url` points at `GET /api/recipe-photos/:recipeId` (`?size=thumb` for the small copy), which serves the author any time and everyone else only once the competition is public, via a 5-minute signed URL. Photos are not part of judging: dish cards in the judge payload carry no photo URLs, and the editor keeps the photo as a small field under Extras. The file input omits `image/heic` so iOS converts to JPEG.
- **Scoring:** categories/weights/levels per competition in SQL. `favorite_bonus = 0` turns favorites off (no favorite button, no bonus in the rubric/results copy, API rejects favorites); On a Stick 2026 has them off (`sql/2026_10_12_on_a_stick_no_favorites.sql`). `competition_categories.levels` (optional) = `[{ score, label, description }]`; shown in the scorer and the rubric page (`/competitions/:slug/rubric`, generated from categories; the math box is computed). Theme prose goes in optional partials `templates/competitions/themes/<theme>/rubric/<categoryKey>.ejs` (below that category) and `rubric/footer.ejs` (after the math). The old hand-built `on-a-stick-rubric.html` is no longer linked.
- Sign-in on kit pages uses `mountPhoneSignIn()` (`js/components/comp-kit/phone-sign-in.js`), shared with `js/pages/on-a-stick-register.js`.
- **Nav + admin:** "Judge" shows only while judging (`state === 'judging'`), "Results" only once public; admins (`isAdminUser`) see every item plus an admin bar (`partials/admin-bar.ejs`, `js/components/comp-kit/admin-bar.js`) with Open / Pause / End (publishes results) / Reopen judging via `POST /api/competitions/:id/judging`. `findKitCompetition()` sets `res.locals.isKitAdmin`.
- **New competition:** SQL seed (competition row with slug/theme/favorite_bonus/event, categories with weights and optional levels, event row) + `css/competitions/<theme>.css` + optional theme partials / landing page.
- **Dev check:** `npm run verify:kit -- <slug>` (`tests/dev/verify-competition-kit.js`, set `KIT_BASE` if the server isn't on :8000) walks a competition through before/during/after judging and checks privacy, nav, scoring, photos, and the rubric. Dev database only; restores the judging state. Dev-only test scripts live in `tests/dev/`.

### Sound Effects Engine (2026)

- Short sound effects go through `audioManager` (`js/utils/audio.js`, Web Audio): decoded once, played from memory, leading silence skipped. Don't create `new Audio()` for UI sounds; use `audioManager.preload()` + `play()` (and `stop()` if needed).
- Global button sounds fire on `pointerdown`; keyboard/programmatic clicks (`detail === 0`) still play. One delegated `addClickSound()` call in BasePage.
- Long tracks (music player, secret tracks, easter-egg songs, rickroll) stay on `<audio>`/`new Audio()`.
- Classic scripts can't import modules: anything that needs `audioManager` (e.g. `gif-stepper.js`, `media-slot.ejs` inline script) loads as `type="module"`.

### Request Pipeline Performance (2026)

- `/css`, `/js`, `/images`, `/fonts`, `/audio`, `/songs` are served by `express.static` at the top of server.js, before dev auto-login and nav hydration. Images/fonts/audio/songs get `Cache-Control: max-age=1d` (`ASSET_CACHE_MAX_AGE`).
- Nav hydration (`res.locals.navData`) skips `/api`, `/auth`, `/notifications`, and any non-`.html` file path (`wantsNavData()`). Only page renders read `navData`.
- New asset folders must be added to the early static list, or every request for them pays the nav Supabase lookups.
- The project root is not served wholesale: only top-level `*.html` files plus `PUBLIC_ROOT_FILES` (`robots.txt`, `sw-notifications.js`) in server.js. New public root files must be added there or they 404.

### Production Domain (2026)

- Canonical prod host is `https://thebri.space`. `www.thebri.space` and the old `birthday.briancama.com` 301 to it forever (nginx, see `deploy/birthday-app.nginx.conf.example`); keep the old domain's cert renewing.
- Keep app links relative. Absolute URLs (only where required, e.g. `og:image` in `templates/partials/walktober-meta.ejs`) use `https://thebri.space`.
- Cookies, Firebase sessions, localStorage, and notification permission are per-origin, so the move signed everyone out and reset local-only progress. New hosts must be added to Firebase Authorized domains.
- `push_subscriptions.origin` stores the host a subscription was made on (`sql/2026_11_02_push_subscription_origin.sql`; NULL = pre-move). Old-domain service workers still get pushes, so `POST /notifications/subscribe` on any other host deletes that user's NULL/`birthday.briancama.com` rows from the same push service (`LEGACY_PUSH_HOST` in `routes/notifications.js`) to avoid double notifications.

---

### Rules for New Updates

- All new pages/components must follow the BasePage inheritance and event-driven pattern.
- Any new shared logic must be added to BasePage or a shared utility, not duplicated.
- All user/session/auth logic must go through appState.
- All error/success UI must use the centralized methods.
- All event listeners must be cleaned up in cleanup().
- Document any new shared patterns in copilot-instructions.md before implementation.

## Profile GIF Selection & Sidebar Stepper Reuse (2026)

- Profile pages support a curated user-selected GIF stored on `user_profile.profile_gif_key` and exposed via `user_profile_view`.
- Owners always see the profile GIF picker UI on their own profile, even when no GIF is selected.
- Non-owners see the selected profile GIF when one is set; if none is selected, no GIF block renders for non-owners.
- The clickable GIF stepper is no longer rendered on profile pages.
- GIF stepper markup is shared through a reusable sidebar partial and used as an optional component on homepage and friends sidebars.
- Keep GIF catalog keys stable across client/server/template usage to preserve saved user selections.

## Profile Background Picker (2026)

- User profile pages support owner-managed background selection using assets from `images/backgrounds`.
- The picker UI is owner-only and compact by default: a top-right `Pick Background` button opens a small floating panel.
- Background options are auto-discovered server-side from `images/backgrounds` and passed to `templates/user.ejs`; avoid hardcoding file lists in client JS.
- Saved values persist via `PATCH /api/users/:id/profile-fields` using `profile_bg_url` and `profile_bg_mode`.
- `profile_bg_url` must be an app-owned path under `/images/backgrounds/`; API allow-list validation enforces this.
- Profile background selections are tiled (`profile_bg_mode: 'tile'`) for this feature.

## Profile Theme Tokens From Backgrounds (2026)

- The selected `profile_bg_url` now drives a lightweight theme mode for profile pages (`body.has-profile-theme`) instead of only painting the page background.
- Theme visuals are tokenized with CSS custom properties: section background, section text, section border (2px), heading background/text, detail row background, and link colors.
- In themed mode, the white `myspace-layout` shell is removed so background personality remains visible on mobile and desktop.
- `myspace-section` surfaces receive `padding: 0.5rem` in themed mode to avoid edge-clipped content.
- Keep template and client token resolution logic aligned so persisted render and picker live preview match.
- Owner-only edit controls must be gated at template render time (not only CSS-hidden), and edit buttons should be in normal flow at section bottom-right rather than absolutely positioned.

## Headshot Upload & Event-Driven Avatar Updates (2026)

### Headshot Upload Pattern

- Headshot uploads are handled by HeadshotUpload (js/components/headshot-upload.js).
- On successful upload, a CustomEvent 'user:headshot-updated' is dispatched on window with `{ userId, headshotUrl }`.
- All avatar images use `data-headshot="user-{userId}"` for targeting.
- BasePage (js/pages/base-page.js) listens for 'user:headshot-updated' on window and updates all matching images.
- No child page/component should register its own headshot update listener; BasePage handles this globally.

### Comments Functionality (EventInfoPage)

- Comments are rendered in EventInfoPage (js/pages/event-info.js) using guestbook entries from Supabase.
- Each comment avatar uses `data-headshot="user-{userId}"` if user_id is present, or a fallback avatar otherwise.
- Avatar updates propagate automatically via the headshot event system.
- Comments are submitted via Guestbook component (js/components/guestbook.js), with error/success feedback using BasePage methods.
- Legacy comments (no user_id) use fallback avatars, newest user comments use headshot avatars.

### Migration Guidance

- When adding new avatar images, always use `data-headshot="user-{userId}"`.
- For new comment features, ensure avatars follow the same pattern for event-driven updates.
- Document any new event-driven avatar logic here before implementation.

# GitHub Copilot Instructions

## Project Overview

Birthday Challenge Zone - A retro GeoCities-style weekend event app with progressive challenge unlocking, Brian-mode competitions, and live scoreboards. Built with vanilla HTML/CSS/JS frontend and Supabase backend.

## Architecture Pattern

### Core Application State

- **Global State**: `js/app.js` exports singleton `appState` managing Supabase client, user auth, and state subscriptions
- **Page Classes**: Inherit from `BasePage` (`js/pages/base-page.js`) for consistent initialization and Supabase access
- **Components**: Functional classes like `ChallengeCard` and Web Components like `SiteNavigation`
- **Module System**: ES6 modules with absolute imports from workspace root

### Authentication Flow

Username-only auth (no passwords) stored in localStorage:

```javascript
// Check auth in any page
this.userId = appState.getUserId(); // from localStorage
this.currentUser = appState.getCurrentUser(); // loaded from Supabase
```

### Database Integration

- **Supabase Client**: Single instance via `appState.getSupabase()`
- **Environment Switching**: Automatic dev/prod config in `js/config.js` based on hostname
- **Key Tables**: users, challenges, assignments, competition_placements, cocktail_competitions, cocktail_entries, cocktail_votes
- **View**: scoreboard (aggregates points from assignments + competitions)
- **SQL Documentation Rule**: **CRITICAL** - All database schema changes, migrations, and RLS policies MUST be documented in `/sql/` folder before implementation. Every table creation, policy addition, or schema modification requires a corresponding SQL file for version control and environment replication.

## Development Conventions

### GeoCities Aesthetic Requirements

- **NO MODERN EMOJIS FOR DECORATION**: Emojis are acceptable in buttons/interactive elements for functional purposes, but avoid using them as decorative content elements. Prioritize retro gifs that can be found in our /images folder or use retro text emojis or ASCII art
- **CSS Variables**: All colors/spacing in `:root` of `css/geocities.css`
- **Retro Elements**: Marquees, flame dividers, rainbow text, construction gifs
- **File Structure**: `/css/`, `/js/`, `/images/` organization

### JavaScript Patterns

- **Component State**: Pass state objects to component methods, don't store in component instances
- **Event Handling**: Components use callback pattern - `setOnReveal()`, `setOnComplete()`
- **Loading States**: Use `setLoadingState(elementId, isLoading)` from BasePage
- **Error Handling**: Always include try/catch with user-friendly error display

### Challenge System Architecture

- **Progressive Unlock**: Users can only see/complete challenges in sequence
- **Brian Mode**: Special challenges tagged 'vs' or 'with' that auto-assign to 'brianc' user
- **Reveal Mechanic**: Titles show as "Challenge N" until clicked/completed
- **Competition vs Assigned**: Two different challenge types with different scoring

## Key Files & Their Roles

### Entry Points

- [`index.html`](index.html) - Login page with username-only auth
- [`dashboard.html`](dashboard.html) - Main user interface, loads `DashboardPage`
- [`leaderboard.html`](leaderboard.html) - Scoreboard display

### Core JavaScript

- [`js/app.js`](js/app.js) - Global state manager, Supabase client, user auth
- [`js/config.js`](js/config.js) - **GITIGNORED** Supabase credentials with env detection
- [`js/pages/base-page.js`](js/pages/base-page.js) - Base class for all pages with common utilities
- [`js/components/navigation.js`](js/components/navigation.js) - Web Component for site navigation

### Development Workflow

1. **Local Server**: Use Node.js Express server for reliability: `node server.js` (see docs/LOCAL_SERVER_SETUP.md).
2. **Config Setup**: Copy and modify `js/config.js` with your Supabase credentials
3. **Supabase Setup**: Run SQL from project docs to initialize database schema
4. **File Editing**: Use absolute paths from workspace root in all imports

## Brian Mode Challenge Pattern

When completing challenges marked with `brian_mode: 'vs'` or `brian_mode: 'with'`:

```javascript
// Auto-create assignment for brianc user with inverse outcome (vs) or same outcome (with)
const brianOutcome = brianMode === "vs" ? (outcome === "success" ? "failure" : "success") : outcome;
```

## Event System Architecture (Modern Implementation)

## Component Patterns & Lifecycle

### Two Component Architectures

1. **Functional Components**: (`ChallengeCard`) - EventTarget-based factories
   - Extend EventTarget for native event emission
   - Stateless - receive state objects via `create(state)` method
   - Event handling via `addEventListener('reveal', handler)`

2. **Web Components**: (`SiteNavigation`) - Custom elements extending HTMLElement
   - Use `connectedCallback()` for initialization
   - Subscribe to appState: `appState.on('user:loaded', handler)`
   - Clean up in `disconnectedCallback()` with stored cleanup functions

### Modern Component Lifecycle Pattern

```javascript
// Functional components (ChallengeCard) - EventTarget pattern
class ChallengeCard extends EventTarget {
  constructor() {
    super(); // EventTarget capabilities
    Object.assign(this, EventTarget.prototype);
    EventTarget.call(this);
  }
  addEventListeners(element, state) {
    element.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('reveal', { detail: { assignmentId } }));
    });
  }
}

// Web components (SiteNavigation) - Modern event subscription
connectedCallback() -> setupEventListeners() -> render() -> store cleanup functions
setupEventListeners() -> appState.on('user:loaded', handler) -> store cleanup
disconnectedCallback() -> this.eventCleanup.forEach(cleanup => cleanup())
```

### State Management Rules

- **No Internal State**: Components don't store state, always receive it as parameters
- **Event System**: Modern EventTarget-based communication via `EventBus.instance`
- **AppState Events**: `appState.on('user:loaded', handler)` for user lifecycle
- **Component Events**: Direct event listeners on component instances
- **Global Events**: `EventBus.EVENTS.CHALLENGE.COMPLETE` for cross-component coordination
- **Legacy Support**: Old `.subscribe()` pattern still works with deprecation warnings

### Event Debugging

- **Development Tools**: `debugEvents()` in console shows event history
- **Event Logging**: All events logged in development environment
- **Error Boundaries**: Components emit error events for centralized handling

### Event Handling Best Practices

- **Immediate UI Feedback**: Disable buttons before async operations
- **Error Recovery**: Reset UI state on errors, allow retry
- **Global + Local Events**: Use both component events and EventBus as needed
- **Immediate UI Feedback**: Disable buttons, show "Processing..." before async operations
- **Error Recovery**: Reset button state on failure, allow retry
- **Event Cleanup**: All components track and clean up event listeners on destroy
- **Rich Context**: Events include DOM elements, original data, and action context

### Migration Status

- **Backward Compatibility**: Legacy callbacks still work but show deprecation warnings
- **Event + Callback**: During transition, both patterns work simultaneously
- **Modern Preferred**: New code should use event listeners exclusively

### Two Component Architectures

1. **Functional Components**: (`ChallengeCard`) - Class-based factories that create DOM elements
   - No inheritance from HTMLElement
   - Stateless - receive state objects via `create(state)` method
   - Event handling via callback pattern: `setOnReveal()`, `setOnComplete()`

2. **Web Components**: (`SiteNavigation`) - Custom elements extending HTMLElement
   - Use `connectedCallback()` for initialization
   - Subscribe to global state: `appState.subscribe()`
   - Clean up in `disconnectedCallback()`

### Component Lifecycle Pattern

```javascript
// Functional components (ChallengeCard)
const card = new ChallengeCard(assignment, index, options)
  .setOnReveal(callback)
  .setOnComplete(callback);
const element = card.create(state); // Pure function, no side effects

// Web components (SiteNavigation)
connectedCallback() -> render() -> addEventListeners() -> subscribe to appState
```

### State Management Rules

- **No Internal State**: Components don't store state, always receive it as parameters
- **Complete Re-renders**: Components replace entire innerHTML then re-attach listeners
- **State Objects**: Pass complete state objects to avoid prop drilling:
  ```javascript
  const state = { isCompleted, outcome, brianMode, isRevealed, canReveal, isLocked };
  ```

### Event Handling Patterns

- **Callback Registration**: Components accept callbacks during setup
- **Event Delegation**: Use `addEventListener` after each render
- **Cleanup**: Always remove listeners in disconnectedCallback or cleanup methods

## Component Communication

- **Global State**: `appState.subscribe(callback)` for cross-component communication
- **Parent-Child**: Pass callbacks down, call them up (no direct child->parent refs)
- **Sibling Communication**: Through shared parent state updates
- **Page Lifecycle**: Pages manage component state and coordinate updates

## Server Process (operations summary)

- Runtime: Node.js + Express serves static pages and API routes (routes live under `/routes`). The server uses EJS views for some pages and serves the client JS from `/js`.
- Auth flow: clients use the Firebase client SDK (phone OTP) to obtain an ID token which they POST to `/auth/login`. The server verifies the token with `firebase-admin` (requires a service account/credentials) and then looks up or creates a Supabase `users` row. On success the server sets a signed, `httpOnly` cookie `user_id` used for server-side gating of edit routes.
- Database: the server uses a Supabase client created with `SUPABASE_SERVICE_ROLE` (keep secret) to query tables and views (notably `user_profile_view` used by profile routes). All DB schema changes and view definitions must be stored in `/sql` and applied to the Supabase project.
- Deployment: the Node app is run via `systemd` (service unit) behind nginx (TLS via Certbot). Environment variables are loaded from an EnvironmentFile referenced by the systemd unit; values must be plain `KEY=VALUE` lines (no surrounding quotes). After changing env or unit files run `sudo systemctl daemon-reload && sudo systemctl restart birthday-app` and tail logs with `sudo journalctl -u birthday-app -f`.

Short checklist for operators

- Ensure the Droplet has the Firebase service account available to the service process (set `FIREBASE_SERVICE_ACCOUNT` with JSON or set `GOOGLE_APPLICATION_CREDENTIALS` to a secured path).
- Ensure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE` are present in the EnvironmentFile used by systemd.
- Run `npm ci --omit=dev` as the service user (not root) before starting the service to install production deps.
- If `/auth/me` or profile routes return errors, inspect `journalctl -u birthday-app` for Supabase errors (missing views/tables) or Firebase token verification errors.

Operational to-dos (quick reference)

- Restart Node service after deploy: `sudo systemctl daemon-reload && sudo systemctl restart birthday-app`
- Add Firebase service account / env vars to the Droplet's EnvironmentFile
- Run `npm ci` as the `birthday` service user if adding packages

Add any additional deployment notes here so future contributors can resume operations quickly.

## Suggested Improvements

### 1. Event System Enhancement

Replace callback pattern with custom events for better decoupling and debugging.

**Current Callback Pattern Issues:**

```javascript
// Current: Tight coupling, hard to debug, single listener
const card = new ChallengeCard(assignment, index, options)
  .setOnReveal(callback)
  .setOnComplete(callback);
```

**Proposed Custom Event System:**

```javascript
// Enhanced: Decoupled, multiple listeners, better debugging
class ChallengeCard extends EventTarget {
  create(state) {
    const element = document.createElement("div");
    // ... render logic
    this.addEventListeners(element, state);
    return element;
  }

  addEventListeners(element, state) {
    if (canReveal) {
      element.addEventListener("click", () => {
        this.dispatchEvent(
          new CustomEvent("reveal", {
            detail: {
              assignmentId: this.assignment.id,
              challengeId: this.assignment.challenges.id,
              element: element,
            },
          })
        );
      });
    }

    element.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        this.dispatchEvent(
          new CustomEvent("complete", {
            detail: {
              assignmentId: this.assignment.id,
              challengeId: this.assignment.challenges.id,
              outcome: btn.dataset.outcome,
              brianMode: this.assignment.challenges.brian_mode,
              element: element,
              button: btn,
            },
          })
        );
      });
    });
  }
}

// Usage in dashboard:
const card = new ChallengeCard(assignment, index, options);
card.addEventListener("reveal", (e) => {
  const { assignmentId, element } = e.detail;
  this.revealedChallengeId = assignmentId;
  this.loadChallenges();
});

card.addEventListener("complete", async (e) => {
  const { assignmentId, challengeId, outcome, brianMode, button } = e.detail;
  button.disabled = true; // Immediate UI feedback
  try {
    await this.markChallengeComplete(assignmentId, challengeId, outcome, brianMode);
    this.revealedChallengeId = null;
    await Promise.all([this.loadChallenges(), this.loadPersonalStats()]);
  } catch (err) {
    button.disabled = false;
    this.showError("Failed to mark complete: " + err.message);
  }
});
```

**Event Error Handling & Debugging:**

```javascript
// Enhanced error handling with events
class DashboardPage extends BasePage {
  async onReady() {
    // Set up error boundaries for events
    this.addEventListener("error", this.handleComponentError.bind(this));

    // Challenge event listeners with error handling
    document.addEventListener("challenge:complete", async (e) => {
      const { assignmentId, challengeId, outcome, brianMode, button } = e.detail;

      try {
        button.disabled = true;
        button.textContent = "Processing...";

        await this.markChallengeComplete(assignmentId, challengeId, outcome, brianMode);

        // Success feedback
        this.dispatchEvent(
          new CustomEvent("challenge:completed-success", {
            detail: { assignmentId, outcome },
          })
        );
      } catch (error) {
        // Error feedback with recovery
        button.disabled = false;
        button.textContent = button.dataset.originalText || "RETRY";

        this.dispatchEvent(
          new CustomEvent("challenge:completed-error", {
            detail: { assignmentId, error: error.message },
          })
        );
      }
    });
  }

  handleComponentError(e) {
    console.error("Component Error:", e.detail);
    this.showError(`Something went wrong: ${e.detail.message}`);

    // Optional: Send to analytics/logging service
    // Analytics.track('component-error', e.detail);
  }
}

// Development event debugging
if (process.env.NODE_ENV === "development") {
  // Log all events for debugging
  document.addEventListener("*", (e) => {
    if (e.type.includes(":")) {
      console.log(`🎯 Event: ${e.type}`, e.detail);
    }
  });

  // Event listener audit
  window.debugEvents = () => {
    console.table(getEventListeners(document));
  };
}
```

**Migration Strategy from Callbacks:**

```javascript
// 1. Add EventTarget mixin to existing components
class ChallengeCard {
  constructor(assignment, index, options = {}) {
    // Add event capabilities
    Object.assign(this, EventTarget.prototype);
    EventTarget.call(this);

    // Keep existing callback properties for backward compatibility
    this.onReveal = null;
    this.onComplete = null;
  }

  // 2. Emit events AND call callbacks during transition
  addEventListeners(card, state) {
    if (!isCompleted && canReveal && !isRevealed) {
      card.addEventListener("click", () => {
        // New: Emit event
        this.dispatchEvent(
          new CustomEvent("reveal", {
            detail: { assignmentId: this.assignment.id },
          })
        );

        // Legacy: Still call callback for compatibility
        this.onReveal?.(this.assignment.id);
      });
    }
  }

  // 3. Gradually migrate pages to use events
  // Keep setOnReveal for backward compatibility but mark deprecated
  setOnReveal(callback) {
    console.warn('setOnReveal is deprecated, use addEventListener("reveal", handler)');
    this.onReveal = callback;
    return this;
  }
}
```

```javascript
// js/events/event-bus.js - Global event coordinator
class EventBus extends EventTarget {
  static instance = new EventBus();

  // Typed event dispatching with validation
  emit(eventType, detail) {
    console.log(`🎯 Event: ${eventType}`, detail);
    this.dispatchEvent(new CustomEvent(eventType, { detail }));
  }

  // Namespaced event types for organization
  static EVENTS = {
    CHALLENGE: {
      REVEAL: "challenge:reveal",
      COMPLETE: "challenge:complete",
      UPDATED: "challenge:updated",
    },
    USER: {
      LOADED: "user:loaded",
      STATS_UPDATED: "user:stats-updated",
    },
    NAVIGATION: {
      PAGE_CHANGE: "nav:page-change",
    },
  };
}

// Usage in components:
import { EventBus } from "../events/event-bus.js";

// In ChallengeCard:
this.dispatchEvent(new CustomEvent("complete", { detail, bubbles: true }));
// Or global: EventBus.instance.emit(EventBus.EVENTS.CHALLENGE.COMPLETE, detail);

// In DashboardPage:
EventBus.instance.addEventListener(EventBus.EVENTS.CHALLENGE.COMPLETE, (e) => {
  this.handleChallengeComplete(e.detail);
});
```

**Event-Driven State Updates:**

```javascript
// AppState becomes event-driven
class AppState extends EventTarget {
  async loadUserProfile() {
    try {
      const userData = await this.supabase.from('users')...;
      this.currentUser = userData;

      // Emit instead of direct subscriber calls
      this.dispatchEvent(new CustomEvent('user:loaded', {
        detail: this.currentUser
      }));
    } catch (error) {
      this.dispatchEvent(new CustomEvent('user:error', {
        detail: { error, action: 'loadProfile' }
      }));
    }
  }
}

// Components listen directly to AppState
// js/components/navigation.js
connectedCallback() {
  appState.addEventListener('user:loaded', (e) => {
    this.setCurrentUser(e.detail);
  });

  appState.addEventListener('user:error', (e) => {
    console.error('User error:', e.detail.error);
    if (e.detail.action === 'loadProfile') {
      this.showAuthError();
    }
  });
}
```

### 2. State Normalization

Introduce state shape validation and normalization:

```javascript
// Add to BasePage or utility
validateComponentState(state, requiredKeys) {
  return requiredKeys.every(key => state.hasOwnProperty(key));
}
```

### 3. Component Registry

Create component factory for consistent initialization:

```javascript
// js/components/registry.js
export const createComponent = (type, props, options) => {
  const constructors = { ChallengeCard, SiteNavigation };
  return new constructors[type](props, options);
};
```

### 4. Lifecycle Management

Add proper cleanup tracking in BasePage:

```javascript
addComponent(component) {
  this.components = this.components || [];
  this.components.push(component);
}
cleanup() {
  this.components?.forEach(c => c.cleanup?.());
}
```

## CSS Architecture

- **Layer System**: `@layer reset, base, containers, components, utilities`
- **Utility Classes**: `.rainbow-text`, `.construction-gif`, `.flame-divider`
- **Component CSS**: Separate files in `css/components/` for reusable components
- **Responsive**: Mobile-first with hamburger navigation

## Common Gotchas

- Always use absolute file paths in tools - workspace is `/Users/brian.cama/Projects/birthday-app/`
- `js/config.js` is gitignored - create from examples in README
- Components re-render completely - re-attach event listeners after innerHTML changes
- Brian mode logic: 'vs' = inverse outcome, 'with' = same outcome for brianc user
- Progressive challenge reveal: only current incomplete challenge can be revealed
