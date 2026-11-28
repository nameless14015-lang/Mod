import React from 'react';
import type { ModLoader } from '../types/mod.ts';

export const OnickCrownEmblem: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="onickCrownGrad" x1="8" y1="6" x2="40" y2="20" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#E879F9" />
        <stop offset="50%" stopColor="#A855F7" />
        <stop offset="100%" stopColor="#38BDF8" />
      </linearGradient>
      <linearGradient id="onickCubeTop" x1="12" y1="18" x2="36" y2="30" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#22D3EE" />
        <stop offset="100%" stopColor="#6366F1" />
      </linearGradient>
    </defs>
    {/* Cyber Crown */}
    <path
      d="M12 16L10 8L18 12.5L24 5.5L30 12.5L38 8L36 16H12Z"
      fill="url(#onickCrownGrad)"
      stroke="#F0ABFC"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
    {/* Isometric Voxel Mod Block */}
    <path d="M24 19L37 25.5L24 32L11 25.5L24 19Z" fill="url(#onickCubeTop)" />
    <path d="M11 25.5L24 32V44L11 37.5V25.5Z" fill="#1E1B4B" stroke="#38BDF8" strokeWidth="1.1" />
    <path d="M37 25.5L24 32V44L37 37.5V25.5Z" fill="#0F172A" stroke="#A855F7" strokeWidth="1.1" />
    {/* Subtle circuit line inside voxel */}
    <path d="M17 31.5V36.5L21 38.5" stroke="#22D3EE" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M31 31.5V36.5L27 38.5" stroke="#E879F9" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const LoaderIcon: React.FC<{ loader: ModLoader; className?: string }> = ({
  loader,
  className = 'w-4 h-4'
}) => {
  if (loader === 'forge') {
    // Stylized Forge Anvil
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M4 8H19L21 11H16V14L19 18H5L8 14V11H3L4 8Z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (loader === 'fabric') {
    // Stylized Fabric Loom/Scroll
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M6 5C6 3.9 6.9 3 8 3H18C19.1 3 20 3.9 20 5V16C20 17.1 19.1 18 18 18H8L4 21V6.5C4 5.7 4.9 5 6 5Z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path d="M9 8.5H16M9 12.5H14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  // NeoForge Hex/Gear Crest
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 2.5L20 7V17L12 21.5L4 17V7L12 2.5Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
};
