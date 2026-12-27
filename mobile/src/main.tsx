import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import { loadLang } from "@/lib/i18n";
import { readLang } from "@/lib/i18n/useLang";
import { App } from "./App";
import { showCrash, watchForCrash } from "./crash";
import { answerHere } from "./server/start";
import "./app.css";

const root = document.getElementById("root")!;
watchForCrash(root);
answerHere();
// An error no screen caught takes the whole app down: say what it was instead of an empty page.
const show = () =>
  createRoot(root, { onUncaughtError: (error) => showCrash(error) }).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
// The texts first, a file inside the app, so no screen shows in English for a moment; without them, English.
void loadLang(readLang()).then(show, show);
