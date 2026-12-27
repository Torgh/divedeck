<img src="public/icon.svg" alt="" width="72" height="72">

# DiveDeck

**Your AI dive companion.** Import the logs from your dive computer and get a data-driven debrief
of every dive: what went well, what to watch, and how you are progressing over time. Plan a trip here
or in [TripDeck](https://github.com/Torgh/tripdeck), and your companion prepares you for each of its
dives from your own log. It runs on the Claude or ChatGPT subscription you already have, **no API key
needed**, or with an API key. Your dives stay yours: on this PC, in OneDrive or on Google Drive.

![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-Next.js%20%2B%20Bun-blue)

DiveDeck works like its sister app TripDeck: your companion in Claude Code or Codex works on the log
directly through an MCP server, and the web app shows every change as it happens (within a few
seconds on Google Drive). An Android app does the same on the road, offline: the log, trips, gear and
gas plan can all be read and changed there, and both sides are merged.

| Dashboard | A dive |
|---|---|
| ![The dashboard: what needs attention, the next trip, the latest dive, totals and progress charts](docs/screenshots/dashboard.png) | ![A dive: score, findings and the profile with depth, tank pressure, ppO2 and temperature](docs/screenshots/dive.png) |

*Screenshots show the fictional sample log (`bun run screenshots` takes them again).*

## Contents

- [What you get](#what-you-get): [your log](#your-dive-log) · [after a dive](#after-a-dive) ·
  [analysis](#analysis) · [progress](#progress) · [gear and lead](#gear-and-lead) ·
  [plan the next dive](#plan-the-next-dive) · [trips](#trips) · [the app](#the-app)
- [Quick start](#quick-start)
- [Your companion](#your-companion): [subscription (MCP)](#with-your-claude-or-chatgpt-subscription-mcp-no-api-key) ·
  [API key](#in-the-app-with-an-api-key-optional)
- [Where your dives are stored](#where-your-dives-are-stored)
- [DiveDeck on your Android phone](#divedeck-on-your-android-phone)
- [Configuration](#configuration) · [Security model](#security-model) · [How it works](#how-it-works) ·
  [Development](#development)

## What you get

### Your dive log

- **Import** UDDF from Subsurface, Shearwater Cloud, Garmin Dive, Suunto DM5, MacDive, DiveMate and
  other tools: several dives per file, duplicates skipped, exporter quirks handled (Shearwater's CNS
  in whole percent and unused tank slots, any declared encoding). Also Subsurface's own logbook
  (.ssrf: profiles, cylinders, gas switches and its sites' GPS positions) and a CSV table (a paper
  logbook typed in, or another app's dive list; English or Polish headers). A CSV table is shown first:
  its dives as they were read, and every row left out with the reason (no date, 31.02, no depth…).
- **Your dives as files:** one `*.dive.json` per dive next to the original file, on this PC, in
  OneDrive or on Google Drive. The originals are kept, so a newer parser reads your dives again and
  keeps what you filled in.
- **A dive by hand,** without a computer's file (a rented computer, a flat battery, an old paper
  logbook): *Dive log → Add a dive by hand*, or tell your companion. With no profile, the analysis
  checks depth, time and gas. What you type is kept on the device until you add the dive, also when the
  app is closed meanwhile.
- **Dive times to check:** a dive in the future, before 2000 (a reset clock) or starting during
  another is listed with one-click corrections (−1 h, +1 h…); the correction shows on the dive and
  survives a re-import.
- **Dive log page:** every dive with a thumbnail of its profile, its status, debrief and score;
  search by site, date, gas or number; filters for the dives to watch, without a debrief, missing
  details, or by the kinds of dive you use.
- **Dive sites** (*Sites*): one entry per site, built from the log (spellings that differ
  only in case, accents or spaces are one site), with every dive there, its water, stars, dive centres
  and what you saw, on an OpenStreetMap map that stays readable
  offline once seen. Rename a site, or merge two names, on every dive at once.
- **Cards & documents:** your name, the dives before DiveDeck, your certification cards and documents
  (dive medical, insurance, nitrox card with their expiry). Print it or save it as a PDF for a dive
  centre. A dive deeper than your cards allow says so.
- **Year in diving** (*Year*): dives and days, time under water, the deepest, longest and
  best dive, new sites and species, dives by kind, and how gas use, lead and score changed.
- **Safe to change:** a deleted dive waits 30 days in the bin; each change to what was filled in or
  to a debrief keeps the version before it (the last 5); a dive can stay in the log but be **left out
  of the stats** (a course, borrowed kit).
- **Export** (*Settings → Export the log*): a CSV table for a spreadsheet, or one UDDF file with every
  dive, its profile, gases, tanks and sites for another dive log. DiveDeck reads its own UDDF back.

| Dive log |
|---|
| ![The dive log: dives with profile thumbnails, scores, search and filters](docs/screenshots/dive-log.png) |

| Dive sites | Cards & documents |
|---|---|
| ![The Sites page: the diver's sites on a map, each with its dives](docs/screenshots/sites.png) | ![Cards & documents: experience, certification cards, documents and the next course](docs/screenshots/cards.png) |

### After a dive

- **Less to fill in:** a gear set marked *Use for new dives* (or the one chosen for the trip) goes on
  each new dive, imported or added by hand, with its tank's volume, so gas consumption works at once. A dive on a day a trip planned one site gets that site, the
  trip's place and the planned gas. *Copy from #…* fills the empty buddy, set, lead and dive
  centre from the dive before, and going to the next dive keeps the tab you are on.
- **How it went,** a tap each: cold / fine / warm, the current, visibility, ear trouble, seasickness,
  the kind of dive (boat, shore, night, wreck…), skills practised (SMB, hovering, mask clear, air
  sharing…), the site's stars, the dive centre and whether you'd go back. Your companion spots the
  patterns (ears on boat dives, cold in one suit).
- **Lead:** the set, the lead you carried, how it felt (clearly or a bit too light, right, a bit or
  clearly too heavy) and the water, with what this dive says against the set's estimate. An odd dive
  (borrowed kit, a floating camera) can be kept from correcting the estimate.
- **Conditions:** *Get the weather for this dive* looks up the air, wind, waves and water temperature
  at the dive's place (first where you put its site on the map) and hour on Open-Meteo (free, no key; only the place and date are sent).
- **Memories:** marine life seen (species seen before suggested with one tap) and links to the dive's
  photos or videos; the files stay where they are.
- **On a trip:** when you may fly (DAN: 12 h after one no-stop dive, 18 h after several dives or
  days, 24 h after a deco dive), days of diving in a row with a rest day suggested after four, and the
  dives of the last 24 hours still missing the lead and how it felt.

The dive page keeps this in tabs: *Analysis*, *How it went* (with a dot until warmth, lead and feel
are filled in), *Memories* and *Details* (site, buddy, tank, gas, notes).

| How it went, and the lead |
|---|
| ![A dive's How it went tab: the Lead card with the set, lead carried, feel and water, then warmth, current, visibility, the site's stars and the dive centre](docs/screenshots/how-it-went.png) |

### Analysis

Rule-based, offline, no AI needed:

- gas consumption: surface RMV (L/min) and SAC (bar/min), the RMV at the bottom (deeper than 2/3
  of the max depth), and the gas left
- ascent and descent rates, with fast ascents marked on the profile, and the last metres apart (3 m to
  the surface should take about a minute)
- safety stop and decompression stops, including deco-ceiling violations
- oxygen exposure: ppO2 per gas (following gas switches), CNS % and OTU
- END for trimix, hypoxic mixes, sawtooth profiles, NDL margin and computer alarms
- a 0–100 dive score, and trends across your dives (dives under 5 m, such as pool sessions, are left
  out)

A dive's page shows the score with the findings, three metric cards (profile beside your average,
gas, safety), the debrief, and the profile: depth with the computer's deco stops, gas switches and
fast ascents, then tank pressure, ppO2 and temperature on one time axis. Every chart has a crosshair,
works with the arrow keys and has a table view. A dive without your companion's debrief gets one
written from the numbers. Scores are worked out again on every read; when a new analysis rule
changes old dives, the dive and the dashboard say why.

### Progress

- **Needs attention** opens the dashboard, one line each, the most urgent first: a safety problem on
  one of your last 3 real dives (a nearly empty tank, a fast ascent, a missed stop), dive times that
  can't be right, gear service and documents (late, then soon), a refresher after six months without
  a dive, dives missing details, skills not practised for half a year.
- **To sort out:** the tank size, gas or site your dives miss, one value saved for all of them at once.
  Dives without a debrief are listed apart: a suggestion, not something missing.
- **Progress charts** (RMV, peak ascent rate, safety stop, score) with their direction, e.g.
  *improving · 22.5 → 16.7 L/min*, and the problems that keep coming back (once the last three dives
  are free of one, it is no longer named).
- **Goals:** the habits recent debriefs asked for (slow ascents, the last 3 m, the safety stop) and
  the dives since that kept them; three in a row make it a habit.
- **Your first dives:** until there are three, the latest dive's breathing, ascent rate and safety
  stop next to typical values, and one thing to do next time.
- **The next course:** *Cards & documents* shows what each needs (the card before, dives, dives below
  18 m).

### Gear and lead

- **The kit:** you (body mass, height, body fat), your gear with what matters for buoyancy (suit
  type and neoprene thickness, torso and limbs apart for a 3/2 suit, tank material, volume and empty
  buoyancy, backplate…), sets of gear with the lead you usually carry, and the water (fresh, brackish,
  salt) at each dive site. Gear rented at the dive centre is marked so.
- **How much lead,** for each set in fresh, brackish and salt water, neutral at the safety stop with
  an empty BCD and 50 bar left. It adds up your own buoyancy (body, the air in your lungs), the
  neoprene squeezed at 5 m, the tank with its gas, the plate and the rest, then corrects it by your
  dives with that suit: the lead you carried and how it felt.
- **The Gear page** shows the balance part by part (what floats, what sinks, which figures are
  typical or unknown, and your dives' correction, so the sum matches the lead), the lead in each
  water side by side with your usual lead (one click makes the estimate your usual), how sure it is,
  and the steps that would make it surer. Below, the dives behind the correction, each with the lead
  it says you need; untick an odd one and it stops counting. For a trip where you rent the tank,
  switch to a rental aluminium 11 L (it floats when nearly empty, so it takes more lead) or steel 12 L.
- **Service:** each piece's last service and how often it needs one; what is due shows on the
  dashboard and before a trip.

| Gear and lead |
|---|
| ![The Gear page: buoyancy balance part by part with the dives' correction, the lead in each water, and the dives behind the correction](docs/screenshots/gear.png) |

### Plan the next dive

Without AI, on the PC and offline on the phone (*Plan*):

- **Gas** from your own RMV (or your RMV at the bottom): the median of your last 10 real dives, not
  pool or skills sessions under 5 m nor dives left out of the stats. Rock bottom (two divers sharing
  air from the deepest point, never under 50 bar), the turn by the rule of thirds, how long the gas
  lasts at depth, ppO2, MOD and END, and a word when it is deeper than your certifications allow.
- **A second dive that day:** its gas and the oxygen clock of both. With a dive of today in the log, it
  starts from that one and the time since you left the water. No no-deco time: only your computer knows it.
- **What your log says** about the dive: deeper than ever, a long break, narcosis on air, problems
  that keep coming back.
- **From your trips:** with a trip coming, it starts from its next dive card (site, depth, gas) and
  the set and water chosen for the trip, and offers the next few to pick from; without one, from your
  last dive. The tank is your gear set's (else
  the last one logged) at 200 bar, the same as in the trips' gas plans.
- **Before the dive:** a checklist with the set's gear, the lead in the site's water (said so when the
  water isn't known and salt water is taken), the gas, the agreed rock bottom and turn, the buddy check
  and the weight check.

What you type stays for a day, so looking something up on another page doesn't lose it.

| Plan |
|---|
| ![The Plan page: the next dives of a trip to pick from, the gas plan with rock bottom and turn, and the checklist](docs/screenshots/plan.png) |

### Trips

A trip comes from either place:

- **Added here:** *Trips → Add a trip* takes the name, dates, flight home and planned dives, on the PC or
  the phone. It is edited and deleted here.
- **From TripDeck:** with TripDeck's MCP server connected to the same agent, your companion copies the
  trip's dive cards and flights.

Each planned dive then shows, without AI, comparable dives from your log (the same site first, then the
closest depth), the time since your last dive, gas at the planned depth, ppO2, MOD and the richest
nitrox, and the problems that keep coming back. Your companion (`trip-prep`) adds a preparation and a
verdict, *ready* or *check* with one line on what to sort out; for a TripDeck trip it also puts the
verdict on the TripDeck card, with a link back. After the trip, it links the logged dives to their
cards.

- **Dive sites, chosen by you:** your companion finds the dive shop, lists the sites around it
  (OpenStreetMap plus the shop's own list) and proposes the ones that suit your log. You choose on the
  trip's page; only then does it research them (conditions for your dates, depths, what it takes,
  boat time, fees), each fact with its source, plus the sea's forecast within 16 days of the dive.
- **The trip's page** has tabs. *Dives*: the break before the trip, what keeps coming back, your gas
  plan, the hours from the last dive to the flight against DAN's guidance, and the dive days with each
  card's verdict and preparation. *Ready to go*, *Packing* and *Sites and notes* hold the rest, and a
  dot shows where something is still to sort out.
- **Ready to go:** the companion's and your own to-dos, documents checked against the trip's
  last day, gear service due before it ends,
  each suit against the water temperature (from how it felt before), a packing list from the set
  you take (chosen on *Packing*, with the water there, which the lead in *Plan* then goes by)
  plus what the cards ask for (SMB, torch, nitrox card), and an emergency card (nearest chamber,
  DAN's line, local number) researched by your companion. All of it is on the phone, offline.

| A trip | A trip added here |
|---|---|
| ![A trip's page: its tabs, the break before, gas plan and flying after diving, and the dive days with each card's verdict](docs/screenshots/trip.png) | ![The trip form: name, dates, flight home and two planned dives](docs/screenshots/trip-form.png) |

### The app

- **Your companion:** an agent that reads your dive, its profile and your whole history through
  tools, then writes a debrief: *dive summary → what went well → what to watch → compared with your
  history → focus for your next dive*. It quotes your numbers and never guesses a missing tank size or
  gas. It runs in Claude Code, Claude Desktop or Codex on your subscription, or in the app's chat with
  an API key.
- **English, Polish or Spanish** (*Settings → Language*); findings, progress notes, trip preparation
  and the lead estimate follow it. The MCP server keeps English; your companion answers in the
  language you write in.
- **Metric or imperial** (m, bar, °C, L or ft, psi, °F, cu ft) for the figures the pages show, the plan
  and a dive added by hand, where a tank can be named (AL80, HP100…). The texts of the analysis stay
  metric.
- **Light or dark,** by the system or chosen in *Settings → Appearance*.
- **Live:** changes from your companion appear within seconds; every command has a copy button; saving a
  value for several dives can be undone.
- **On a phone-sized screen:** a tab bar at the bottom and a dive's charts as tabs.
- **Offline:** pages and dives you opened stay readable when the log can't be reached, and catch up
  once it is back.
- **Get started** on the dashboard until the first steps are done: where the log lives, the first
  dives, and connecting your companion. Once there are dives, what is left is one line at the end.

| Dark mode |
|---|
| ![The dashboard in dark mode](docs/screenshots/dashboard-dark.png) |

## Quick start

Requirements: [Bun](https://bun.sh) (it runs the MCP server and the app; Node.js 20.9+ also runs the
web app).

```bash
git clone https://github.com/Torgh/divedeck.git
cd divedeck
bun install
bun run dev          # http://localhost:3001 (bound to 127.0.0.1)
```

On **Import**, drop your dive files. No dive computer at hand? **Load sample dives** gives you nine
fictional dives that show a diver's progression from spring to autumn, including a trimix deco dive;
they can be taken out again in one go.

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
/mcp__divedeck__trip-prep Dahab  # get ready for the dives of a trip, from TripDeck or added here
/mcp__divedeck__site-scout Koh Tao  # dive sites around the trip's dive shop: you choose, it researches
> Import my dives from D:\Shearwater\export.uddf
> Dive 2 was at Koparki with a 12 L tank of EAN32, 6 kg of lead, a bit too heavy.
> How much lead do I need in the Red Sea with my 3 mm set?
```

Settings can also install a shorter `/dive-review` command for all Claude Code sessions. Dives are
referred to by their number in the log (`1` = the oldest) or by their id.

| MCP tool | What it does |
|---|---|
| **The log** | |
| `get_overview` | The log at a glance: dives, the latest one, trends, goals, gear and documents due, and what is still to sort out |
| `list_dives` | The log with headline metrics and what was filled in (how it went, tags), each dive's number and id |
| `get_dive_analysis` | Full metrics and findings for one dive, with what the diver filled in |
| `get_dive_profile` | Downsampled depth, pressure and temperature profile |
| `get_progress_trend` | Early vs recent comparison for a metric |
| `get_year_summary` | A year (or any period) in numbers: dives, depth, new sites and species, how gas use, lead and score changed |
| `import_uddf` | Import a `.uddf` file or a folder of them (other formats go through the Import page) |
| `add_dive` | Log a dive by hand, without a computer's file |
| `update_dive` | Fill in site, location, buddy, notes, tank and gas, the gear set, the lead, the water, how the weighting felt and whether it corrects the estimate, how it went, tags, drills, marine life, photos; leave a dive out of the stats |
| `fix_dive_clock` | Move a dive whose computer clock was wrong |
| `get_dive_conditions` | The weather and sea at a dive's place and hour (Open-Meteo), saved on the dive |
| `get_my_dive_sites` | Your sites from the log: dives, depths, water, stars, centres, what you saw |
| `rename_dive_site` | Rename a site or merge two names of one place, on every dive |
| `save_dive_summary` | Store the debrief so the app shows it |
| **Gear** | |
| `get_kit` | You, your gear, your sets (with how many dives each was used on), the water at your sites and your certifications |
| `update_kit` | Change body data, gear (with service and rented), sets, site water and positions, certifications, documents |
| `estimate_weighting` | The lead for a set in a water (or at a site, with a rental tank), part by part, corrected by your dives, with the dives behind it, what is missing and how to check it |
| **Trips** | |
| `prepare_dive` | Get ready for a planned dive (site, depth, gas, date, tank) from the log: experience, gas plan, ppO2/MOD, recurring problems, certification limits |
| `save_trip_plan` | Store a trip's dive cards with the preparation and verdict for each, its flights and to-dos; answers each card's link for TripDeck |
| `get_trip_plans` | The saved trips, and whether each is in TripDeck; one trip's cards, verdicts and flights, with the dives logged on each card's day, its dive shop and sites |
| `trip_readiness` | Documents, service, suits, packing list and emergency card for a trip |
| `save_trip_emergency` | Store the nearest chamber and emergency numbers for the trip's region |
| `find_dive_sites` | The dive sites OpenStreetMap knows around a place: distance, depths, type, entry, difficulty |
| `propose_dive_sites` | Store the sites proposed for a trip, each with why it suits you |
| `choose_dive_sites` | Mark sites chosen or dropped when you tell your companion |
| `save_site_profile` | Store the research of a chosen site, with its sources |
| `get_site_conditions` | The sea at a site from Open-Meteo's forecast, day by day (up to 16 days ahead) |
| **Other** | |
| `migrate_from_python` | Copy AI Diving Monitor's log, as `bun run migrate` does |

**Trips from TripDeck.** Connect TripDeck's MCP server to the same Claude Code or Codex and run
`trip-prep` (a trip added in DiveDeck needs only DiveDeck's server). Your
companion reads the trip with TripDeck's `get_trip` and stores its dive cards here with the
preparation, its verdict for each card and the trip's flights, one `*.trip.json` per trip next to
your dives. Run it again after changing the trip in TripDeck: the cards and flights follow, and the
preparation and verdict of the cards that stayed are kept. It saves the same verdict on each TripDeck
card (TripDeck's `save_dive_prep`), so the board shows *Prepared* or *Check prep* with a link to the
card here. The no-fly time is counted in local time from about the end of the last dive to the
departure; when a time is missing, it is counted cautiously. The app never reads TripDeck's files, so
it works wherever TripDeck keeps them. *Open in TripDeck* goes to `http://localhost:3000` (see
`NEXT_PUBLIC_TRIPDECK_URL`); *Forget here* removes the trip from DiveDeck only.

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

`mobile/` is an Android app for the road: your log, debriefs and the trips' preparation, offline, with
nothing to host and no account. It runs the same `lib/` and the same pages as the web app, so a dive
looks the same on both. It needs Android 8.0 or newer.

| Dashboard | How it went | A trip | Plan, in dark mode |
|---|---|---|---|
| ![The phone app's dashboard: what needs attention, trips and the latest dive](docs/screenshots/phone.png) | ![A dive's How it went tab on the phone](docs/screenshots/phone-dive.png) | ![A trip on the phone: its tabs, the break before, gas plan and flying after diving](docs/screenshots/phone-trip.png) | ![The Plan screen on the phone in dark mode, with the trips' next dives to pick from](docs/screenshots/phone-dark.png) |

- **Getting your log onto the phone:** DiveDeck keeps one file for the phone up to date in its
  folder: `phone/DiveDeck.divedeck.json` (on Google Drive *My Drive › DiveDeck › phone*, in OneDrive
  *DiveDeck › phone*), written a few seconds after every change by the app or your companion. On the
  phone, tap **Import your DiveDeck file** (later *Your file → Import a newer file*) and open it from
  the Drive or OneDrive app. *Settings → On your phone* shows where the file is, writes it at once, or
  downloads a copy to send another way.
- **Without the PC:** start with a `.uddf` file, a dive typed in, or the sample dives (*Your file*
  removes them again). When you import the PC's file later, the two logs are merged.
- **What it does:** the same as the web app, with the same pages: the dashboard, the dive log with
  its bin, dives logged by hand, a dive's analysis, how it went, memories, details and earlier
  versions, *Plan*, trips (adding one, to-dos, sites, packing, dive cards), gear and sets, dive sites,
  cards and documents, and the year. All of it can be changed on the phone, offline;
  only the weather and sea conditions need the internet, and the site map until you have seen it once.
  *Your file* also exports the log (CSV, UDDF); *Settings* has the language, light or dark, the units,
  the reminders and boat mode.
- **Without AI, on the phone:** an automatic debrief written from the numbers stands in until your
  companion's comes from the PC. **Ask Claude** shares a question with a dive's figures (or the
  log's) as text to the Claude app; the buddy and your notes only when you tick them.
- **Dives on the road:** import a `.uddf` file from your dive computer's app in *Your file*, or in that
  app choose *Share* or *Open with* and DiveDeck, which asks before it imports; the dives show at once.
- **Reminders** (*Settings*, off until you switch them on): when the wait before flying is over, gear
  service 14 days ahead, a document a month before it runs out, and a trip with things still to do. The
  phone works them out itself, also offline; Android may show one up to an hour late.
- **Cards & documents as a PDF:** *Print or save as PDF* opens Android's print window.
- **Back to the PC:** **Send to PC** shares one `.divedeck.json` file (Google Drive, Gmail, Quick
  Share…) with the original files and your changes: drop it on the PC's Import page. Changes made on
  both sides are merged field by field, and where both changed the same thing the later one stays.
  The phone forgets each change once an export from the PC says it holds it; until then the top of the
  screen says how many are *to send*.
- **Keep the app and the PC in step:** a file from a newer DiveDeck asks for the newer app, and the
  other way round.

What stays on the PC: your companion (debriefs, trip preparation, looking for dive sites) and choosing
where the log is stored.

To build it you need JDK 21 and Android Studio (SDK with Android 17, API 37, and an emulator). Start an
emulator or connect a phone with USB debugging, then:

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

**Google Drive on the phone.** Anyone can connect their own, with no special build: *More › Google
Drive* (also on the first screen). It takes the OAuth client DiveDeck on your PC uses (see *Where your
dives are stored*): type its ID and secret, or open the JSON file Google Cloud offers when the client
is made, then sign in to the same Google account in the phone's browser. The phone then fetches
`DiveDeck.divedeck.json` by itself, on start and whenever it comes back to the front, and sends your
changes back a few seconds after you make them. The client and the sign-in stay on the phone, encrypted
with a key from the Android Keystore. **Disconnect Google Drive** forgets them there; the PC stays
connected.

Nothing has to be retyped when the PC already has the client: *Settings → Where your dives are stored →
Show the code for the phone* shows a QR code, and **Scan the code from the PC** on the phone reads it
(the app asks for the camera only then). The code holds the client's secret, not your sign-in; it is
shown on request, on this computer only, and hides after 3 minutes.

**Without a PC** (or with one that doesn't keep its log on Google Drive) the phone keeps a copy of its
own log in *My Drive › DiveDeck › phone › from-phone.divedeck.json* and updates it after each change.
A new phone connected to the same account offers to restore it. A phone never writes over another
log's copy: it offers to join the two first. When DiveDeck on a PC starts using that Google Drive, it
takes the copy in like anything else the phone sends. The copy also holds the phone's bin and the
earlier versions of what you filled in, which a new phone gets back.

**Your own build, with your Google Drive already in it ("for me").** `bun run android:release` carries no key or
credential at all. `bun run android:me` builds the same signed release for your own phone with the
Google Drive sign-in of DiveDeck on this PC (its OAuth client and refresh token, `drive.file` scope:
only the files DiveDeck created). That phone then fetches `DiveDeck.divedeck.json` from Drive by
itself, on start and whenever it comes back to the front, and sends your changes back a few seconds
after you make them; *Your file* has **Refresh from Google Drive**. The APK is named
`DiveDeck-<version>-dla-mnie.apk` (`-- --out <folder>` puts it there);
afterwards the build folders are rebuilt without the credentials. Never share that APK or build it
in CI; if a phone with it is lost, disconnect Google Drive in DiveDeck's Settings and connect it
again, which revokes the old token.

When Google stops accepting the phone's sign-in, the phone says so and offers **Reconnect Google Drive**
(also in *Your file* at any time): you sign in to the same account in the phone's browser, with no new
build. The sign-in uses the redirect URI the PC already has, `http://localhost:3001/api/auth/google/callback`,
answered by the app itself while you sign in. The new sign-in stays on the phone, encrypted with a key
from the Android Keystore; a newer build brings its own.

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
  Keychain on macOS, the Secret Service (`secret-tool`) on Linux; when that fails it stays plain,
  Settings says so, and the app tries again later. A sealed sign-in only opens on the computer and account that saved it: copied elsewhere, connect
  Google Drive there again. They are never synced to OneDrive or Google Drive, and Settings only
  shows a key's last four characters. With a subscription no key is stored at all.
- Google Drive access is limited to the files the app created (`drive.file`).
- The phone app asks before it imports a file another app hands it, and asks for the camera and for
  notifications only when you use them. Its reminders are worked out on the phone.

Do not expose the app to the internet as it is.

## How it works

Your companion never receives raw files. It calls tools that return the parsed numbers, so its advice
rests on your data. A dive file keeps what the dive computer recorded, parsed from the original file,
plus what you or your companion filled in and the debrief; the analysis is computed when the dive is
read. The server watches the log and tells the open pages when it changes, so a debrief saved in Claude
Code appears without a refresh.

```
lib/
  uddf.ts, subsurface.ts, csvLog.ts, diveFile.ts   reading UDDF, Subsurface's logbook and CSV logs
  xml.ts         a small element tree over fast-xml-parser
  dive.ts        dive, tank, sample and gas types; gas labels; the fingerprint that spots duplicates
  analysis.ts    metrics, findings, score, trends and progress insights
  ruleChanges.ts the analysis rules that changed old dives' scores, and since when
  autoDebrief.ts a debrief written from the numbers, without AI
  record.ts      a stored dive: recorded, filled in, the debrief; "to sort out"
  manualDive.ts, clockCheck.ts   dives by hand; wrong computer clocks
  diveDefaults.ts, copyPrevious.ts, detailsForm.ts   less to fill in: from the set, the trip and the
                 dive before
  attention.ts   the dashboard's "needs attention" lines
  progressPath.ts, typical.ts, drills.ts   goals, the next course, the refresher; first dives; skills
  experience.ts, certs.ts   dives before DiveDeck; certification cards and their limits
  siteCatalogue.ts, sites.ts, conditions.ts   your sites; sites around a dive shop and the sea's
                 forecast (OpenStreetMap, Open-Meteo); the weather at a dive
  yearSummary.ts a year of diving in numbers
  kit.ts, kitSchema.ts   you, your gear, sets and the water at dive sites; checking changes to them
  weighting.ts   the lead for a set in a water: every part's buoyancy, corrected by your dives
  gearService.ts, kitReminders.ts   service due; gear and documents running out
  usualTank.ts   the one tank every gas plan counts with
  gasPlan.ts, twoDives.ts   rock bottom, the turn, gas at depth, ppO2/MOD, your RMV from real dives; a
                 second dive that day
  prep.ts        getting ready for a planned dive: experience, gas plan, ppO2/MOD, recurring problems
  trip.ts, ownTrip.ts   a trip's dive cards with the preparation, to-dos and the logged dives; a trip
                 added here, without TripDeck
  tripViews.ts   the trips: which is next, and each dive card with its preparation and logged dives
  beforeTrip.ts, onTrip.ts   ready to go (documents, suit, packing); flying after diving, dive days
  coach.ts       the companion's instructions, prompts and tool answers
  coachTools.ts  the in-app companion's tools (the MCP server's read-only tools)
  views.ts       what the pages show: the log, totals, trends, to-do list, profile thumbnails; one dive
  providers.ts   how the companion runs: Claude Code, Codex, or a Claude or ChatGPT API key
  exportFile.ts, phoneDives.ts, phoneEdits.ts   the phone's file; dives and changes made on the phone
  phoneCopy.ts, phoneNotices.ts   a phone's own copy on Google Drive; what the phone reminds of
  driveSignIn.ts Google's sign-in, the parts the PC and the phone share
  claudeText.ts  a dive or the log as text, for asking the Claude app on the phone
  phoneLog.ts, phoneChanges.ts, phoneSync.ts, merge3.ts   the log on the phone, and merging it with the PC's
  logExport.ts   the log as CSV or one UDDF file
  diveSearch.ts, errorText.ts   what a dive is found by; error messages in the diver's language
  format.ts, units.ts, measure.ts, py.ts, sha256.ts   formatting; SI units; metric or imperial;
                 Python-compatible rounding; SHA-256
  theme.ts       light, dark or the system's
  sections.ts    a long Markdown text split at its main headings, to fold
  i18n/          the app's texts in English (the reference), Polish and Spanish; useLang picks one
  server/
    diveStore.ts, tripStore.ts   the dive and trip files on any backend; parsing again after parser upgrades
    kitStore.ts  kit.json, next to the log
    tripReady.ts, newDives.ts, siteRename.ts   ready to go; what a new dive is given; renaming a site
    phoneFile.ts, phoneImport.ts, phoneChanges.ts   writing the phone's file, taking what it sends back
    siteSources.ts, conditionsSource.ts   asking OpenStreetMap and Open-Meteo
    backends.ts  where the log lives: a folder (this PC, OneDrive) or Google Drive
    googleDrive.ts, cloudAuth.ts, secretBox.ts   Google Drive files; the Google sign-in (OAuth with
                 PKCE), sealed on disk
    storage.ts   switching the place, copying the dives and trips over
    files.ts     atomic writes, and a lock per dive shared by the MCP server and the web app
    config.ts    settings and API keys
    coachAgent.ts  the in-app companion: Claude (tool runner) or ChatGPT (Chat Completions)
    agentApps.ts is the MCP server connected to Claude Code / Codex, and the commands to connect it
    migrate.ts   copying AI Diving Monitor's SQLite log
    http.ts, version.ts, liveVersion.ts, paths.ts   API guards; the tag that tells pages the log
                 changed; the data folder
mcp/server.ts    the MCP server (stdio, run by Bun)
  tools/         its tools by area: dives, kit, trips, sites, prompts (common.ts: what they share)
proxy.ts         the localhost and same-origin guard in front of the API
app/             the web app (Next.js): dashboard, dive log, a dive, plan, trips, a trip, gear, sites,
                 logbook (Cards & documents), year, import, companion, settings; api/
components/      shared pieces: charts (LineChart, ProfileCharts, Sparkline), the dive page's cards,
                 DetailsForm, DiveLead, gear/ (balance, result, dives behind the lead), PlanScreen,
                 AttentionStrip, CopyPrevious, SiteMap, TripForm, Trip*; most are shared with the phone app;
                 kept.ts (what was typed), mapTiles.ts (map tiles kept once seen)
mobile/
  src/           the Android app (Vite + React): App.tsx; screens/ the phone's own (welcome, home, Your
                 file, Ask Claude), the rest are app/'s pages; server/ answers their API requests on the
                 phone; log.ts the log kept there; shell.ts (boat mode, back button, pull to refresh);
                 drive.ts Google Drive; notices.ts reminders; tools.ts printing and files from other apps
  android/       Capacitor's Android project (capacitor.config.ts at the repo root)
  scripts/       launcher icons and splash screens; debug install, signed release and the release key
scripts/         migrate-from-python.ts, export-golden.ts, screenshots.ts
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
bun run screenshots  # the README's screenshots, from fictional data (see below)
```

Tests never touch your real dives or home folder: each suite uses its own temporary data folder and
home, and Google Drive is replaced by an in-memory fake. Changing the parser? Bump `PARSER_VERSION` in
`lib/uddf.ts`, so stored dives are parsed again: reads see them parsed again at once, and the
upgraded files are saved afterwards in the background, one at a time.

### Screenshots

`bun run screenshots` builds a demo log from the sample dives with a made-up diver, kit and trip in
`.screenshots/` (never your own log), starts a second dev server on it on port 3105 with its own
build folder (`.next-screenshots/`, so a running `bun run dev` is left alone), and takes the pages
with headless Chrome or Edge into `docs/screenshots/`. The phone app is then taken on port 5183, with
that log imported. Set `CHROME` to use another browser.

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
