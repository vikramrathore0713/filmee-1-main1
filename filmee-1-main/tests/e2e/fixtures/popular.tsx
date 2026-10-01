// Isolated Vite test entry; renders the real Popular page without authentication.
import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import VideosPage from "../../../pages/Videos";
import "../../../src/index.css";

createRoot(document.getElementById("root")!).render(
  <MemoryRouter><VideosPage /></MemoryRouter>,
);
