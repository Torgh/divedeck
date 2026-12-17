<img src="public/icon.svg" alt="" width="72" height="72">

# DiveDeck

**Your AI dive companion.** Import the logs from your dive computer and get a data-driven debrief
of every dive: what went well, what to watch, and how you are progressing over time. Plan a trip in
[TripDeck](https://github.com/Torgh/tripdeck) and your companion prepares you for each of its dives
from your own log. It runs on the Claude or ChatGPT subscription you already have, **no API key
needed**, or with an API key. Your dives stay yours: on this PC, in OneDrive or on Google Drive.

![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-Next.js%20%2B%20Bun-blue)

DiveDeck works like its sister app TripDeck: your companion in Claude Code or Codex works on the log
directly through an MCP server, and the web app shows every change as it happens (within a few
seconds on Google Drive).

## What you get

**Your dive log**

- **UDDF import** from Subsurface, Shearwater Cloud, Garmin Dive, Suunto DM5, MacDive, DiveMate and
  other tools. Several dives per file, duplicates skipped, exporter quirks handled (Shearwater's CNS
  in whole percent and unused tank slots, any declared encoding).
- **Your dives as files.** One `*.dive.json` per dive next to the original UDDF file, on this PC, in
  OneDrive or on Google Drive. The originals are kept, so a newer parser reads your dives again and
  keeps what you filled in.
- **What the computer doesn't record:** site, location, buddy, notes, tank size and gas, on the dive's
  page or by telling your companion. A tank size gives the dive its gas consumption; the gas gives
  ppO2, CNS and END. *To sort out* lists what is still missing, and the dashboard saves a tank size or
  a gas for every dive that misses it in one go.
- **Less to fill in after a dive.** Mark a gear set *Use for new dives* (Gear page): each new dive gets
  it, and its tank's volume when the dive computer doesn't record one, so the gas consumption works
  straight away. A dive on a day a TripDeck trip card planned one site gets that site, the trip's
  place and the card's gas. The site field suggests the day's cards first, then your own sites.
- **On the trip,** from the dives actually logged (on the dashboard and on the phone, offline): when
  you may fly (DAN: 12 h after one no-stop dive, 18 h after several dives or days, 24 h after a deco
  dive), the days of diving in a row with a rest day suggested after four, and the dives of the last
  24 hours still missing the lead and how they felt.
- **Skill drills:** on a dive's *How it went*, tick the skills practised (SMB, hovering, mask clear,
  regulator recovery, air sharing, navigation, CESA). Once you tick drills, the dashboard's goals
  name the ones not practised for half a year, and so does the companion's `get_overview`.
- **Year in diving** (*More → Year*): dives and days, time under water, the deepest, longest and
  best dive, the sites and species with the new ones, dives by kind, and how gas use, lead and score
  changed from the year's first dives to its last. The companion's `get_year_summary` gives the same.
- **History from other apps:** besides UDDF, the import reads Subsurface's own logbook (.ssrf:
  profiles, cylinders, gas switches, and its sites' GPS positions, saved for the map) and a CSV
  table (a paper logbook typed in, or another app's dive list: date, max depth and time, plus site,
  tank, pressures, O2, buddy, notes; English or Polish headers). CSV rows are dives without a profile.
- **Dive times to check:** a dive in the future, before 2000 (a reset clock) or starting during
  another is listed on the dashboard and in `get_overview`. Move it by how far the computer's clock
  was off (`-1`, `-1:30`); the correction adds up, shows on the dive, and survives a re-import.
  The companion does the same with `fix_dive_clock`.
- **Memories:** on each dive, the marine life seen (species seen before, at that site first, are
  suggested with one tap) and links to its photos or videos (an album in
  Google Photos, a shared file: the files stay where they are). *More → Sites* puts the sites on an
  OpenStreetMap map, from positions the companion researched (`update_kit` `site_positions`) or a
  trip's site of the same name, and shows what was seen and the photos at each site.
- **Needs attention:** the dashboard opens with one line per thing to sort out, the most urgent
  first: a safety problem on one of your last 3 real dives (a nearly empty tank, a fast ascent, a
  missed stop), dive times that can't be right, gear service and documents (late, then soon), a
  refresher after a long break, dives missing details, skills not practised. Each line leads to where
  it is sorted out; the phone's home screen has the same strip for safety, gear, documents and the
  refresher.
- **Gear service:** each piece can have its last service and how often it needs one (regulators and
  BCDs usually yearly). The gear card shows when it is due, and *Ready to go* lists what is overdue
  or due before the trip ends. Gear marked as rented at the dive centre is left out of service and
  goes on the packing list as something to rent there. Service that is overdue or due within 30 days, and documents that
  have expired or run out within 30 days, are also shown on the dashboard, on the phone and in
  the companion's `get_overview`, not only before a trip.
