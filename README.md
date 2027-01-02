<h1><img src="public/icon.svg" alt="" width="44" height="44" align="top"> DiveDeck <a href="https://github.com/sponsors/Torgh"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/sponsor-dark.svg"><img src="docs/sponsor.svg" alt="Sponsor DiveDeck" width="96" height="28" align="right"></picture></a></h1>

**Your AI dive companion.** Drop in the log from your dive computer and find out what your dives say
about you: what went well, what to watch, how your gas use is changing, how much lead you really need,
and whether you are ready for the next trip.

[Quick start](#quick-start) · [No extra bill](#yours-and-no-extra-bill) · [With TripDeck](#better-together-with-tripdeck) · [**Manual (wiki)**](https://github.com/Torgh/divedeck/wiki)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/dashboard-dark.png">
  <img src="docs/screenshots/dashboard.png" alt="The dashboard: what needs attention, the next trips, the latest dive, totals and what to work on">
</picture>

Free and open source, runs on your own computer, and needs no account and no API keys. In English, Polish and Spanish.

## Why DiveDeck

- **A debrief of every dive.** A score, clear findings and the full profile: ascent rate, stops, gas,
  ppO2, CNS. Your companion then writes it up in plain words, compared with your own history, with one
  thing to work on next time.
- **See yourself improve.** Gas consumption, ascents and safety stops over time, and the habits you are
  building.
- **The right lead.** An estimate for each suit and water, corrected by the dives you have done and how
  they felt.
- **Plan from your own numbers.** Rock bottom, the turn and how long the gas lasts, from how *you*
  breathe and not from a table.
- **Arrive ready.** Each planned dive checked against your experience, dive sites that suit you, a
  packing list, documents, and when you may fly home.
- **In your pocket, offline.** The Android app has the whole log on the boat, and you can change it
  there too.

| Every dive explained | A trip, prepared | On the boat, offline |
|---|---|---|
| ![A dive: score, findings and the profile with depth, tank pressure, ppO2 and temperature](docs/screenshots/dive.png) | ![A trip: the break before, gas plan, flying after diving, and each dive with its verdict](docs/screenshots/trip.png) | ![The phone app: what needs attention, the next trips and the latest dive](docs/screenshots/phone.png) |

*The screenshots show a fictional diver.*

## Better together with TripDeck

DiveDeck has a sister app for the whole journey: [**TripDeck**](https://github.com/Torgh/tripdeck), a trip
planner. Each is a complete app of its own, and neither needs the other. Connect both to the same Claude or
ChatGPT, and they work as a team:

| | DiveDeck | TripDeck |
|---|---|---|
| **On its own** | Your log, debriefs, gas and lead. You can add a trip here too, with its dives and the flight home. | Plans the whole trip: days, routes, bookings, budget, dive cards. |
| **Together** | Checks each planned dive against your own log, and sends back a verdict: *Prepared*, or *Check prep* with what to sort out. | Gives DiveDeck the planned dives and the flights, and shows the verdict on each dive card, on the phone too. |

Plan the trip once, in TripDeck, then ask your companion to get you ready for it. On the same computer the
two can also exchange the plan, to-dos and logged dives by themselves; you switch that on in TripDeck's
settings. How it works:
[Working with TripDeck](https://github.com/Torgh/divedeck/wiki/Working-with-TripDeck).

## Yours, and no extra bill

- **Use the AI you already pay for.** The companion runs in Claude Code, Claude Desktop or Codex on your
  Claude or ChatGPT subscription, no API key needed. An API key works too.
- **Useful without AI.** The analysis, the score, the gas plan and the lead estimate need no AI at all.
- **Your dives stay yours.** Plain files on your PC, in your OneDrive or on your Google Drive. No
  DiveDeck account, no DiveDeck server.
- **Works with your dive computer.** UDDF from Subsurface, Shearwater Cloud, Garmin Dive, Suunto DM5,
  MacDive, DiveMate and others, Subsurface's own logbook, a CSV table, or a dive typed in by hand.
- **Speaks your language.** English, Polish or Spanish, metric or imperial, light or dark.
- **Free and open source.**

## Quick start

You need [Bun](https://bun.sh).

```bash
git clone https://github.com/Torgh/divedeck.git
cd divedeck
bun install
bun run dev
```

Open <http://localhost:3001> and drop your dive files on **Import**, or choose **Load sample dives** to
look around first. Then let **Settings** show you how to connect your companion, and ask it:

> How was my last dive?
>
> How much lead do I need in the Red Sea with my 3 mm set?
>
> Get me ready for the dives in Dahab.

### On your phone

**[Download the APK](https://github.com/Torgh/divedeck/releases/latest)** from the latest release, open it on
a phone with Android 8.0 or newer, and allow the installation when Android asks. It works on its own, offline,
and trades dives with the computer as files or through your own Google Drive:
[the Android app](https://github.com/Torgh/divedeck/wiki/Android-app) explains how.

## Learn more

The [**wiki**](https://github.com/Torgh/divedeck/wiki) is the manual:

- [Getting started](https://github.com/Torgh/divedeck/wiki/Getting-started) and
  [connecting your companion](https://github.com/Torgh/divedeck/wiki/Your-companion)
- [Your dive log](https://github.com/Torgh/divedeck/wiki/Your-dive-log) ·
  [analysis and progress](https://github.com/Torgh/divedeck/wiki/Analysis-and-progress) ·
  [gear and lead](https://github.com/Torgh/divedeck/wiki/Gear-and-lead) ·
  [planning a dive](https://github.com/Torgh/divedeck/wiki/Planning-a-dive) ·
  [trips](https://github.com/Torgh/divedeck/wiki/Trips) ·
  [working with TripDeck](https://github.com/Torgh/divedeck/wiki/Working-with-TripDeck)
- [The Android app](https://github.com/Torgh/divedeck/wiki/Android-app) ·
  [where your dives are stored](https://github.com/Torgh/divedeck/wiki/Where-your-dives-are-stored) ·
  [security](https://github.com/Torgh/divedeck/wiki/Security)
- For developers: [how it works](https://github.com/Torgh/divedeck/wiki/How-it-works) ·
  [configuration](https://github.com/Torgh/divedeck/wiki/Configuration) ·
  [development](https://github.com/Torgh/divedeck/wiki/Development)

## Dive safely

DiveDeck is a training and logbook aid. It is **not** a decompression planner, and it does not replace
your training, your dive computer or medical advice. If you have any symptoms of decompression
sickness, contact DAN or the nearest hyperbaric facility immediately.

## Support DiveDeck

DiveDeck is free and open source. If it made your diving better, you can
[sponsor its development](https://github.com/sponsors/Torgh). A star or a
[bug report](https://github.com/Torgh/divedeck/issues) helps too. Want to change
something yourself? Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[GNU AGPLv3](LICENSE) © 2026 Torgh. Dive sites: ©
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open Database License.
Marine forecast: [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
