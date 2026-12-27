import Image from "next/image";
import { PourParallax } from "@/components/motion/pour-scroll";
import { cn } from "@/lib/utils";

interface NitrWatermarkProps {
  variant?: "hero" | "auth" | "cta";
  className?: string;
}

/**
 * Low-opacity NIT Rourkela emblem watermark preserving exact original aspect ratio
 * (960x925) with zero distortion, rotation, or recolouring. Strictly decorative
 * (aria-hidden) and positioned so foreground typography remains high-contrast.
 */
export function NitrWatermark({
  variant = "hero",
  className,
}: NitrWatermarkProps) {
  if (variant === "auth") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden select-none",
          className
        )}
      >
        <Image
          src="/images/nitr-emblem-watermark.webp"
          alt=""
          width={960}
          height={925}
          priority={false}
          sizes="(max-width: 640px) 340px, 500px"
          className="h-auto w-[340px] max-w-[85vw] object-contain opacity-[0.065] sm:w-[500px] dark:opacity-[0.055]"
        />
      </div>
    );
  }

  if (variant === "cta") {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -right-12 -bottom-14 z-0 select-none sm:-right-8 sm:-bottom-12",
          className
        )}
      >
        <Image
          src="/images/nitr-emblem-watermark.webp"
          alt=""
          width={960}
          height={925}
          sizes="320px"
          className="h-auto w-60 object-contain opacity-[0.095] sm:w-72"
        />
      </div>
    );
  }

  // Hero variant sits softly behind the upper Warm Cream / Deep Coffee typography canvas
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-y-0 right-[-8%] z-0 flex items-center justify-center overflow-hidden select-none sm:right-[2%] lg:right-[5%]",
        className
      )}
    >
      <PourParallax speed={0.11}>
        <div
          className="relative"
          style={{
            WebkitMaskImage:
              "radial-gradient(circle at 50% 50%, black 50%, transparent 94%)",
            maskImage:
              "radial-gradient(circle at 50% 50%, black 50%, transparent 94%)",
          }}
        >
          <Image
            src="/images/nitr-emblem-watermark.webp"
            alt=""
            width={960}
            height={925}
            priority
            sizes="(max-width: 640px) 340px, (max-width: 1024px) 440px, 520px"
            className="h-auto w-[320px] max-w-none object-contain opacity-[0.085] sm:w-[430px] lg:w-[520px] dark:opacity-[0.075]"
          />
        </div>
      </PourParallax>
    </div>
  );
}
