"use client";

import { useEffect } from "react";

// On an iPhone or iPad, marks the page so the "Add to Home Screen" steps show before the Android download (CSS order in site.css).
// Everyone else sees Android first. Nothing is stored or sent.
export default function IosFirst() {
  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios) return;
    document.documentElement.classList.add("hs-ios");
    return () => document.documentElement.classList.remove("hs-ios");
  }, []);
  return null;
}
