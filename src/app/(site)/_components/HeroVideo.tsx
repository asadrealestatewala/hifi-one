"use client";

import { useEffect, useRef } from "react";

// The hero video. The poster frame paints straight away (so the panel is never blank), and the MP4 has its index at the
// start of the file (faststart) so playback begins after the first few hundred kilobytes instead of the whole file.
// People who ask the system for reduced motion, phones narrower than 768 px and browsers in data-saver mode see the still
// frame only: the 1.2 MB video is fetched only where it will play (preload="none" plus a play() call when it should).
export function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(min-width: 768px)").matches || saveData) {
      v.pause();
      return;
    }
    v.play().catch(() => {
      /* autoplay refused (data saver): the poster stays */
    });
  }, []);
  return (
    <video ref={ref} muted loop playsInline preload="none" poster="/site/images/hero-poster.webp" width={1280} height={720} aria-label="Showreel: HIFI design work">
      <source src="/site/images/herovideo.mp4" type="video/mp4" />
    </video>
  );
}
