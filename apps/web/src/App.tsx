import { Suspense, lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { Footer, Header } from "./components/Layout";
import { AboutPage } from "./pages/About";
import { HomePage } from "./pages/Home";
import { LeaderboardPage } from "./pages/Leaderboard";
import { NotFoundPage } from "./pages/NotFound";
import { StoriesPage, StoryPage } from "./pages/Stories";
import { loadPlay } from "./preload";

// The 3D game and the map are only downloaded when someone opens them.
const PlayPage = lazy(() => loadPlay().then((m) => ({ default: m.PlayPage })));
const WorldPage = lazy(() => import("./pages/World").then((m) => ({ default: m.WorldPage })));

const Blank = () => <div className="min-h-dvh bg-night" />;

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  if (pathname.replace(/\/+$/, "") === "/play") {
    return (
      <Suspense fallback={<Blank />}>
        <PlayPage />
      </Suspense>
    );
  }
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-blood focus:px-4 focus:py-2">
        Skip to content
      </a>
      <Header />
      <main id="main" className="min-h-[70vh]">
        <Suspense fallback={<Blank />}>
          <Routes>
            <Route index element={<HomePage />} />
            <Route path="world" element={<WorldPage />} />
            <Route path="stories" element={<StoriesPage />} />
            <Route path="stories/:slug" element={<StoryPage />} />
            <Route path="leaderboard" element={<LeaderboardPage />} />
            <Route path="about" element={<AboutPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
