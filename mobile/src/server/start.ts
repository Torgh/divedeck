import { runOnPhone } from "@/components/phone";
import { hasPc, subscribeLog } from "../log";
import { shareFile, shareText } from "../share";
import { printPage } from "../tools";

/** The pages' requests are answered here; the handlers load with the first one. */
export function answerHere() {
  runOnPhone({
    answer: async (url, init) => (await import("./routes")).answer(url, init),
    subscribe: subscribeLog,
    shareText,
    shareFile,
    print: printPage,
    hasPc,
  });
}
