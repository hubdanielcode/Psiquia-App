"use client";

import * as React from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export const MOTION_EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

interface FadeInViewProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}

export function FadeInView({ children, className, delay = 0, y = 10 }: FadeInViewProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReduced ? 0 : y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{
        duration: prefersReduced ? 0.15 : 0.28,
        delay: prefersReduced ? 0 : delay,
        ease: MOTION_EASE_OUT,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerGroupProps {
  children: React.ReactNode;
  className?: string;
  staggerMs?: number;
}

export function StaggerGroup({ children, className, staggerMs = 65 }: StaggerGroupProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.12 }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: prefersReduced ? 0 : staggerMs / 1000,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps {
  children: React.ReactNode;
  className?: string;
}

export function StaggerItem({ children, className }: StaggerItemProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: prefersReduced ? 0 : 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: {
            duration: prefersReduced ? 0.15 : 0.26,
            ease: MOTION_EASE_OUT,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Discreet, deeply blurred ambient mesh gradient — ONLY for marketing surfaces.
 * Never mount inside /dashboard. Movement is disabled under prefers-reduced-motion.
 */
export function AnimatedMeshBackground({ variant = "light", className }: { variant?: "light" | "dark"; className?: string }) {
  if (variant === "dark") {
    return (
      <div
        aria-hidden
        className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
      >
        <div
          className="animate-mesh-a absolute -top-1/2 -left-1/4 h-[140%] w-[75%] rounded-full opacity-55 blur-[110px]"
          style={{
            background: "radial-gradient(ellipse at center, rgba(122, 0, 170, 0.55) 0%, rgba(122, 0, 170, 0) 70%)",
          }}
        />
        <div
          className="animate-mesh-b absolute -bottom-1/2 -right-1/4 h-[140%] w-[70%] rounded-full opacity-40 blur-[120px]"
          style={{
            background: "radial-gradient(ellipse at center, rgba(13, 148, 136, 0.42) 0%, rgba(13, 148, 136, 0) 70%)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}
    >
      <div
        className="animate-mesh-a absolute -top-40 right-[-10%] h-120 w-155 opacity-60 blur-[115px]"
        style={{
          background: "radial-gradient(ellipse at center, rgba(122, 0, 170, 0.12) 0%, rgba(122, 0, 170, 0) 70%)",
        }}
      />
      <div
        className="animate-mesh-b absolute -bottom-32 left-[-8%] h-105 w-135 opacity-60 blur-[115px]"
        style={{
          background: "radial-gradient(ellipse at center, rgba(13, 148, 136, 0.10) 0%, rgba(13, 148, 136, 0) 70%)",
        }}
      />
    </div>
  );
}

/**
 * Smooth numeric price transition for Monthly/Annual toggle.
 */
export function AnimatedPriceValue({ value, className }: { value: string; className?: string }) {
  const prefersReduced = useReducedMotion();

  return (
    <span className={cn("inline-flex overflow-hidden", className)}>
      <AnimatePresence
        mode="wait"
        initial={false}
      >
        <motion.span
          key={value}
          initial={{ opacity: 0, y: prefersReduced ? 0 : 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: prefersReduced ? 0 : -6 }}
          transition={{ duration: 0.18, ease: MOTION_EASE_OUT }}
          className="inline-block tabular-nums"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
