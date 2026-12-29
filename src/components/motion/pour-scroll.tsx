"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface PourRevealProps {
  children: React.ReactNode;
  delayMs?: number;
  className?: string;
}

/**
 * Restrained scroll-triggered entrance using IntersectionObserver and
 * GPU-composited opacity + translate3d (zero layout shift, zero scroll hijacking).
 */
export function PourReveal({
  children,
  delayMs = 0,
  className,
}: PourRevealProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  const [effectiveDelay, setEffectiveDelay] = React.useState(delayMs);

  React.useEffect(() => {
    if (window.innerWidth < 640) {
      setEffectiveDelay(Math.min(delayMs, 90));
    } else {
      setEffectiveDelay(delayMs);
    }
  }, [delayMs]);

  React.useEffect(() => {
    const el = ref.current;
    if (
      !el ||
      prefersReducedMotion() ||
      typeof IntersectionObserver === "undefined"
    ) {
      setVisible(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.06, rootMargin: "0px 0px -28px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-visible={visible ? "true" : "false"}
      style={
        effectiveDelay > 0
          ? { transitionDelay: `${effectiveDelay}ms` }
          : undefined
      }
      className={cn("pour-reveal", className)}
    >
      {children}
    </div>
  );
}

interface PourParallaxProps {
  children: React.ReactNode;
  speed?: number;
  className?: string;
}

/**
 * Subtle decorative parallax layer driven by passive scroll + requestAnimationFrame.
 * Automatically disabled when prefers-reduced-motion is enabled.
 */
export function PourParallax({
  children,
  speed = 0.1,
  className,
}: PourParallaxProps) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const isMobile = window.innerWidth < 768;
      const factor = isMobile ? speed * 0.45 : speed;
      const rect = el.getBoundingClientRect();
      const viewportCenter = window.innerHeight / 2;
      const elCenter = rect.top + rect.height / 2;
      const delta = (elCenter - viewportCenter) * factor;
      const clamped = Math.max(-44, Math.min(44, delta));
      el.style.transform = `translate3d(0, ${clamped.toFixed(1)}px, 0)`;
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [speed]);

  return (
    <div ref={ref} className={cn("will-change-transform", className)}>
      {children}
    </div>
  );
}

/**
 * Hero multi-layered organic caramel liquid crest.
 * Features three translucent irregular wave layers, a sunlit cream specular
 * meniscus highlight along the liquid edge, and scroll-linked rising + slosh
 * motion without scroll hijacking or layout shifts.
 */
export function HeroCaramelLiquidCrest({ className }: { className?: string }) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<SVGGElement>(null);
  const midRef = React.useRef<SVGGElement>(null);
  const frontRef = React.useRef<SVGGElement>(null);

  React.useEffect(() => {
    const container = containerRef.current;
    const back = backRef.current;
    const mid = midRef.current;
    const front = frontRef.current;
    if (!container || !back || !mid || !front || prefersReducedMotion()) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const isMobile = window.innerWidth < 768;
      const scrollY = window.scrollY || 0;
      const progress = Math.max(0, Math.min(1, scrollY / 420));

      // Gentle upward pour rise + counter-phase horizontal liquid slosh
      const rise = progress * (isMobile ? 14 : 26);
      const shiftBack = (progress - 0.3) * (isMobile ? -20 : -46);
      const shiftMid = (progress - 0.3) * (isMobile ? 16 : 36);
      const shiftFront = (progress - 0.3) * (isMobile ? -10 : -22);

      back.style.transform = `translate3d(${shiftBack.toFixed(1)}px, ${(-rise * 0.55).toFixed(1)}px, 0)`;
      mid.style.transform = `translate3d(${shiftMid.toFixed(1)}px, ${(-rise * 0.85).toFixed(1)}px, 0)`;
      front.style.transform = `translate3d(${shiftFront.toFixed(1)}px, ${(-rise).toFixed(1)}px, 0) scaleY(${(1 + progress * 0.08).toFixed(3)})`;
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  // Organic irregular multi-crest liquid paths (extended horizontally for safe slosh)
  const backFoamPath =
    "M-120,62 C40,26 150,86 290,54 C420,24 530,82 670,48 C810,16 930,84 1080,46 C1220,12 1350,76 1560,44 L1560,180 L-120,180 Z";
  const midCaramelPath =
    "M-120,76 C20,44 130,96 265,68 C390,42 500,98 645,64 C785,32 910,94 1060,60 C1195,30 1335,88 1560,58 L1560,180 L-120,180 Z";
  const frontLiquidTop =
    "M-120,92 C10,66 95,112 215,84 C325,58 430,114 560,82 C690,52 795,110 940,78 C1080,48 1185,104 1320,76 C1420,56 1495,90 1560,72";
  const frontLiquidFill = `${frontLiquidTop} L1560,180 L-120,180 Z`;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none relative z-10 -mb-px w-full overflow-hidden leading-none select-none",
        className
      )}
    >
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="block h-20 w-full sm:h-28 lg:h-36"
      >
        <defs>
          <linearGradient id="caramel-front-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--pour-crest-top)" />
            <stop offset="52%" stopColor="var(--pour-crest-base)" />
            <stop offset="100%" stopColor="var(--pour-crest-base)" />
          </linearGradient>
          <linearGradient id="caramel-mid-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#e6ae60" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#c47b32" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="caramel-rim-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#fffcf5" stopOpacity="0.4" />
            <stop offset="30%" stopColor="#fffcf5" stopOpacity="0.82" />
            <stop offset="65%" stopColor="#f3e9d7" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#fffcf5" stopOpacity="0.45" />
          </linearGradient>
        </defs>

        {/* Back translucent honey-gold swell */}
        <g ref={backRef} style={{ willChange: "transform" }}>
          <path d={backFoamPath} fill="#e6ae60" fillOpacity="0.42" />
        </g>

        {/* Mid golden caramel ripple */}
        <g ref={midRef} style={{ willChange: "transform" }}>
          <path d={midCaramelPath} fill="url(#caramel-mid-grad)" />
        </g>

        {/* Foreground liquid caramel body + crisp sunlit highlight meniscus */}
        <g
          ref={frontRef}
          style={{ transformOrigin: "50% 100%", willChange: "transform" }}
        >
          <path d={frontLiquidFill} fill="url(#caramel-front-grad)" />
          <path
            d={frontLiquidTop}
            fill="none"
            stroke="url(#caramel-rim-grad)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}

const BUBBLE_SPECS = [
  { left: "8%", top: "24%", size: 6, dur: "7.2s", delay: "0s" },
  { left: "19%", top: "68%", size: 4, dur: "8.4s", delay: "1.4s" },
  { left: "34%", top: "42%", size: 8, dur: "9.1s", delay: "0.7s" },
  { left: "49%", top: "76%", size: 5, dur: "7.8s", delay: "2.1s" },
  { left: "64%", top: "28%", size: 7, dur: "8.6s", delay: "0.4s" },
  { left: "77%", top: "62%", size: 5, dur: "6.9s", delay: "1.8s" },
  { left: "88%", top: "34%", size: 9, dur: "9.5s", delay: "1.1s" },
  { left: "93%", top: "74%", size: 4, dur: "7.4s", delay: "2.6s" },
] as const;

/**
 * Subtle floating specular bubbles inside the caramel liquid hero band.
 * Pure CSS GPU transforms, zero JS overhead, paused under prefers-reduced-motion.
 */
export function CaramelLiquidBubbles() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
    >
      {BUBBLE_SPECS.map((b, i) => (
        <span
          key={i}
          className="animate-caramel-bubble absolute rounded-full border border-[#FFFCF5]/45 bg-[#E6AE60]/20"
          style={
            {
              left: b.left,
              top: b.top,
              width: `${b.size}px`,
              height: `${b.size}px`,
              "--bubble-dur": b.dur,
              "--bubble-delay": b.delay,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

interface PourWaveDividerProps {
  /** Background class of the upper section pouring downward */
  fromClassName?: string;
  /** CSS fill value of the lower receiving surface */
  toFill: string;
  /** Translucent honey/caramel crest tint */
  accentFill?: string;
  /** Organic wave silhouette */
  variant?: "pour" | "swell";
  flip?: boolean;
  className?: string;
}

/**
 * Multi-layered organic liquid SVG section divider with subtle specular highlight
 * and scroll-linked horizontal wave glide (zero scroll hijacking, zero layout shift).
 */
export function PourWaveDivider({
  fromClassName = "bg-transparent",
  toFill,
  accentFill = "var(--brand-honey)",
  variant = "pour",
  flip = false,
  className,
}: PourWaveDividerProps) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const accentLayerRef = React.useRef<SVGGElement>(null);
  const primaryLayerRef = React.useRef<SVGGElement>(null);

  React.useEffect(() => {
    const wrap = wrapRef.current;
    const accentLayer = accentLayerRef.current;
    const primaryLayer = primaryLayerRef.current;
    if (!wrap || !accentLayer || !primaryLayer || prefersReducedMotion()) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = wrap.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const raw = (vh - rect.top) / (vh + rect.height);
      const progress = Math.max(0, Math.min(1, raw));
      const isMobile = window.innerWidth < 768;
      const shiftX = (progress - 0.5) * (isMobile ? 16 : 38);
      const scaleY = 0.88 + progress * 0.2;

      accentLayer.style.transform = `translate3d(${shiftX.toFixed(1)}px, 0, 0)`;
      primaryLayer.style.transform = `scaleY(${scaleY.toFixed(3)})`;
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  const primaryTop =
    variant === "pour"
      ? "M-80,44 C110,96 270,12 470,58 C660,100 840,18 1060,62 C1240,98 1370,28 1520,52"
      : "M-80,66 C160,14 360,96 580,46 C790,0 1010,88 1240,40 C1360,16 1445,58 1520,36";

  const primaryPath = `${primaryTop} L1520,125 L-80,125 Z`;

  const accentPath =
    variant === "pour"
      ? "M-80,30 C130,82 300,-2 500,46 C690,88 870,6 1090,48 C1260,82 1390,14 1520,38 L1520,125 L-80,125 Z"
      : "M-80,52 C180,2 380,82 610,34 C820,-8 1040,74 1265,28 C1380,6 1455,44 1520,24 L1520,125 L-80,125 Z";

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none relative -mt-px w-full overflow-hidden leading-none select-none",
        fromClassName,
        className
      )}
    >
      <svg
        viewBox="0 0 1440 110"
        preserveAspectRatio="none"
        className={cn(
          "block h-12 w-full sm:h-16 lg:h-20",
          flip && "-scale-x-100"
        )}
      >
        <g ref={accentLayerRef} style={{ willChange: "transform" }}>
          <path d={accentPath} fill={accentFill} fillOpacity="0.3" />
        </g>
        <g
          ref={primaryLayerRef}
          style={{
            transformOrigin: "50% 100%",
            willChange: "transform",
          }}
        >
          <path d={primaryPath} fill={toFill} />
          <path
            d={primaryTop}
            fill="none"
            stroke="#fffcf5"
            strokeOpacity="0.35"
            strokeWidth="2"
          />
        </g>
      </svg>
    </div>
  );
}
