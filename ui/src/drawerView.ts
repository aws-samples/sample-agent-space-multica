// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// 0.5.4: the task drawer's "full screen": the drawer spreads over the whole app page by CSS only (never the browser's
// Fullscreen API, which a host iframe may not allow). Page memory only: closing the drawer brings back the half view.
// Pure logic here, so it is tested without a browser; Shared.tsx's Drawer renders it.

/** What Esc does in a drawer: something on top (a dialog, the deploy wizard, an open lane-chart detail) takes it first;
 *  then full screen is left; only then is the drawer closed. */
export type EscapeStep = 'not_mine' | 'exit_full' | 'close'
export function escapeStep(full: boolean, somethingOnTop: boolean): EscapeStep {
  if (somethingOnTop) return 'not_mine'
  return full ? 'exit_full' : 'close'
}

/** The button's words and state: aria-pressed says whether full screen is on, the label what a press does. */
export function fullscreenButton(text: { fullscreen: string; exitFullscreen: string }, full: boolean): { label: string; pressed: boolean } {
  return { label: full ? text.exitFullscreen : text.fullscreen, pressed: full }
}

/** Where scrolled boxes stand, to put them back after the drawer changes width (the lane chart's own scroller and the
 *  drawer body). Switching to full screen keeps the half view's positions; coming back restores them, so a toggle never
 *  moves what you were looking at. The selected node is kept by the drawer re-rendering the same children (no remount). */
export interface Scrolled { scrollLeft: number; scrollTop: number }
export const scrollSnapshot = <T extends Scrolled>(boxes: readonly T[]): Array<[T, number, number]> =>
  boxes.map((box) => [box, box.scrollLeft, box.scrollTop])
export function restoreScroll<T extends Scrolled>(snapshot: ReadonlyArray<[T, number, number]>): void {
  for (const [box, left, top] of snapshot) { box.scrollLeft = left; box.scrollTop = top }
}
