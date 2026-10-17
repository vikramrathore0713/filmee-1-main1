import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import {
  AuthProvider,
  EmailVerificationBoundary,
} from "../../../components/AuthProvider";
import { NetworkProvider } from "../../../components/NetworkProvider";
import { ThemeProvider } from "../../../components/ThemeContext";
import { Layout } from "../../../components/Layout";
import BoxOffice from "../../../pages/BoxOffice";
import Predict from "../../../pages/Predict";
import Login from "../../../pages/Login";
import Signup from "../../../pages/Signup";
import VerifyEmail from "../../../pages/VerifyEmail";
import "../../../src/index.css";
const start =
  new URLSearchParams(location.search).get("start") ||
  "/box-office?tab=predictions";
window.history.replaceState(null, "", start);
createRoot(document.getElementById("root")!).render(
  <AuthProvider>
    <NetworkProvider>
      <ThemeProvider>
        <BrowserRouter>
          <EmailVerificationBoundary>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route element={<Layout />}>
                <Route path="/box-office" element={<BoxOffice />} />
                <Route path="/box-office/predict/mine" element={<Predict />} />
                <Route
                  path="/box-office/predict/manage"
                  element={<Predict />}
                />
                <Route
                  path="/box-office/predict/:movieId"
                  element={<Predict />}
                />
                <Route path="/home" element={<h1>Existing home</h1>} />
                <Route
                  path="/profile/:username"
                  element={<h1>Public profile</h1>}
                />
                <Route path="/" element={<h1>Filmee</h1>} />
              </Route>
            </Routes>
          </EmailVerificationBoundary>
        </BrowserRouter>
      </ThemeProvider>
    </NetworkProvider>
  </AuthProvider>,
);
