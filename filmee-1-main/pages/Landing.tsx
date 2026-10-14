import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Clapperboard, Loader2, LogIn } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { Logo } from "../components/Logo";
import { BmsTrackerButton } from "../components/BmsTrackerButton";
import { LandingPosterRail } from "../components/LandingPosterRail";
import { Button } from "../components/ui";
import { mockDb } from "../mockDb";
import { isStandaloneDisplayMode } from "../utils/pwaLaunch";
import { syncVisualViewportCssVariables } from "../utils/visualViewport";
import {
  getLandingMovieShowcase,
  getInitialLandingMovieShowcase,
  type ShowcaseMovie,
} from "../services/movieCatalogService";

export default function LandingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [showcaseMovies, setShowcaseMovies] = useState<ShowcaseMovie[]>(getInitialLandingMovieShowcase);
  const [showcaseLoading, setShowcaseLoading] = useState(true);
  const reduceMotion = useReducedMotion();
  const shellRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const documentElements = [document.documentElement, document.body];
    documentElements.forEach((element) => element.classList.add("landing-document"));

    return () => {
      documentElements.forEach((element) => element.classList.remove("landing-document"));
    };
  }, []);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const main = shell?.querySelector<HTMLElement>("[data-landing-main]");
    const rail = shell?.querySelector<HTMLElement>(".landing-poster-rail");
    const footer = document.querySelector<HTMLElement>(".public-entry-footer");
    if (!shell || !main || !rail || !footer || !isStandaloneDisplayMode()) return;

    let frame = 0;
    let disposed = false;
    const resetArtwork = () => {
      main.removeAttribute("data-artwork-fit");
      main.style.removeProperty("--landing-artwork-height");
    };
    const measure = () => {
      frame = 0;
      // Reuse the app's iOS idle-viewport normalization: Home Screen mode can
      // temporarily report a visual viewport shortened by old browser chrome.
      syncVisualViewportCssVariables();
      const viewportPixels = document.documentElement.style.getPropertyValue("--visual-viewport-height");
      const viewportHeight = viewportPixels.endsWith("px") ? Number.parseFloat(viewportPixels) : window.innerHeight;
      if (window.innerWidth >= 1024 || window.innerWidth > viewportHeight) {
        resetArtwork();
        return;
      }
      // Measure dimensions, never the footer's document position. During Back
      // navigation this route is a fixed incoming layer while the outgoing auth
      // page still occupies the document; its footer position includes that page.
      // Intrinsic heights stay stable through the handoff and cached reactivation.
      const originalHeight = rail.getBoundingClientRect().height;
      const minimumHeight = Number.parseFloat(getComputedStyle(rail).minHeight) || originalHeight;
      const contentHeight = shell.getBoundingClientRect().height + footer.getBoundingClientRect().height;
      const artworkHeight = Math.max(minimumHeight, originalHeight + viewportHeight - contentHeight);
      main.style.setProperty("--landing-artwork-height", `${artworkHeight}px`);
      main.setAttribute("data-artwork-fit", "true");
    };
    const schedule = () => {
      if (!disposed && !frame) frame = window.requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(main);
    observer.observe(shell.querySelector("header")!);
    observer.observe(footer);
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    void document.fonts.ready.then(schedule);
    // Activity restores cached public pages during Back navigation. Fit the
    // posters before that first paint rather than showing their reset CSS size.
    measure();
    return () => {
      disposed = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      resetArtwork();
    };
  }, []);

  useEffect(() => {
    let isActive = true;
    const mode = searchParams.get("mode");
    const oobCode = searchParams.get("oobCode");

    if (oobCode && (mode === "resetPassword" || mode === "action")) {
      navigate(`/reset-password?oobCode=${oobCode}`);
      return;
    }

    const checkAuth = async () => {
      try {
        const user = await mockDb.getMe();
        if (!isActive) return;

        if (user) {
          navigate("/home", { replace: true });
        } else {
          setCheckingAuth(false);
        }
      } catch (error) {
        if (!isActive) return;
        console.error("Auth check failed", error);
        setCheckingAuth(false);
      }
    };

    void checkAuth();

    return () => {
      isActive = false;
    };
  }, [navigate, searchParams]);

  useEffect(() => {
    const controller = new AbortController();
    getLandingMovieShowcase({ signal: controller.signal, refresh: true })
      .then((movies) => {
        if (!controller.signal.aborted) setShowcaseMovies(movies);
      })
      .catch((error) => {
        if (!controller.signal.aborted) console.error("Movie showcase failed to load", error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setShowcaseLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handlePrimaryAction = () => {
    if (!checkingAuth) navigate("/signup");
  };

  const landscapeShelfMovies =
    showcaseMovies.length >= 5 ? showcaseMovies.slice(3, 5) : showcaseMovies.slice(0, 2);

  return (
    <div
      ref={shellRef}
      data-landing-shell
      className="dark relative min-h-0 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#0b0a0f] text-[#f4efe5] selection:bg-[#b8a4ff]/30 selection:text-white"
    >
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[42vh] bg-[radial-gradient(ellipse_at_50%_100%,rgba(184,164,255,0.14)_0%,rgba(126,102,190,0.05)_38%,transparent_72%)] [mask-image:linear-gradient(to_bottom,black_60%,transparent)] lg:hidden"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 hidden bg-[radial-gradient(ellipse_at_72%_40%,rgba(184,164,255,0.12)_0%,rgba(126,102,190,0.045)_34%,transparent_68%)] [mask-image:linear-gradient(to_bottom,black_60%,transparent)] lg:block"
        aria-hidden="true"
      />

      <header className="relative z-50 h-[calc(4rem+env(safe-area-inset-top))] bg-[#0b0a0f]/72 pt-[env(safe-area-inset-top)] backdrop-blur-xl sm:h-[calc(5rem+env(safe-area-inset-top))] [@media(max-height:540px)]:h-[calc(3.5rem+env(safe-area-inset-top))]">
        <div className="mx-auto flex h-full max-w-[1440px] items-center px-4 sm:px-8 lg:px-12 xl:px-16">
          <Logo size="h-10 sm:h-9 [@media(max-height:540px)]:h-9" className="text-[17px] text-[#f4efe5] sm:text-base [@media(max-height:540px)]:text-[15px]" />
          <BmsTrackerButton variant="landing" className="ml-auto grid h-11 w-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted/60 [&>svg]:h-5 [&>svg]:w-5 [&>svg]:stroke-[1.75]" />
        </div>
      </header>

      <main
        aria-labelledby="landing-heading"
        data-landing-main
        className="relative z-10 mx-auto grid max-w-[1440px] content-start items-center gap-3 px-4 pb-6 pt-3 sm:content-center sm:gap-6 sm:px-8 sm:pt-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(30rem,1.08fr)] lg:gap-12 lg:px-12 lg:pt-8 xl:gap-16 xl:px-16 [@media(max-height:700px)]:gap-2 [@media(max-height:700px)]:pt-2 [@media(max-height:540px)]:!gap-1 [@media(max-height:540px)]:!pt-1"
      >
        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="order-2 relative z-40 mx-auto w-full max-w-xl text-center lg:order-1 lg:mx-0 lg:max-w-[39rem] lg:text-left"
        >
          <div className="mb-3 flex items-center justify-center lg:mb-4 lg:justify-start [@media(max-height:620px)]:hidden">
            <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-[#b6c0d0] sm:text-[11px]">
              A social cinema journal
            </p>
          </div>

          <h1 id="landing-heading" className="landing-heading font-['Iowan_Old_Style','Palatino_Linotype','Book_Antiqua',Georgia,serif] text-[clamp(2.9rem,14vw,4rem)] font-normal leading-[0.9] tracking-[-0.055em] text-[#f4efe5] lg:text-[clamp(4.75rem,5.7vw,6.5rem)] lg:leading-[0.9] [@media(max-height:700px)]:text-[2.45rem] [@media(max-height:540px)]:!text-[2.1rem]">
            Movies are better <span className="italic text-[#a99fff] lg:block">together.</span>
          </h1>

          <p className="mx-auto mt-3 max-w-md text-sm font-medium leading-5 text-[#aaa3b5] sm:mt-5 sm:text-base sm:leading-7 lg:mx-0 lg:mt-7 lg:max-w-lg lg:text-[17px] [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:text-[13px] [@media(max-height:540px)]:!mt-1.5 [@media(max-height:540px)]:!text-xs [@media(max-height:540px)]:leading-4">
            Keep a beautiful record of what you watch, share your point of view, and meet people with taste you trust.
          </p>

          <div className="mx-auto mt-4 grid w-full max-w-md grid-cols-2 gap-2.5 lg:mx-0 lg:mt-8 lg:max-w-none lg:flex [@media(max-height:700px)]:mt-3 [@media(max-height:540px)]:!mt-2">
            <Button
              type="button"
              onClick={handlePrimaryAction}
              size="lg"
              disabled={checkingAuth}
              aria-busy={checkingAuth}
              className="group h-12 w-full rounded-full border border-[#f4efe5] !bg-[#f4efe5] px-3 text-xs font-extrabold !text-[#0b0a0f] shadow-[0_10px_30px_rgba(0,0,0,0.2)] hover:!bg-white sm:h-14 sm:min-w-48 sm:px-6 sm:text-sm lg:w-auto [@media(max-height:700px)]:h-11 [@media(max-height:540px)]:h-10"
            >
              {checkingAuth ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Checking account
                </>
              ) : (
                <><span>Create account</span><ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></>
              )}
            </Button>

            <Button
              type="button"
              onClick={() => navigate("/login")}
              size="lg"
              variant="ghost"
              className="h-12 w-full rounded-full border border-white/[0.12] bg-white/[0.025] px-3 text-xs font-bold !text-[#f4efe5] hover:border-[#b8a4ff]/45 hover:bg-[#b8a4ff]/[0.08] sm:h-14 sm:w-auto sm:px-6 sm:text-sm [@media(max-height:700px)]:h-11 [@media(max-height:540px)]:h-10"
            >
              <LogIn className="mr-2 h-4 w-4 text-[#b8a4ff]" aria-hidden="true" /> Sign in
            </Button>
          </div>

          <button
            type="button"
            onClick={() => navigate('/search')}
            className="mx-auto mt-3 hidden min-h-11 items-center rounded-full px-4 text-xs font-semibold text-[#aaa3b5] hover:text-[#f4efe5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b8a4ff] sm:inline-flex lg:mx-0 lg:px-1 [@media(max-height:540px)]:hidden"
          >
            <Clapperboard className="mr-2 h-4 w-4 text-[#b8a4ff]" aria-hidden="true" /> Browse films before joining
          </button>

        </motion.section>

        <LandingPosterRail movies={showcaseMovies} isLoading={showcaseLoading} />

        <div
          data-landing-secondary
          className="order-3 mx-auto grid w-full max-w-md grid-cols-2 gap-2 lg:hidden"
          aria-hidden="true"
        >
          {landscapeShelfMovies.length > 0
            ? landscapeShelfMovies.map((movie) => (
                <img
                  key={`landscape-shelf-${movie.id}`}
                  src={movie.backdrop || movie.poster}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="aspect-video w-full rounded-xl border border-white/[0.1] object-cover"
                />
              ))
            : Array.from({ length: 2 }, (_, index) => (
                <span
                  key={`landscape-shelf-placeholder-${index}`}
                  className="aspect-video w-full rounded-xl border border-white/[0.1] bg-gradient-to-br from-[#b9a4ff] via-[#6552ac] to-[#182338]"
                />
              ))}
        </div>
      </main>
    </div>
  );
}
