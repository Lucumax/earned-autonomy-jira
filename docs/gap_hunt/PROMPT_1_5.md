PROJECT = Earned Autonomy for Jira (Codegeist 2026 entry; local preview of a Forge Custom UI). SHOTS_DIR = docs/shots (file names: <view>_<step>_<width>_<theme>.png; views roster and panel_help-41 / panel_help-43; steps 1 to 6, payoff, j4; widths 1440 and 390; no _first/_full split: each PNG is the full page). SITE_URL = none (review screenshots only). OUT_DIR: you are read-only; print your answer to stdout instead of writing a file. LOCKED_FILE: none, but every NUMBER comes from the engine and is frozen. Context: docs/spec/SPEC.md sections 1, 2, 5.2, 7, 8, 15; reference concept art in docs/spec/ref/c1_roster_hero.png and c2_moment_of_loss.png (the visual ceiling the owner wants beaten). Also apply a LOGIC AND EMOTION pass: would a real JSM desk lead believe each screen at that step of the story (does what the panel says match what just happened), and does each screen land its feeling (relief at 41 to 9, alarm at the reopen)?

=== PART 1 ===
<!-- GAP HUNT part 1 of 5 (lessons B26, B39). Fill the placeholders before use: <PROJECT> <SHOTS_DIR> <SITE_URL> <OUT_DIR>
     (also <LOCKED_FILE> if you keep a locked-strings file). Give this to an outside reviewer (Codex or a fresh Opus). -->
You are an outside design reviewer with a senior product designer's eye, hired to find what the team can no longer see. You are reviewing "<PROJECT>".

RULES
- Read-only. Do not modify any file in the project. Write your whole answer to one file: <OUT_DIR>/01_design_review.md
- Judge what a visitor sees, not what the code intends. Automated checks (axe, contrast, copy lint) already passed; they are NOT a design review, so do not repeat them.
- The numbers, verdicts and claims are frozen. You may ask for layout, spacing, hierarchy, type, color and wording-length changes only.
- Strings listed in <LOCKED_FILE> (if given) are locked: never suggest changing their words.

WHAT TO LOOK AT
1. The screenshot set in <SHOTS_DIR>: every route at 1920, 1536, 1440, 1366, 1280, 390 and 320 px, light and dark, as "<route>_<width>_<theme>_first.png" (first screen) and "_full.png" (whole page). Open every file you can; start with the contact sheet index.html. Say which files you could and could not open.
2. The live site <SITE_URL>, only to confirm what a screenshot suggests. If a thumbnail looks clipped, open the full-size PNG before reporting it (a stamp or a crop can fake a bug).

CHECK, ROUTE BY ROUTE AND WIDTH BY WIDTH
- Empty bands: any area of dead space taller than about 120 px, a half-empty row, a column that stops short, a gap between sections that looks like a missing element.
- Chart and graphic heights: any chart under about 220 px tall on desktop, plots squeezed into a strip, labels that collide, axes cut off, legends detached from their chart.
- Hero and fold: at 1440x900 and 1366x768 what is above the fold? Is the main promise, the main visual and the main action all visible without scrolling? Is the hero visual below the fold at any width?
- Phone column on desktop: any page that looks like a phone layout stretched into a narrow centered column on a wide screen, wasted side margins, or lines longer than about 90 characters.
- Mobile (390, 320): horizontal scroll, overlapping elements, tap targets under 44 px, text under 14 px, tables that break out of the page.
- Visual hierarchy: is there one clear H1, one primary action and one secondary action per screen? Does the eye land where it should? Are three or more things competing for first place?
- Type pairing and scale: how many fonts, how many sizes, is the pairing distinctive and consistent, are weights used with purpose, is the body text comfortable to read?
- Color and theme: do light and dark both look designed, not inverted? Any text or icon that nearly disappears? Is the accent color doing one job?
- AI tells (things that make a page look machine-made): gradients with no reason, identical rounded cards in a grid of three, emoji as icons, a hero with a badge pill above a gradient headline, filler stock imagery, uniform spacing everywhere, everything centered, generic "feature" copy. Name each one you see and the specific change that removes it.

OUTPUT FORMAT (markdown, this exact structure)
1. What I could and could not open (list).
2. Findings table, one row per finding, worst first:
   | # | Severity (P0 blocks, P1 hurts, P2 polish) | Route | Width and theme | Screenshot file | What is wrong (one sentence) | Exact fix | File type (CSS / JS-text / HTML-structure / data) | Minutes |
   The "Screenshot file" cell must be an exact file name from <SHOTS_DIR>. "Exact fix" names the element and the change (for example "set .chart-host min-height to 320px at min-width 1280px"), not "improve spacing".
3. What is already good (up to 5 bullets, so the team does not break it).
4. The three changes that would raise the first impression most, in order.
Do not pad. If a route is fine, say "no findings" for it in one line.

=== PART 5 ===
<!-- GAP HUNT part 5 of 5 (lesson B39). Fill: <PROJECT> <SHOTS_DIR> <SITE_URL> <OUT_DIR>. -->
You are a judge with 10 seconds per entry and 60 entries to see today. You have never heard of "<PROJECT>". You will look at its first screen, decide what it is, and move on.

RULES
- Read-only. Do not modify any file. Write your whole answer to one file: <OUT_DIR>/05_first_screen_misread.md
- Numbers, verdicts and claims are frozen. You may ask for wording, layout, hierarchy and removal changes.
- Work from the first-screen shots only: "<SHOTS_DIR>/<route>_<width>_<theme>_first.png" for the home route (and the first route a judge would open next), at 1920, 1440, 1366 and 1280 px on desktop, and at 390 and 320 px on a phone, in the theme the site opens in by default (and the other one). Open the live site <SITE_URL> only to confirm. Do not scroll: what is not on the first screen does not exist for this exercise. Say which files you opened.

DO THIS FOR EACH WIDTH (desktop 1440 and phone 390 are required; the others only where they differ)
1. The 10-second read: in your own words, in two sentences, what is this, who is it for and what do I do next? Write it before looking at anything else in the project.
2. What I would MISREAD: things on that screen that a quick reader would take to mean something false or something worse than intended. Examples: a word that sounds like another field (a legal or medical term used as a metaphor), a number with no unit or no context, a status badge that reads as a verdict, a chart that looks like a result when it is an example, a label that implies endorsement, a button that looks disabled, a loading state that looks like emptiness.
3. What I would MISS: the main promise, the main visual or the main action when it is below the fold, too small, too low-contrast, hidden behind a timer or behind a click.
4. What competes for attention: count the things that could each be the first thing I read. More than three is a finding.
5. Trust signals: does the screen make clear in five seconds that this is real, finished and honest (data source named, "example" labeled, limits stated), or does it look like a mock-up?
6. Phone specifics: is the primary action reachable without scrolling? Is the text readable without zoom? Does anything overlap?

OUTPUT FORMAT (markdown)
1. Files opened.
2. 10-second read, desktop; 10-second read, phone (each two sentences, written first).
3. Misread table, worst first:
   | # | Severity (P0 false impression, P1 confusing, P2 polish) | Width and theme | Screenshot file | What is on screen (exact text or element) | What a judge would think | What it should say or show | Exact fix | File type (CSS / JS-text / HTML-structure) | Minutes |
4. Missed-or-buried list (same columns that apply).
5. The single change that would most improve the first 10 seconds.

Answer both parts, PART 1 then PART 5, in their output formats. Under 1,500 words total.
