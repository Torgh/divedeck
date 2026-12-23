import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import { App } from "./App";
import { showCrash, watchForCrash } from "./crash";
import { answerHere } from "./server/start";
import "./app.css";

const root = document.getElementById("root")!;
watchForCrash(root);
answerHere();
// An error no screen caught takes the whole app down: say what it was instead of an empty page.
createRoot(root, { onUncaughtError: (error) => showCrash(error) }).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
