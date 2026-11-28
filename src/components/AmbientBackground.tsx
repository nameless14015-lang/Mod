import React, { useEffect, useRef } from 'react';

export const AmbientBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    interface Particle {
      x: number;
      y: number;
      size: number;
      vx: number;
      vy: number;
      alpha: number;
      color: string;
    }

    const palette = ['#22D3EE', '#A855F7', '#38BDF8', '#E879F9'];
    const count = Math.min(44, Math.max(18, Math.floor(width / 38)));
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 2.2 + 1.2,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -(Math.random() * 0.28 + 0.08),
      alpha: Math.random() * 0.45 + 0.15,
      color: palette[idx % palette.length]
    }));

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (!prefersReducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
        }
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        // Square voxel-like particles honoring Minecraft theme
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }
      ctx.globalAlpha = 1;
      if (!prefersReducedMotion) {
        animId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animId) window.cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      {/* Deep cosmic midnight-blue & purple gradient */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 55% at 50% -8%, rgba(124, 58, 237, 0.26), transparent 65%), radial-gradient(ellipse 55% 45% at 88% 18%, rgba(34, 211, 238, 0.14), transparent 60%), radial-gradient(ellipse 50% 45% at 12% 24%, rgba(37, 99, 235, 0.18), transparent 62%), #050611'
        }}
      />

      {/* Subtle cyber grid */}
      <div className="onick-grid-backdrop absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_90%)]" />

      {/* Subtle voxel cosmic particles */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {/* Distant Minecraft-inspired voxel horizon silhouette */}
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 h-28 w-full opacity-35"
      >
        <defs>
          <linearGradient id="voxelHorizon" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1E3A8A" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#581C87" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#0E7490" stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <path
          d="M0 160V96H48V72H96V104H168V64H216V48H264V88H336V112H408V76H456V56H528V96H600V120H696V84H768V68H840V108H912V72H984V44H1032V84H1104V112H1176V64H1248V40H1296V88H1368V104H1440V160H0Z"
          fill="url(#voxelHorizon)"
        />
      </svg>
    </div>
  );
};
