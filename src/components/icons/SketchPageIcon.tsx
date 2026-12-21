"use client";

import React from "react";

interface SketchPageIconProps {
  size?: number;
  className?: string;
}

/**
 * Custom editorial vector icon for Sketch Pages: folded drawing sheet with
 * a sculpted brush/stylus tip and flowing ink curve.
 */
export function SketchPageIcon({
  size = 16,
  className = "",
}: SketchPageIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Rounded folded sketch sheet */}
      <path d="M14.5 2.75H6.75A2.75 2.75 0 0 0 4 5.5v13a2.75 2.75 0 0 0 2.75 2.75h10.5A2.75 2.75 0 0 0 20 18.5V8.25L14.5 2.75Z" />
      <path d="M14.25 2.75V7.5a1 1 0 0 0 1 1H20" />
      {/* Expressive freehand ink ribbon across the sheet */}
      <path
        d="M7.5 16.75c1.6-2.4 2.8-2.1 3.7-.35.8 1.55 2.15 1.35 3.65-.6"
        strokeWidth={1.7}
      />
      {/* Diagonal stylus / nib touch */}
      <path d="M11.75 11.4 16.2 6.95a1.35 1.35 0 1 1 1.9 1.9l-4.45 4.45-2.55.65.65-2.55Z" />
    </svg>
  );
}
