// Isolated Vite test entry; renders the real Popular page without authentication.
import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import VideosPage from "../../../pages/Videos";
import { BottomNavigation } from "../../../components/BottomNavigation";
import "../../../src/index.css";

function CurrentRoute() {
  const location = useLocation();
  return <output className="sr-only" aria-label="Current route">{location.pathname}{location.search}</output>;
}

createRoot(document.getElementById("root")!).render(
  <MemoryRouter initialEntries={['/popular']}>
    <div className="lg:pl-[var(--app-navigation-width)]"><VideosPage /></div>
    <BottomNavigation />
    <CurrentRoute />
  </MemoryRouter>,
);
