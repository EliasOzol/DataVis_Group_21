import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import type { DemoData } from "./types";
import "./theme.css";

const root = createRoot(document.getElementById("root")!);

fetch("/demo-data.json")
  .then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<DemoData>;
  })
  .then((data) =>
    root.render(
      <StrictMode>
        <App data={data} />
      </StrictMode>,
    ),
  )
  .catch((e: unknown) => {
    root.render(
      <p style={{ padding: 16 }}>
        Could not load demo-data.json ({String(e)}). Run <code>python demo_data.py</code> in Backend/ first.
      </p>,
    );
  });