- **Ready to go** (a trip's page): your documents (dive medical, insurance, nitrox card, saved with
  their expiry in the logbook) checked against the trip's last day, and what a dive trip usually
  needs that isn't saved. Each suit is checked against the water you type in, from how it felt on
  earlier dives at a known temperature (else its kind and thickness). A packing list comes from your
  set plus what the cards ask for (SMB, a torch for a night dive, the nitrox card). The emergency
  card (nearest chamber, DAN's line, local number) is researched by the companion with
  `save_trip_emergency`. The packing list's ticks are saved on the trip. On the phone, the trip shows
the documents (policy number and insurer's phone), the packing list and the emergency card offline;
packing ticked there goes to the PC with the other changes. The companion's `trip_readiness` gives the
  same.
- **Logbook** (*More → Logbook*): your name, the dives you made before DiveDeck, and your
  certification cards (level, agency, number, date, depth limit). It shows your experience (total
  dives, hours, deepest, last dive), the cards and every dive, numbered after the earlier ones. Print
  it, or save it as a PDF, for a dive centre. A dive deeper than your cards allow says so on its page,
  and the companion's `prepare_dive` checks a planned depth against them.
- **Your first dives:** until there are three dives for trends, the dashboard puts the latest dive's
  breathing, ascent rate and safety stop next to typical values, and gives one thing to do on the
  next dive.
- **Progress beyond the numbers:** the dashboard lists the habits recent debriefs asked for (slow
  ascents, the last 3 m, the safety stop, a steady depth) and the dives since that kept them; three in
  a row make it a habit. After six months without a dive it suggests a refresher. The logbook shows
  the next courses with what they need (the card before, dives, dives below 18 m). The companion
  sees the goals in `get_overview`, and `prepare_dive` flags a refresher.
- **How it went:** on a dive's page, a tap each: cold / fine / warm, the current, visibility, ear
  trouble, seasickness, the kind of dive (boat, shore, night, wreck, drift, reef, wall, cave, deep,
  training), the site's stars, the dive centre and whether you'd go back. The dive log filters by the
  kinds you use, the Sites page shows each site's stars, centres and "go back" count, and the
  companion sees it all in `list_dives` to spot patterns (ears on boat dives, cold in one suit).
  Below it, the *Lead* card: the set, the lead carried, how it felt and the water, what this dive
  says against the set's estimate, and whether it corrects the estimate. The tab shows a dot until
  the warmth, the lead and the feel are filled in.
- **Conditions:** *Get the weather for this dive* on a dive's page looks up the air, wind and gusts,
  cloud, rain, waves and water temperature at the dive's place and hour on Open-Meteo (free, no key),
  and saves them on the dive. The place is the trip card planned that day, a trip site, or the dive's
  location or site found on the map (the page says which). Only the place and the date are sent.
  Tides aren't included: there is no free source for them without a key. The companion has
  `get_dive_conditions`.
- **Dive sites** (*More → Sites*): one entry per site, built from the log. Spellings that differ only
  in case, accents or spaces are one site. Each entry has every dive at the site, the deepest, the last
  dive, its water and a map link. Rename a site, or merge two names of the same place, on every dive at
  once; each dive keeps its earlier version. The companion has `get_my_dive_sites` and
  `rename_dive_site`.
- **Scores that change say why.** A dive's score is worked out again on every read, so a new analysis
  rule changes old dives too. `lib/ruleChanges.ts` lists those rules: a dive imported before a rule
  that changed its findings says so on its page, and the dashboard says it once after an update, with
  the dives it changed. A new rule that changes scores gets an entry there.
- **Export the log** (*Settings → Export the log*): a CSV table for a spreadsheet (one row per dive,
  metric units, opens in Excel with Polish and Spanish letters), or one UDDF file with every dive and
  its profile, gases, tanks and sites for another dive log (Subsurface, MacDive…). DiveDeck reads its
  own UDDF back as the same dives.
- **A dive by hand,** without a dive computer's file (a rented computer, a flat battery, an old paper
  logbook): *Dive log → Add a dive by hand*, or tell your companion (`add_dive`). Date and time, max
  depth and time, and what you know of the average depth, the tank, the gas and the site. With no
  profile, the analysis checks only depth, time and gas.
- **Delete a dive** on its page: it goes to the bin at the bottom of the dive log, where it can be
  restored, with everything filled in, for 30 days (importing its file again also brings it back). The
  sample dives can be taken out on the Import page in one go. A dive that should stay in the log but
  not count (a course, a pool session, borrowed kit) can be **left out of the stats**: the trends and
  progress charts skip it.
- **Earlier versions:** each change to what was filled in on a dive, or to its debrief, keeps the
  version before it (the last 5). The dive page lists them with what is different now and brings one
  back; the version it replaces is kept too. Bin and versions stay where they are when the log moves
  to another place.
- **Export for phone.** *Settings → Export for phone* saves the whole log in one
  `DiveDeck <date>.divedeck.json` file: the dives with what you filled in and their debriefs, the trips
  with their preparation, your kit and the units you chose (not the original UDDF files). It is the
  file the [phone app](#divedeck-on-your-android-phone) imports.

**Your gear**

- **The kit:** you (body mass, height, body fat), your gear with what matters for buoyancy (suit type
  and neoprene thickness, torso and limbs apart for a 3/2 suit, tank material, volume, working pressure
  and empty buoyancy, backplate…) and its weight on land, sets of gear with the lead you usually carry,
  and the water (fresh, brackish, salt) at each dive site. Kept with the log, so every device and your
  companion see the same.
- **On each dive:** the set you dived with, the lead you carried, the water (from its site unless the
  dive says otherwise) and how the weighting felt: clearly or a bit too light, right, a bit or
  clearly too heavy (about 3 or 1.5 kg off, as the estimate counts it).
- **How much lead:** for each set in fresh, brackish and salt water, neutral at the safety stop with an
  empty BCD and 50 bar left. It adds up your own buoyancy (body mass, body fat, the air in your lungs),
  the neoprene squeezed at 5 m (thickness, area, age), the tank with the gas still in it, the plate and
  the rest, then corrects it by your dives with the set: the lead you carried and how it felt. The
  Gear page shows it per set as a balance (what floats, what sinks, which figures are typical or
  unknown, and your dives' correction, so the sum matches the lead), the lead with how sure it is,
  the lead in each water side by side next to your usual lead, and the few steps that would make it
  surer (a tank, a camera's buoyancy, dives with the lead logged). One click makes the estimate the
  set's usual lead. It lists the dives behind the
  correction, each with the lead it says you need; untick an odd one (borrowed kit, a floating
  camera) and it stops counting. For a trip where you rent the tank, switch to a
  rental aluminium 11 L (AL80) or steel 12 L: an aluminium tank floats when nearly empty, so it takes
  more lead. Your companion explains it and ends with a weight check in the water.

**Analysis** (rule-based, offline, no AI needed)

- gas consumption: surface RMV (L/min) and SAC (bar/min), the RMV at the bottom (deeper than 2/3
  of the max depth, from the tank pressure there), and the gas left
- ascent and descent rates, with fast ascents marked on the profile, and the last metres apart (3 m to
  the surface should take about a minute; a 30 s window would hide a dash there behind the safety stop)
- safety stop and decompression stops, including deco-ceiling violations
- oxygen exposure: ppO2 per gas (following gas switches), CNS % and OTU
- END for trimix, hypoxic mixes, sawtooth profiles, NDL margin (a note at 3–5 min, a warning under
  3) and computer alarms
- a 0–100 dive score, and trends across your dives (dives under 5 m, such as pool sessions, are left
  out of them)
- tidy imports: a computer's empty notes template is dropped, and a tank without a gas link gets the
  dive's gas

**Your companion**

- An agent that reads your dive, its profile and your whole history through tools, then writes a
  debrief: *dive summary → what went well → what to watch → compared with your history → focus for
  your next dive*. It quotes your numbers and never guesses a missing tank size or gas.
- It runs in Claude Code, Claude Desktop or Codex on your own subscription (through the MCP server),
  or in the app's chat with a Claude or ChatGPT API key.

**Trips**

- With TripDeck's MCP server connected to the same agent, your companion reads a trip's dive cards and
  prepares each one from your log: comparable dives (the same site first, then the closest depth),
  time since your last dive, gas consumption at the planned depth, ppO2, MOD and the richest nitrox,
  and the problems that keep coming back. It gives each card a verdict, *ready* or *check* with one
  line on what to sort out, shown here and on the TripDeck card, with a link back here.
- After the trip, link each logged dive to its card (or let your companion do it).
- **Dive sites, chosen by you:** your companion finds the dive shop the trip dives from, lists the
  sites around it (OpenStreetMap, plus what the shop's own website lists) and proposes the ones that
  suit your log, each with one line on why. You choose on the trip's page (or tell it); only then
  does it research the chosen sites: conditions for your dates, depths and how the dive goes, what it
  takes (certification, nitrox, SMB, suit), boat time, fees and closures, each fact with its source.
  Within 16 days of the dive it adds the sea's forecast (waves, water temperature, surface current
  from Open-Meteo). A chosen site keeps what was proposed, the dive cards about it show its depths,
  distance and why it suits you (pick the site on a card whose title doesn't name it), and the trip's
  tile lists the chosen sites.
- **To sort out:** your companion lists what is still open before the dives (questions for the dive
  centre, gear, a refresher), each with the card it is about. Tick them off on the trip's page or add
  your own; the cards show how many are open, and the next preparation sees what you did.

**The app**

- **Dashboard:** the coming trips with how far their preparation is, your totals, what is still to
  sort out, and progress charts (RMV, peak ascent rate, safety stop, score) with their direction,
  e.g. *worsening · 4.2 → 9.6 m/min*.
- **Dive log:** every dive with a thumbnail of its profile, its status, debrief and score; search by
  site, date, gas or number, and filters for the dives to watch, without a debrief or missing details.
- **A dive:** the score with the findings, three metric cards (profile beside your average, gas,
  safety), the debrief and the findings, and the profile: depth with the computer's deco stops, gas
  switches and fast ascents, then tank pressure, ppO2 and temperature on the same time axis. Every
  chart has a crosshair, works with the arrow keys and has a table view.
- **A trip:** a few checks before you go: the break before it (from your last logged dive, or the
  last dive of an earlier trip when that is later), what keeps coming back, your gas plan, the hours
  from the last dive to the flight against DAN's guidance (12 h after a single dive, 18 h after
  repetitive or multi-day diving), and the cards to check. Then the dive days by date with the days
  off between them; each card with its verdict, a one-line note and the full preparation.
- **Companion** chat (with an API key), **Import** with a summary of what came in, and **Settings**.
- **Get started** on the dashboard until the first steps are done: where the log lives, the first
  dives, and connecting your companion.
- **English, Polish or Spanish** (*Settings → Language*, on the phone under *Your file*), saved in
  the browser; until you pick one, the browser's or phone's language. Findings, progress notes, trip
  preparation and the lead estimate follow it, and so does a debrief asked for in the app; the MCP
  server keeps English (your companion answers in the language you write in).
- **Metric or imperial** (m, bar, °C, L or ft, psi, °F, cu ft) for everything the pages show; the
  log, the analysis and the texts stay metric, and ppO2 stays in bar.
- A long debrief folds into its sections; saving a tank size or gas for several dives can be undone.
- Updates live, light and dark mode; every command has a copy button.
- **On a phone:** a tab bar at the bottom (Dashboard, Dive log, Trips, Gear, More for the rest), the
  live status on top, and a dive's charts as tabs (depth, tank, ppO2, temperature), one at a time.
- **Offline:** the pages and dives you opened stay readable when your log can't be reached (DiveDeck
  isn't running, or no connection to Google Drive), with a note saying from when; it catches up by
  itself once the log is back.

## Quick start

Requirements: [Bun](https://bun.sh) (it runs the MCP server and the app; Node.js 20.9+ also runs the
web app).

```bash
git clone https://github.com/Torgh/divedeck.git
cd divedeck
bun install
bun run dev          # http://localhost:3001 (bound to 127.0.0.1)
```

On **Import**, drop your UDDF files. No dive computer at hand? **Load sample dives** gives you nine
fictional dives that show a diver's progression from spring to autumn, including a trimix deco dive.

To update later: `git pull` and `bun install`. Your dives are parsed again when the parser improves.

Coming from **AI Diving Monitor**, the earlier Python version (tag
[`v0.1-python`](https://github.com/Torgh/divedeck/tree/v0.1-python))? **Copy my old log** on the
Import page (or `bun run migrate`) copies every dive and saved review from its database, which is only
read.

## Your companion

### With your Claude or ChatGPT subscription (MCP, no API key)

DiveDeck ships an [MCP](https://modelcontextprotocol.io) server. Connect it to Claude Code, Claude
Desktop or Codex and the agent becomes your dive companion, on your own Claude Pro/Max or ChatGPT
Plus/Pro plan at no extra cost. The server only exposes your dive log and the analytics.

In **Settings**, pick **Claude Pro/Max plan (via Claude Code)** or **ChatGPT Plus/Pro plan (via
Codex)**. The page checks whether the server is connected and shows the exact command for your
computer, with the environment that points it at the same data folder. Typically:

```bash
# Claude Code (sign in with /login)
claude mcp add --scope user divedeck -- ~/.bun/bin/bun /path/to/divedeck/mcp/server.ts

# Codex CLI (codex login → Sign in with ChatGPT)
codex mcp add divedeck -- ~/.bun/bin/bun /path/to/divedeck/mcp/server.ts
```

For Claude Desktop, add the same command to `mcpServers` in its config. The app itself never signs in
to your subscription or calls the model in these modes (Anthropic does not allow third-party apps to
use claude.ai sign-in); the model runs in Claude Code or Codex.

Then ask in plain language, or use the prompts:

```
/mcp__divedeck__dive-review      # debrief of your latest dive, compared with your history
/mcp__divedeck__dive-review 7    # debrief of dive 7 (1 = your oldest dive)
/mcp__divedeck__sort-out         # go through what your log is still missing, one dive at a time
/mcp__divedeck__trip-prep Dahab  # get ready for the dives of a TripDeck trip
/mcp__divedeck__site-scout Koh Tao  # dive sites around the trip's dive shop: you choose, it researches
> Import my dives from D:\Shearwater\export.uddf
> Dive 2 was at Koparki with a 12 L tank of EAN32.
> Is my gas consumption improving? What should I practise before my next deco dive?
```

Settings can also install a shorter `/dive-review` command for all Claude Code sessions.

| MCP tool | What it does |
|---|---|
| `list_dives` | The log with headline metrics, each dive's number and id |
| `get_overview` | The log at a glance: dives, the latest one, trends, and what is still to sort out (tank size, gas, site, debrief) |
| `get_dive_analysis` | Full metrics and findings for one dive, with what the diver filled in |
| `get_dive_profile` | Downsampled depth, pressure and temperature profile |
| `get_progress_trend` | Early vs recent comparison for a metric |
| `import_uddf` | Import a `.uddf` file or a folder of them |
| `update_dive` | Fill in the site, location, buddy, notes, the main tank's size and gas (`air`, `EAN32`, `Tx 18/45`…), the gear set, the lead carried, the water and how the weighting felt, and whether the dive corrects the lead estimate |
| `get_kit` | You, your gear, your sets (with how many dives each was used on) and the water at your dive sites |
| `update_kit` | Add or change your body data, gear, sets and the water at dive sites; remove gear or sets |
| `estimate_weighting` | The lead for a set in a water (or at a site), part by part, corrected by your dives, with what is missing and how to check it |
| `save_dive_summary` | Store the debrief so the app shows it |
| `prepare_dive` | Get ready for a planned dive (site, depth, gas, date, tank) from the log: experience, gas plan (rock bottom and the turn by thirds, from the diver's RMV and their tank), ppO2/MOD, recurring problems |
| `save_trip_plan` | Store a TripDeck trip's dive cards with the preparation and verdict for each, the trip's flights, and the logged dives the cards turned into; answers each card's link for TripDeck |
| `get_trip_plans` | The saved trips; one trip's cards, verdicts and flights, with the dives logged on each card's day, its dive shop and the sites proposed |
| `find_dive_sites` | The dive sites OpenStreetMap knows around a place (the dive shop): distance, depths, type, entry, difficulty |
| `propose_dive_sites` | Store the sites proposed for a trip, each with why it suits you, for you to choose on the trip's page |
| `choose_dive_sites` | Mark sites chosen or dropped when you tell your companion |
| `save_site_profile` | Store the research of a chosen site, with its sources, so the trip's page shows it |
| `get_site_conditions` | The sea at a site from Open-Meteo's forecast, day by day (up to 16 days ahead) |
| `migrate_from_python` | Copy AI Diving Monitor's log, as `bun run migrate` does |

Dives are referred to by their number in the log (`1` = the oldest) or by their id.

**Trips.** Connect TripDeck's MCP server to the same Claude Code or Codex and run `trip-prep`. Your
companion reads the trip with TripDeck's `get_trip` and stores its dive cards with the preparation
here with its verdict for each card and the trip's flights, one `*.trip.json` per trip next to your
dives. Run it again after changing the trip in TripDeck: the cards and flights follow, and the
preparation and verdict of the cards that stayed are kept. It saves the same verdict on each TripDeck
card (TripDeck's `save_dive_prep`), so the board shows *Prepared* or *Check prep* with the one-line
summary and a link to the card here; a gas mix you told it goes on the card too. The no-fly time is
counted in local time from about the end of the last dive (90 minutes a dive from its start, 18:00
when the card has no time) to the departure; when a time is missing, it is counted cautiously. The app
never reads TripDeck's files, so it works wherever TripDeck keeps them. *Open in TripDeck* on a trip's
page goes to `http://localhost:3000` (see `NEXT_PUBLIC_TRIPDECK_URL`); *Forget here* removes the trip
from DiveDeck only.

### In the app, with an API key (optional)

In **Settings**, pick **Claude API key** or **ChatGPT API key**, paste the key (billed per use by the
provider) and choose the model, or *Load models from the API* to list the ones your key can use. The
**Companion** page then chats with you, and each dive's page can get a debrief, saved with the dive.

| Provider | API key | Example models |
|---|---|---|
| Claude (Anthropic) | [console.anthropic.com](https://console.anthropic.com/settings/keys) | `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5` |
| ChatGPT (OpenAI) | [platform.openai.com](https://platform.openai.com/api-keys) | `gpt-5`, `gpt-5-mini` |

The in-app companion uses the MCP server's read-only tools. On Claude it runs through the Anthropic
SDK's tool runner (`claude-opus-5-5` by default, effort `high`, with a server-side fallback when a
request is declined on the models that support it); on ChatGPT through OpenAI's Chat Completions. A
declined, cut-off or empty answer is shown, never saved as a debrief.

## Where your dives are stored

*Settings → Where your dives are stored* chooses **This PC**, **OneDrive** or **Google Drive**, and
the menu shows the current place. Switching copies your dives, trips and kit to the new place (the copy
with the newer changes wins); the old place keeps its copy. The MCP server follows the choice at once.

- **This PC:** `dives/`, `originals/`, `trips/` and `kit/` in the data folder (see `DIVEDECK_HOME` below).
- **OneDrive:** a *DiveDeck* folder in your OneDrive folder on this PC (on Windows `%OneDrive%`, on
  macOS under `~/Library/CloudStorage/OneDrive-…`), synced by the OneDrive app, no sign-in needed. If
  it isn't found, enter the folder in Settings or set `DIVEDECK_ONEDRIVE_FOLDER`. When two computers
  change the same dive offline, the newer one wins.
- **Google Drive:** *My Drive › DiveDeck* (an older *AiDive* folder is renamed). The app asks only
  for `drive.file`: the files it created, never your other files. It needs your own OAuth client,
  once; Settings walks you through it:
  1. In Google Cloud, enable the **Google Drive API**.
  2. Under *Google Auth Platform*, set the audience to *External* and **publish the app** (apps left
     in testing mode are logged out every 7 days).
  3. Create an OAuth client of type *Web application* with the redirect URI
     `http://localhost:3001/api/auth/google/callback`. Using TripDeck on Google Drive already? Add
     this redirect URI to TripDeck's client and use the same client ID and secret here.
  4. Paste the client ID and secret into Settings and click **Connect Google Drive**.

  When Google stops accepting the sign-in (it expired or was revoked), Settings says so and offers
  **Reconnect Google Drive**: you sign in again and the dives stay where they are.

Settings, API keys, the Google sign-in and the locks always stay in the data folder on this computer.
The phone export never includes them.

## DiveDeck on your Android phone

`mobile/` is a small Android app for the road: your log, debriefs and the trips' preparation, offline,
with nothing to host and no account. It runs the same `lib/` and the same components as the web app,
so a dive looks the same on both. It needs Android 8.0 or newer.

- **Getting your log onto the phone:** as TripDeck does with its trips, DiveDeck keeps one file for
  the phone up to date in its folder: `phone/DiveDeck.divedeck.json` (on Google Drive *My Drive ›
  DiveDeck › phone*, in OneDrive *DiveDeck › phone*), written a few seconds after every change to the
  dives, trips or kit, by the app or by your companion. On the phone, tap **Import your DiveDeck file**
  (later *Your file → Import a newer file*) and open it from the Drive or OneDrive app; it replaces
  the log on the phone, and *Your file* says when it was written. *Settings → On your phone* shows
  where the file is, writes it at once, or downloads a copy to send another way.
- **What it shows:** the dashboard with the next trip and your totals, the dive log with search and
  filters, each dive with its score, findings, profile charts, metrics, debrief and details, and each
  trip with what is left to sort out, the checks before you go (break, flying after diving, gas plan),
  the trip notes, the dive sites and every dive day's preparation, and your gear with the lead each set
  needs in fresh, brackish or salt water, with your own tank or a rental one, in the units you chose on
  the PC.
- **Keep the app and the file in step:** an export from a newer DiveDeck asks for the newer app. After
  updating DiveDeck, build and install the phone app again.

- **Dives on the road:** in *Your file*, import a `.uddf` file from your dive computer's app; its dives
  show in the log at once, with their score, findings and charts. **Send to PC** shares one
  `.divedeck.json` file (Google Drive, Gmail, Quick Share…) holding the original UDDF files: drop it on
  the PC's Import page and the dives are in your log, the same as if you had imported the UDDF there.
  The phone keeps them until an export from the PC holds them.
- **Without AI, on the phone:**
  - *Plan*: the gas for the next dive from your own RMV (or your RMV at the bottom), the median of
    your last 10 real dives (not pool or skills sessions under 5 m, nor dives left out of the stats):
    rock bottom (two divers sharing air from the deepest point, never under 50 bar), the turn
    pressure by the rule of thirds, how long the gas lasts at depth, ppO2, MOD and END, and what your
    log says about the dive (deeper than ever, a long break, narcosis on air, problems that keep
    coming back). With a trip coming, it starts from its next dive card (site, depth, gas) and offers
    the next few to pick from.
  - *Before the dive*: a checklist with the gear of the chosen set, the lead estimate in the site's
    water (said so when the water isn't known and salt water is taken), the gas, the
    agreed rock bottom and turn, the buddy check and the weight check. The ticks stay on the phone.
  - *A dive's details*: site, buddy, tank, gas, gear set, lead, water, how the weighting felt and notes,
    filled in straight after the dive.
  - *An automatic debrief* for a dive without your companion's one: what went well, what to work on,
    and one drill for the next dive, written from the numbers.
  - *Trip to-dos* ticked off.

  Details and ticks show at once and travel with **Send to PC** in the same file (version 2): the PC's
  Import page saves them and says what it couldn't (a dive or a to-do it doesn't have). The phone
  forgets each change once an export from the PC already holds it.

You still talk to your companion, choose dive sites, link logged dives to a trip and change your gear
on the PC.

To build it you need JDK 21 and Android Studio (SDK with Android 17, API 37, and an emulator). Start an emulator or connect a phone
with USB debugging, then:

```bash
bun run android    # build the web part, copy it into mobile/android, install and start a debug build
```

With several devices attached, `ANDROID_SERIAL` picks one (`adb devices` lists them).
`bun run dev:mobile` serves the same UI on http://localhost:5173 for quick work in a desktop browser
(device mode in DevTools).

**A release for your own phone.** Create the release key once, then build:

```bash
bun run android:keystore   # the key and its passwords, in ~/.android (never in the repository)
bun run android:release    # signed APK and App Bundle, with the key's SHA-1
```

The key lives in `~/.android/divedeck-release.jks`, its passwords in
`~/.android/divedeck-release.properties` (`DIVEDECK_SIGNING` points elsewhere). **Back both up**: a
phone only takes updates signed with the same key. Install
`mobile/android/app/build/outputs/apk/release/app-release.apk` on the phone (allow installing from
that source when Android asks); the `.aab` is for Google Play. A debug build and a release can't
replace each other on one phone: uninstall one (which removes its imported log) to install the other.
The app's version is DiveDeck's, from `package.json`.

**Your own build, with your Google Drive ("for me").** `bun run android:release` carries no key or
credential at all. `bun run android:me` builds the same signed release for your own phone with the
Google Drive sign-in of DiveDeck on this PC (its OAuth client and refresh token, `drive.file` scope:
only the files DiveDeck created). That phone then fetches `DiveDeck.divedeck.json` from Drive by
itself, on start and whenever it comes back to the front, and *Your file* has **Refresh from Google
Drive**. The APK is named `DiveDeck-<version>-dla-mnie.apk` (`-- --out <folder>` puts it there);
afterwards the build folders are rebuilt without the credentials. Never share that APK or build it
in CI; if a phone with it is lost, disconnect Google Drive in DiveDeck's Settings and connect it
again, which revokes the old token.

## Configuration

Everything is set in **Settings**; environment variables still work, and a saved setting wins.

| Variable | Default | Purpose |
|---|---|---|
| `DIVEDECK_HOME` | the folder of `DIVEDECK_DB` when that is set, else `~/.divedeck` | Data folder: settings, sign-in, locks, and the dives when they're stored on this PC |
| `DIVEDECK_SECRET_STORE` | the system's key store | `off` keeps the Google sign-in unsealed |
| `DIVEDECK_CONFIG` | `config.json` in the data folder | Settings file |
| `DIVEDECK_ONEDRIVE_FOLDER` | found automatically | Your OneDrive folder |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | – | API keys for the in-app companion |
| `DIVEDECK_PROVIDER`, `DIVEDECK_MODEL` | Claude, `claude-opus-5-5` | How the companion runs, when nothing is chosen in Settings |
| `DIVEDECK_EFFORT` | `high` | Claude's effort for the in-app companion (`low` … `max`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | – | The Google OAuth client |
| `NEXT_PUBLIC_TRIPDECK_URL` | `http://localhost:3000` | TripDeck's web app, for *Open in TripDeck* (read at build time) |
| `DIVEDECK_DB` | `~/.ai-diving-monitor/dives.db` | AI Diving Monitor's database, for copying the old log |

When you set any of the `DIVEDECK_*` folders, give the MCP server the same values
(`claude mcp add … -e NAME=value`); the command Settings shows includes them. The older names
(`AI_DIVING_MONITOR_*`, and the `~/.ai-diving-monitor` folder when only that exists) still work.

## Security model

DiveDeck is a **personal, local app**:

- The web app listens on `127.0.0.1` only, so other devices on your network can't open your log.
- Its API only answers requests addressed to `localhost` (which defeats DNS rebinding) and coming
  from its own pages; changes need a JSON body or, for uploads, a same-site Origin, which blocks
  cross-site form posts.
- The MCP server talks to the agent over stdio on your computer; it opens no network port.
- API keys and the Google OAuth client secret are stored in plain text in `config.json` in the data
  folder, outside the repository. The Google refresh token in `google-token.json` next to it is
  sealed (AES-256-GCM) with a key the system keeps for your account: DPAPI on Windows, the login
  Keychain on macOS, the Secret Service (`secret-tool`) on Linux; without one it stays plain. A
  sealed sign-in only opens on the computer and account that saved it: copied elsewhere, connect
  Google Drive there again.
  They are never synced to OneDrive or Google Drive, and Settings only shows a key's last four
  characters. With a subscription no key is stored at all.
- Google Drive access is limited to the files the app created (`drive.file`).

Do not expose the app to the internet as it is.

## How it works

Your companion never receives raw files. It calls tools that return the parsed numbers, so its advice
rests on your data. A dive file keeps what the dive computer recorded, parsed from the original UDDF
file, plus what you or your companion filled in and the debrief; the analysis is computed when the
dive is read. The browser polls a tag of the log every 3 seconds and reloads only when it changes, so
a debrief saved in Claude Code appears without a refresh.

```
lib/
  uddf.ts        UDDF parser (any declared encoding, UDDF 2.x dates, exporter quirks)
  xml.ts         a small element tree over fast-xml-parser
  dive.ts        dive, tank, sample and gas types; gas labels; the fingerprint that spots duplicates
  analysis.ts    metrics, findings, score, trends and progress insights
  record.ts      a stored dive: recorded, filled in, the debrief; "to sort out"
  prep.ts        getting ready for a planned dive: experience, gas plan, ppO2/MOD, recurring problems
  trip.ts        a TripDeck trip's dive cards with the preparation and the logged dives
  kit.ts, kitSchema.ts   you, your gear, sets and the water at dive sites; checking changes to them
  weighting.ts   the lead for a set in a water: every part's buoyancy, corrected by your dives
  coach.ts       the companion's instructions, prompts and tool answers
  coachTools.ts  the in-app companion's tools (the MCP server's read-only tools)
  views.ts       what the pages show: the log, totals, trends, to-do list, profile thumbnails; one dive
  tripViews.ts   the trips: which is next, and each dive card with its preparation and logged dives
  providers.ts   how the companion runs: Claude Code, Codex, or a Claude or ChatGPT API key
  format.ts, units.ts, py.ts, sha256.ts   formatting; SI units; Python-compatible rounding; SHA-256
  measure.ts     metric or imperial for what the pages show
  sections.ts    a long Markdown text split at its main headings, to fold
  i18n/          the app's texts in English (the reference), Polish and Spanish; useLang picks one
  exportFile.ts  the whole log in one .divedeck.json file for the phone app, and reading it back
  server/
    diveStore.ts, tripStore.ts   the dive and trip files on any backend; parsing again after parser upgrades
    kitStore.ts  kit.json, next to the log
    backends.ts  where the log lives: a folder (this PC, OneDrive) or Google Drive
    googleDrive.ts, cloudAuth.ts   Google Drive files, and the Google sign-in (OAuth with PKCE)
    storage.ts   switching the place, copying the dives and trips over
    files.ts     atomic writes, and a lock per dive shared by the MCP server and the web app (kept fresh
                 during a slow save, removed only by its holder)
    config.ts    settings and API keys
    coachAgent.ts  the in-app companion: Claude (tool runner) or ChatGPT (Chat Completions)
    agentApps.ts is the MCP server connected to Claude Code / Codex, and the commands to connect it
    migrate.ts   copying AI Diving Monitor's SQLite log
    http.ts, version.ts, paths.ts   API guards; the tag the browser polls; the data folder
mcp/server.ts    the MCP server (stdio, run by Bun)
  tools/         its tools by area: dives, kit, trips, sites, prompts (common.ts: what they share)
proxy.ts         the localhost and same-origin guard in front of the API
app/             the web app (Next.js): dashboard, dive log, a dive, trips, a trip, gear, import,
                 companion, settings; api/
mobile/
  src/           the Android app (Vite + React), reading an imported export file: App.tsx, screens/
                 one file per screen, shell.ts (boat mode, back button, pull to refresh), driveState.tsx
  android/       Capacitor's Android project (capacitor.config.ts at the repo root)
  scripts/icons.mjs   launcher icons and splash screens from the logo (public/icon.svg)
  scripts/android.mjs debug install, signed release and the release key, with the Gradle wrapper
components/      Nav, LineChart (SVG, shared crosshair, keyboard, table view), ProfileCharts,
                 Sparkline, TripCard, Findings, Icons, Command (copy button), DetailsForm, StorageSettings,
                 Units (the chosen units), FoldedMarkdown, GetStarted; DiveList, DiveSummary, SummaryTiles,
                 TripCard and NavIcons are shared with the phone app
scripts/         migrate-from-python.ts, export-golden.ts
```

Code names keep the word *coach* (`lib/coach.ts`, `/api/coach`); the app and the prompts say
*companion*.

## Development

```bash
bun install          # also points git at the hooks in .githooks/
bun run dev          # development server on http://localhost:3001
bun run typecheck    # TypeScript (tsc)
bun run lint         # ESLint, no warnings allowed
bun run test         # Vitest
bun run check        # everything CI runs: typecheck, lint, tests with coverage, both builds
bun run dev:mobile   # the phone app in a desktop browser on http://localhost:5173
bun run android      # build the phone app and run it on the emulator or a connected phone
bun run android:release   # signed release APK and App Bundle (bun run android:keystore once first)
bun run icons:mobile # Android icons and splash screens again, after changing public/icon.svg
bun run mcp          # the MCP server by hand (normally Claude Code or Codex starts it)
bun run migrate      # copy AI Diving Monitor's log into dive files (safe to run again)
bun run golden       # rewrite fixtures/golden/ (see below)
```

Tests never touch your real dives or home folder: each suite uses its own temporary data folder and
home, and Google Drive is replaced by an in-memory fake. Changing the parser? Bump `PARSER_VERSION` in
`lib/uddf.ts`, so stored dives are parsed again: reads see them parsed again at once, and the
upgraded files are saved afterwards in the background, one at a time.

### CI

On every pull request and every commit to `main`, CI runs `bun run check` on Linux and the tests on
Windows, and fails when coverage drops below the thresholds in `vitest.config.mts`. The jobs are
shared with TripDeck (`bun-app.yml` in [Torgh/tripdeck](https://github.com/Torgh/tripdeck), from its
`main`), so both apps are checked the same way. A dependency review fails a pull request that adds a
dependency with a known high or critical vulnerability. CodeQL scans the TypeScript and workflow code
on every pull request, on `main` and weekly. Dependabot opens grouped updates for Bun and GitHub
Actions every Monday, and security fixes as soon as they are out. Actions are pinned to a commit, and
`main` only takes pull requests whose checks pass.

The git hooks in `.githooks/` refuse a commit or push that contains a secret from `.env.local`, an API
key or the Google client secret saved in Settings, or the Google sign-in tokens.

### Golden fixtures

`fixtures/golden/` holds the expected result for every test file: the parsed dive, its metrics,
findings and score, and for the sample log the dive list, trends and progress insights. They were
first produced by the Python version, which this one was ported against. The inputs are
`examples/*.uddf` and `fixtures/uddf/*.uddf`:

- `shearwater-style.uddf`: a fictional dive shaped like a Shearwater export, with CNS in whole percent
  and unused tank slots
- `edge-cases.uddf`: fictional dives for the branches the sample log doesn't reach: deco with a
  violated ceiling and with stops kept, gas switches, trimix END, computer ppO2 and alarms, a rocket
  ascent after a sawtooth, a hypoxic gas, CNS as fractions, a dive without a date, a single sample,
  UDDF 2.x dates, time zones, mixed-content notes and ISO-8859-1

`lib/golden.test.ts` fails when the app parses or analyses any of these files differently. When a
change is meant to move the numbers (a fixed parser bug, a new metric), `bun run golden` rewrites the
files from the current code; check the diff, since from then on it is the reference.

## Disclaimer

DiveDeck is a training and logbook aid. It is **not** a decompression planner, and it does not
replace your training, your dive computer or medical advice. If you have any symptoms of
decompression sickness, contact DAN or the nearest hyperbaric facility immediately.

## License

[GNU AGPLv3](LICENSE) © 2026 Torgh

Dive sites: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available
under the Open Database License. Marine forecast: [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
