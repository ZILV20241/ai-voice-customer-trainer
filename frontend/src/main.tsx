import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import WorkbenchApp from "./WorkbenchApp";
import "@fontsource-variable/manrope";
import "@pipecat-ai/voice-ui-kit/styles.css";
import "@radix-ui/themes/styles.css";
import "./styles.css";
import "./quest.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WorkbenchApp />
  </StrictMode>,
);
