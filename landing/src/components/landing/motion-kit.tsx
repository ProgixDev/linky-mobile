'use client';

import { useRef, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';

/**
 * Petites briques d'animation partagées par la landing (refonte 2026-12-30).
 * Toutes respectent « réduire les animations » : le contenu apparaît alors
 * directement, sans mouvement.
 */

/** Apparition au défilement : monte, se dé-floute, une seule fois. */
export function Reveal({
  children,
  delay = 0,
  y = 28,
  className,
  as = 'div',
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  as?: 'div' | 'li' | 'article' | 'section';
}) {
  const reduce = useReducedMotion();
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={reduce ? false : { opacity: 0, y, filter: 'blur(8px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '0px 0px -12% 0px' }}
      transition={{ duration: 0.8, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Comp>
  );
}

/**
 * Carte 3D : s'incline vers la souris, avec un halo lumineux qui la suit.
 * Au doigt (écran tactile), elle reste à plat — pas de faux mouvement.
 */
export function Tilt({
  children,
  className = '',
  max = 9,
  glare = true,
  glareColor = 'rgba(255,255,255,0.22)',
}: {
  children: ReactNode;
  className?: string;
  max?: number;
  glare?: boolean;
  glareColor?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const sx = useSpring(px, { stiffness: 160, damping: 18, mass: 0.4 });
  const sy = useSpring(py, { stiffness: 160, damping: 18, mass: 0.4 });
  const rotateY = useTransform(sx, [0, 1], [-max, max]);
  const rotateX = useTransform(sy, [0, 1], [max, -max]);
  const gx = useTransform(sx, (v) => `${v * 100}%`);
  const gy = useTransform(sy, (v) => `${v * 100}%`);
  const glareBg = useMotionTemplate`radial-gradient(420px circle at ${gx} ${gy}, ${glareColor}, transparent 60%)`;

  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse' || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width);
    py.set((e.clientY - r.top) / r.height);
  };
  const onLeave = () => {
    px.set(0.5);
    py.set(0.5);
  };

  return (
    <div className="perspective h-full">
      <motion.div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        style={reduce ? undefined : { rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className={`group/tilt relative h-full will-change-transform ${className}`}
      >
        {children}
        {glare && !reduce && (
          <motion.div
            aria-hidden
            style={{ background: glareBg }}
            className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/tilt:opacity-100"
          />
        )}
      </motion.div>
    </div>
  );
}

/** Étiquette de section, avec le petit nœud Linky. */
export function Eyebrow({
  children,
  tone = 'light',
}: {
  children: ReactNode;
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] ring-1 ${
        dark
          ? 'bg-white/[0.06] text-[#e8a53d] ring-white/10'
          : 'bg-white/70 text-[#0A5240] ring-[#0e6e55]/15 backdrop-blur'
      }`}
    >
      <KnotGlyph className="h-3 w-[22px]" />
      {children}
    </div>
  );
}

/** Le logo en 2D, en trait : sert de puce et de séparateur. */
export function KnotGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 44 24" className={className} aria-hidden fill="none">
      <path
        d="M22 12c-3.2-3.6-6-7-10.2-7C7.6 5 4 8.1 4 12s3.6 7 7.8 7c2.4 0 4.4-1.3 6.2-3"
        stroke="#0e6e55"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M22 12c3.2 3.6 6 7 10.2 7 4.2 0 7.8-3.1 7.8-7s-3.6-7-7.8-7c-2.4 0-4.4 1.3-6.2 3"
        stroke="#e8a53d"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
