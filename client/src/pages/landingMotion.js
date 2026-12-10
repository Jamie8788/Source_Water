/**
 * Landing-page motion preference.
 *
 * Accessibility: the public landing pages (/ and /login) start with ALL
 * animation OFF, so nobody gets unexpected movement, flashing or scrolling
 * effects. Visitors can switch animation on with the "Animation" button;
 * the choice is saved in this browser (localStorage `sw-landing-motion`).
 *
 * Off  → canvas scenes show one still frame (they only redraw when you hover
 *        or tap), the globe does not spin or tour, CSS animations are frozen.
 * On   → the full animated experience.
 *
 * To undo this feature, delete this file and its imports.
 */
import { useEffect, useState } from 'react'

const KEY = 'sw-landing-motion'
const EVT = 'sw-landing-motion-change'
let mem = false // fallback when localStorage is blocked (private mode etc.)

export function landingMotionOn() {
  try { return localStorage.getItem(KEY) === 'on' } catch { return mem }
}

export function setLandingMotion(on) {
  mem = !!on
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch {}
  window.dispatchEvent(new Event(EVT))
}

export function onLandingMotionChange(fn) {
  const h = () => fn(landingMotionOn())
  window.addEventListener(EVT, h)
  return () => window.removeEventListener(EVT, h)
}

export function useLandingMotion() {
  const [on, setOn] = useState(landingMotionOn)
  useEffect(() => onLandingMotionChange(setOn), [])
  return on
}

// Shared CSS: freeze every CSS animation/transition inside `.sw-still`.
// Entrance animations jump straight to their final (visible) state, and
// looping effects (blinking, glitch, floating) stop.
export const STILL_CSS = `
  .sw-still, .sw-still *, .sw-still *::before, .sw-still *::after {
    animation-duration: 0.001s !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001s !important;
    transition-delay: 0s !important;
    scroll-behavior: auto !important;
  }
`
