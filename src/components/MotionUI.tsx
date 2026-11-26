import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import React, { useEffect, useRef, useState } from 'react';

interface TiltCard3DProps {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  lift?: number;
  onClick?: () => void;
}

export const TiltCard3D: React.FC<TiltCard3DProps> = ({
  children,
  className = '',
  maxTilt = 4.5,
  lift = -4,
  onClick,
}) => {
  const prefersReduced = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const [canHover, setCanHover] = useState(false);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const spotX = useMotionValue(50);
  const spotY = useMotionValue(50);

  const springCfg = { stiffness: 280, damping: 24, mass: 0.55 };
  const rotateX = useSpring(useTransform(mouseY, [-0.5, 0.5], [maxTilt, -maxTilt]), springCfg);
  const rotateY = useSpring(useTransform(mouseX, [-0.5, 0.5], [-maxTilt, maxTilt]), springCfg);
  const shineOpacity = useSpring(0, { stiffness: 240, damping: 26 });
  const sheenBackground = useMotionTemplate`radial-gradient(280px circle at ${spotX}% ${spotY}%, rgba(255, 255, 255, 0.28), rgba(255, 200, 87, 0.08) 45%, transparent 75%)`;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    setCanHover(finePointer.matches);
    const handler = (e: MediaQueryListEvent) => setCanHover(e.matches);
    finePointer.addEventListener('change', handler);
    return () => finePointer.removeEventListener('change', handler);
  }, []);

  const interactive3D = canHover && !prefersReduced;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive3D || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const pctX = (e.clientX - rect.left) / rect.width;
    const pctY = (e.clientY - rect.top) / rect.height;
    mouseX.set(pctX - 0.5);
    mouseY.set(pctY - 0.5);
    spotX.set(pctX * 100);
    spotY.set(pctY * 100);
    shineOpacity.set(1);
  };

  const handlePointerLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
    shineOpacity.set(0);
  };

  return (
    <div style={{ perspective: '950px' }} className="h-full">
      <motion.div
        ref={cardRef}
        onClick={onClick}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        whileHover={interactive3D ? { y: lift, scale: 1.015 } : undefined}
        whileTap={!prefersReduced && onClick ? { scale: 0.985 } : undefined}
        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
        style={
          interactive3D
            ? {
                rotateX,
                rotateY,
                transformStyle: 'preserve-3d',
              }
            : undefined
        }
        className={`relative h-full will-change-transform ${className}`}
      >
        {interactive3D && (
          <motion.div
            aria-hidden="true"
            style={{ opacity: shineOpacity, background: sheenBackground }}
            className="pointer-events-none absolute inset-0 rounded-[inherit] z-10"
          />
        )}
        {children}
      </motion.div>
    </div>
  );
};

interface MotionRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
}

export const MotionReveal: React.FC<MotionRevealProps> = ({
  children,
  className = '',
  delay = 0,
  yOffset = 12,
}) => {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.28,
        delay,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface AnimatedProgressFillProps {
  percent: number;
  color?: string;
  className?: string;
}

export const AnimatedProgressFill: React.FC<AnimatedProgressFillProps> = ({
  percent,
  color = '#5146E5',
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <motion.div
      initial={prefersReduced ? false : { scaleX: 0 }}
      animate={{ scaleX: clamped / 100 }}
      transition={
        prefersReduced
          ? { duration: 0 }
          : { type: 'spring', stiffness: 180, damping: 24, mass: 0.8 }
      }
      style={{
        transformOrigin: 'left center',
        backgroundColor: color,
      }}
      className={`h-full w-full rounded-full ${className}`}
    />
  );
};
