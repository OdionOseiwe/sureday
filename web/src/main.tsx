import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./index.css";
import { MotionConfig } from "framer-motion";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { RateProvider } from "./lib/naira";
import { SessionProvider } from "./lib/session";
import { AgencyPage } from "./pages/AgencyPage";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { PassPage } from "./pages/PassPage";
import { RecordPage } from "./pages/RecordPage";
import { WorkerPage } from "./pages/WorkerPage";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <SessionProvider>
          <RateProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<HomePage />} />
                <Route path="agency" element={<AgencyPage />} />
                <Route path="agency/:address" element={<RecordPage />} />
                <Route path="worker" element={<WorkerPage />} />
                <Route path="pass/:id" element={<PassPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </RateProvider>
        </SessionProvider>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
