/**
 * The server's and the file readers' error messages in the diver's words and language. They are written in
 * English (the MCP server and the logs read them as they are); one not listed here is shown as it came.
 */

import { type Key, type Lang, translate } from "./i18n";

const TEXTS: [RegExp, Key][] = [
  [/^No (deleted )?dive with id /, "errors.noDive"],
  [/^No saved trip with id /, "errors.noTrip"],
  [/^Not a valid XML\/UDDF file|^Root element is </, "errors.notUddf"],
  [/does not contain any <dive> elements|^The Subsurface logbook has no dives/, "errors.noDivesInFile"],
  [/^Not a Subsurface logbook/, "errors.notSubsurface"],
  [/^The CSV file is empty/, "errors.csvEmpty"],
  [/^The CSV needs columns/, "errors.csvColumns"],
  [/^No dives in the CSV/, "errors.csvNoDives"],
  [/^This isn't a DiveDeck export/, "errors.notExport"],
  [/^This export comes from a newer/, "errors.exportNewer"],
  [/^This isn't a file from the DiveDeck phone app/, "errors.notPhoneFile"],
  [/^This file comes from a newer phone app/, "errors.phoneNewer"],
  [/isn't valid JSON/, "errors.badJson"],
  [/^The start is a date and time/, "errors.start"],
  [/^The dive is in the future/, "errors.future"],
  [/^The max depth is between/, "errors.maxDepth"],
  [/^The time is between/, "errors.time"],
  [/^The average depth is/, "errors.avgDepth"],
  [/^The tank can't end/, "errors.tankEnd"],
  [/^There is a dive at that time already: #(?<seq>\d+)/, "errors.sameTime"],
  [/^Can't read the gas "(?<gas>.*?)"/, "errors.gas"],
  [/^Every dive needs a site/, "errors.tripSite"],
  [/^The trip needs a name/, "errors.tripName"],
  [/^The trip ends before it starts/, "errors.tripDates"],
  [/^Another save of this dive/, "errors.busy"],
  [/^Invalid request:/, "errors.badValue"],
  [/^The dive has no date/, "errors.noDate"],
  [/^The dive has no site or location/, "errors.noPlace"],
  [/^Couldn't find (?<place>.+) on the map/, "errors.placeNotFound"],
  [/^The weather service can't be reached/, "errors.weather"],
  [/^The map service can't be reached/, "errors.mapBusy"],
  [/^Say where to look/, "errors.sayWhere"],
  [/^No place called "(?<place>.+)" was found/, "errors.noSuchPlace"],
  [/^No API key for (?<name>.+?)\. Add one/, "errors.noApiKey"],
  [/^No log on this phone yet/, "errors.noLog"],
  [/^Failed to fetch|^NetworkError|^Load failed|Are you online\?$/, "errors.offline"],
  [/^HTTP 5\d\d$|^Internal error/, "errors.server"],
];

export function errorText(message: string, lang: Lang): string {
  for (const [pattern, key] of TEXTS) {
    const found = pattern.exec(message);
    if (found) return translate(lang, key, found.groups ?? {});
  }
  return message;
}
