import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts";
import App from "./App.tsx";
// After the pages' own styles, as in the real app.
import "./index.css";
import { createDemoRepositories } from "./repositories/demo/demoRepositories";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element.");

createRoot(root).render(
  <StrictMode>
    <App repositories={createDemoRepositories()} />
  </StrictMode>,
);
