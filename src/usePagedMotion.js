import { useCallback, useLayoutEffect, useRef, useState } from 'react';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const WHEEL_GAP_MS = 110;
const DRAG_SLOP_PX = 6;

export default function usePagedMotion(viewport, { axis, count, initial = 0, mouseDrag = false }) {
  const horizontal = axis === 'x';
  const coordinate = horizontal ? 'clientX' : 'clientY';
  const crossCoordinate = horizontal ? 'clientY' : 'clientX';
  const scrollOffset = horizontal ? 'scrollLeft' : 'scrollTop';
  const pageOffset = horizontal ? 'offsetLeft' : 'offsetTop';
  const dimension = horizontal ? 'clientWidth' : 'clientHeight';
  const [page, setPage] = useState(initial);
  const position = useRef(initial);
  const last = useRef(Math.max(0, count - 1));
  const frame = useRef(0);
  const drag = useRef(null);

  const goTo = useCallback((requested, animate = true) => {
    const element = viewport.current;
    if (!element) return;
    cancelAnimationFrame(frame.current);
    const index = clamp(requested, 0, last.current);
    position.current = index;
    setPage(index);
    const from = element[scrollOffset];
    const size = element[dimension];
    // The viewport's integer dimensions lose fractional pixels on every page.
    const to = element.children[index]?.[pageOffset] ?? 0;
    if (!animate || Math.abs(to - from) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element[scrollOffset] = to;
      return;
    }
    const start = performance.now();
    const duration = 90 + 90 * Math.min(1, Math.abs(to - from) / size);
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      element[scrollOffset] = from + (to - from) * (1 - (1 - t) ** 3);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [dimension, pageOffset, scrollOffset, viewport]);

  useLayoutEffect(() => {
    last.current = Math.max(0, count - 1);
    goTo(position.current, false);
  }, [count, goTo]);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const resize = new ResizeObserver(() => goTo(position.current, false));
    resize.observe(element);

    // Wheel events have no gesture-end signal, so an idle gap separates bursts.
    let latest = -Infinity;
    let direction = 0;
    let advanced = false;
    let distance = 0;
    function wheel(event) {
      if (event.ctrlKey) return;
      const shifted = event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX);
      const primary = horizontal ? (shifted ? event.deltaY : event.deltaX) : (shifted ? 0 : event.deltaY);
      const other = horizontal ? (shifted ? event.deltaX : event.deltaY) : event.deltaX;
      if (Math.abs(primary) <= Math.abs(other) || (horizontal && last.current === 0)) return;
      event.preventDefault();
      if (horizontal) event.stopPropagation();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element[dimension] : 1;
      const delta = primary * unit;
      const nextDirection = Math.sign(delta);
      if (event.timeStamp - latest > WHEEL_GAP_MS || (advanced && nextDirection !== direction && Math.abs(delta) >= 24)) {
        distance = 0;
        advanced = false;
      }
      latest = event.timeStamp;
      if (advanced) return;
      distance += delta;
      if (Math.abs(distance) < 6) return;
      advanced = true;
      direction = Math.sign(distance);
      goTo(position.current + direction);
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', wheel);
      resize.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [dimension, goTo, horizontal, viewport]);

  function onPointerDown(event) {
    if (!event.isPrimary || last.current === 0 || (event.pointerType === 'mouse' && (!mouseDrag || event.button !== 0))) return;
    const control = event.target.closest('button, a, input, select, textarea');
    if (control && !control.hasAttribute('data-page-drag')) return;
    drag.current = {
      id: event.pointerId,
      start: event[coordinate],
      cross: event[crossCoordinate],
      page: position.current,
      claimed: false,
    };
  }

  function onPointerMove(event) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const distance = current.start - event[coordinate];
    const cross = Math.abs(current.cross - event[crossCoordinate]);
    if (!current.claimed) {
      if (Math.max(Math.abs(distance), cross) < DRAG_SLOP_PX) return;
      if (Math.abs(distance) <= cross) {
        drag.current = null;
        return;
      }
      current.claimed = true;
      cancelAnimationFrame(frame.current);
      current.origin = event.currentTarget[scrollOffset];
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const element = event.currentTarget;
    const previous = element.children[Math.max(0, current.page - 1)]?.[pageOffset] ?? 0;
    const next = element.children[Math.min(last.current, current.page + 1)]?.[pageOffset] ?? previous;
    element[scrollOffset] = clamp(current.origin + distance, previous, next);
  }

  function endDrag(event, cancel = false) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (!current.claimed) return;
    const distance = current.start - event[coordinate];
    const threshold = clamp(event.currentTarget[dimension] * .15, 22, 54);
    goTo(current.page + (!cancel && Math.abs(distance) >= threshold ? Math.sign(distance) : 0));
  }

  return {
    page,
    goTo,
    move: (offset) => goTo(position.current + offset),
    dragHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: (event) => endDrag(event, true),
      onLostPointerCapture: (event) => { if (event.target === event.currentTarget) endDrag(event, true); },
    },
  };
}
