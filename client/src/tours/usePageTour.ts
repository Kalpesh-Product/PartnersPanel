import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import "./pageTour.css";
import { getPartnerPageTour } from "./partnerPageTours";
import api from "../lib/axios";

type TourStatus = "completed" | "skipped";
type TourProgress = Record<string, { version: number; status: TourStatus; updatedAt?: string }>;

const findVisible = (selector: string): Element | null => Array.from(document.querySelectorAll(selector)).find((element) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && !element.closest('[role="dialog"]');
}) || null;

const buildSteps = (tour: NonNullable<ReturnType<typeof getPartnerPageTour>>): DriveStep[] => {
  const pageContent = findVisible('[data-tour="page-content"]');
  const pageHeading = findVisible('[data-page-title], [data-tour="page-content"] h1, [data-tour="page-content"] h2');
  const guideButton = findVisible('[data-tour="page-guide-button"]');
  const introTarget = tour.introSelector ? findVisible(tour.introSelector) : null;
  const steps: DriveStep[] = [{
    element: introTarget || pageHeading || pageContent || undefined,
    popover: { title: tour.title, description: tour.description, side: "bottom", align: "start" },
  }];

  tour.steps.forEach((step) => {
    const target = step.selector ? findVisible(step.selector) : null;
    if (step.selector && !target) return;
    steps.push({
      element: target || undefined,
      popover: { title: step.title, description: step.description, side: step.side || "bottom", align: step.align || "start" },
    });
  });

  if (guideButton) {
    steps.push({
      element: guideButton,
      popover: {
        title: "Need this guide again?",
        description: "Select Guide beside the page title whenever you want to replay this walkthrough.",
        side: "bottom",
        align: "end",
      },
    });
  }
  return steps;
};

export default function usePageTour(userScope?: string) {
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const tour = useMemo(() => getPartnerPageTour(pathname), [pathname]);
  const driverRef = useRef<ReturnType<typeof driver> | null>(null);
  const attemptedRef = useRef("");
  const normalizedUserScope = userScope?.trim().toLowerCase() || "";
  const progressQueryKey = useMemo(() => ["partner-page-tour-progress", normalizedUserScope], [normalizedUserScope]);
  const { data: progress = {}, isLoading: isProgressLoading } = useQuery<TourProgress>({
    queryKey: progressQueryKey,
    queryFn: async () => {
      const response = await api.get("/partners/me/tour-progress");
      return response.data?.data?.progress || {};
    },
    enabled: Boolean(normalizedUserScope),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const saveProgress = useCallback(async (tourKey: string, version: number, status: TourStatus) => {
    const entry = { version, status, updatedAt: new Date().toISOString() };
    queryClient.setQueryData<TourProgress>(progressQueryKey, (current = {}) => ({ ...current, [tourKey]: entry }));
    try {
      await api.patch(`/partners/me/tour-progress/${encodeURIComponent(tourKey)}`, { version, status });
    } catch (error) {
      console.error("Unable to save page-tour progress", error);
      void queryClient.invalidateQueries({ queryKey: progressQueryKey });
    }
  }, [progressQueryKey, queryClient]);

  const startCurrentTour = useCallback((automatic = false, allowIntroOnly = false) => {
    if (!tour || !normalizedUserScope) return false;
    if (automatic && progress[tour.id]) return false;
    const hasFunctionalTarget = tour.steps.some((step) => !step.selector || Boolean(findVisible(step.selector)));
    if (automatic && !allowIntroOnly && !hasFunctionalTarget) return false;
    driverRef.current?.destroy();
    const steps = buildSteps(tour);
    if (!steps.length) return false;
    let outcome: TourStatus | null = null;
    const refreshPosition = () => driverRef.current?.refresh();
    window.addEventListener("scroll", refreshPosition, { passive: true });
    window.addEventListener("resize", refreshPosition);
    const instance = driver({
      steps,
      showProgress: true,
      allowClose: true,
      animate: true,
      smoothScroll: false,
      disableActiveInteraction: true,
      overlayColor: "#0f172a",
      overlayOpacity: 0.58,
      popoverClass: "partnerspanel-page-tour",
      nextBtnText: "Next",
      prevBtnText: "Previous",
      doneBtnText: "Finish",
      progressText: "{{current}} of {{total}}",
      onNextClick: (_element, _step, { driver: activeDriver }) => {
        if (activeDriver.hasNextStep()) return activeDriver.moveNext();
        outcome = "completed";
        activeDriver.destroy();
      },
      onCloseClick: (_element, _step, { driver: activeDriver }) => {
        outcome = "skipped";
        activeDriver.destroy();
      },
      onDestroyed: () => {
        driverRef.current = null;
        window.removeEventListener("scroll", refreshPosition);
        window.removeEventListener("resize", refreshPosition);
        void saveProgress(tour.id, tour.version, outcome || "skipped");
      },
    });
    driverRef.current = instance;
    instance.drive();
    return true;
  }, [normalizedUserScope, progress, saveProgress, tour]);

  useEffect(() => {
    if (!tour || !normalizedUserScope || isProgressLoading || progress[tour.id]) return;
    const attemptKey = `${normalizedUserScope}:${tour.id}`;
    if (attemptedRef.current === attemptKey) return;
    attemptedRef.current = attemptKey;
    let attempts = 0;
    let timer = 0;
    const tryStart = () => {
      attempts += 1;
      const started = startCurrentTour(true, attempts >= 10);
      if (!started && attempts < 10) timer = window.setTimeout(tryStart, 500);
    };
    timer = window.setTimeout(tryStart, 700);
    return () => window.clearTimeout(timer);
  }, [isProgressLoading, normalizedUserScope, progress, startCurrentTour, tour]);

  useEffect(() => () => {
    driverRef.current?.destroy();
    driverRef.current = null;
  }, [pathname]);

  return { isTourAvailable: Boolean(tour && normalizedUserScope), startCurrentTour: () => startCurrentTour(false, true) };
}
