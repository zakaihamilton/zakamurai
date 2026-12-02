import { useCallback, useEffect, useRef } from 'react';
import { createState } from 'triactor';
import type { ResizerProps } from '@/components/ui/types';
import type { ResizerStateShape } from '@/types/domain-types';
import styles from './Resizer.module.css';

const ResizerState = createState<ResizerStateShape>('ResizerState');

export default function Resizer({
  onResize,
  onResizeStart,
  onResizeEnd,
  onDoubleClick,
  value = 0,
  min = 160,
  max = 960,
  label = 'Resize pane',
  className = '',
  disabled = false,
  isCollapsed = false,
  side = 'left',
}: ResizerProps) {
  const isHiddenClass = Boolean(
    className &&
      (className.includes('hidden') ||
        className.includes('collapsed') ||
        className.includes('disabled')),
  );
  const isDisabled = disabled || isCollapsed || isHiddenClass;
  const resizerRef = useRef<HTMLDivElement>(null);
  const resizerState = ResizerState.useState(null, { isResizing: false });
  const { isResizing = false } = resizerState || {};

  const startResizing = useCallback(() => {
    if (isDisabled) return;
    resizerState?.((draft) => {
      draft.isResizing = true;
    });
    onResizeStart?.();
  }, [isDisabled, onResizeStart, resizerState]);

  const stopResizing = useCallback(() => {
    resizerState?.((draft) => {
      draft.isResizing = false;
    });
    onResizeEnd?.();
  }, [onResizeEnd, resizerState]);

  const resize = useCallback(
    (e: MouseEvent | TouchEvent) => {
      if (isResizing && !isDisabled) {
        const clientX = 'clientX' in e ? e.clientX : (e as TouchEvent).touches?.[0]?.clientX;
        if (clientX !== undefined) {
          const newWidth = side === 'right' ? window.innerWidth - clientX : clientX;
          onResize(newWidth);
        }
      }
    },
    [isDisabled, isResizing, onResize, side],
  );

  useEffect(() => {
    const el = resizerRef.current;
    if (!el || isDisabled) return undefined;

    const handleMouseDown = (event: MouseEvent) => {
      if (event.detail < 2) {
        startResizing();
      }
    };

    const handleTouchStart = () => {
      startResizing();
    };

    const handleDoubleClick = () => {
      onDoubleClick?.();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const step = event.shiftKey ? 48 : 16;
      let nextValue: number | undefined;
      if (event.key === 'ArrowLeft') {
        nextValue = side === 'right' ? Math.min(max, value + step) : Math.max(min, value - step);
      }
      if (event.key === 'ArrowRight') {
        nextValue = side === 'right' ? Math.max(min, value - step) : Math.min(max, value + step);
      }
      if (event.key === 'Home') nextValue = min;
      if (event.key === 'End') nextValue = max;
      if (nextValue !== undefined) {
        event.preventDefault();
        onResize(nextValue);
      }
    };

    el.addEventListener('mousedown', handleMouseDown);
    el.addEventListener('touchstart', handleTouchStart);
    el.addEventListener('dblclick', handleDoubleClick);
    el.addEventListener('keydown', handleKeyDown);
    return () => {
      el.removeEventListener('mousedown', handleMouseDown);
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('dblclick', handleDoubleClick);
      el.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDisabled, max, min, onDoubleClick, onResize, side, startResizing, value]);

  useEffect(() => {
    if (isResizing && !isDisabled) {
      window.addEventListener('mousemove', resize);
      window.addEventListener('mouseup', stopResizing);
      window.addEventListener('touchmove', resize, { passive: false });
      window.addEventListener('touchend', stopResizing);
    } else {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
      window.removeEventListener('touchmove', resize);
      window.removeEventListener('touchend', stopResizing);
    }

    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
      window.removeEventListener('touchmove', resize);
      window.removeEventListener('touchend', stopResizing);
    };
  }, [isDisabled, isResizing, resize, stopResizing]);

  const combinedClassName = [
    styles.resizer,
    isResizing && !isDisabled ? styles.resizing : '',
    isDisabled ? styles.collapsed : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={resizerRef}
      className={combinedClassName}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      tabIndex={isDisabled ? -1 : 0}
      aria-disabled={isDisabled ? true : undefined}
      data-resizer="true"
    />
  );
}
