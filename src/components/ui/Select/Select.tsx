import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { createState, Node as StateNode } from 'triactor';
import { Icons } from '@/components/ui/Icons';
import type { SelectOption, SelectProps } from '@/components/ui/types';
import type { SelectStateShape } from '@/types/domain-types';
import styles from './Select.module.css';

const SelectState = createState<SelectStateShape>('SelectState');

// Keep this aligned with .menu's max-height so the menu never creates avoidable scroll overflow.
const MENU_SPACE_REQUIRED = 320;

export function shouldOpenSelectMenuUp(
  triggerTop: number,
  triggerBottom: number,
  boundaryTop: number,
  boundaryBottom: number,
): boolean {
  const roomBelow = boundaryBottom - triggerBottom;
  const roomAbove = triggerTop - boundaryTop;
  return roomBelow < MENU_SPACE_REQUIRED && roomAbove > roomBelow;
}

function findVerticalMenuBoundary(element: HTMLElement): { top: number; bottom: number } {
  let ancestor = element.parentElement;
  while (ancestor) {
    const overflowY = window.getComputedStyle(ancestor).overflowY;
    if (/(auto|scroll|hidden|clip)/.test(overflowY)) {
      const rect = ancestor.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    }
    ancestor = ancestor.parentElement;
  }
  return { top: 0, bottom: window.innerHeight };
}

export default function Select({
  id,
  label,
  value,
  options = [] as SelectOption[],
  onChange,
  ariaLabel,
  disabled = false,
  tabIndex,
  className = '',
}: SelectProps) {
  return (
    <StateNode id={id || 'Select'}>
      <SelectInner
        id={id}
        label={label}
        value={value}
        options={options}
        onChange={onChange}
        ariaLabel={ariaLabel}
        disabled={disabled}
        tabIndex={tabIndex}
        className={className}
      />
    </StateNode>
  );
}

function SelectInner({
  id,
  label,
  value,
  options = [] as SelectOption[],
  onChange,
  ariaLabel,
  disabled = false,
  tabIndex,
  className = '',
}: SelectProps) {
  const selectState = SelectState.useState(null, { isOpen: false, opensUp: false });
  const { isOpen = false, opensUp = false } = selectState || {};
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const dialogMenuRoot = wrapperRef.current
    ?.closest('dialog')
    ?.querySelector<HTMLElement>('[data-select-menu-root]');
  const menuPortalTarget =
    dialogMenuRoot ?? (typeof document === 'undefined' ? null : document.body);
  const selectedOption = options.find((option) => option.value === value) || options[0];

  useEffect(() => {
    if (!isOpen || !selectState) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!wrapperRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        selectState((draft) => {
          draft.isOpen = false;
        });
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen, selectState]);

  useLayoutEffect(() => {
    if (!isOpen || !selectState || !menuPortalTarget) return undefined;

    const updateMenuPosition = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const rect = trigger.getBoundingClientRect();
      const boundary = findVerticalMenuBoundary(trigger);
      const shouldOpenUp = shouldOpenSelectMenuUp(
        rect.top,
        rect.bottom,
        boundary.top,
        boundary.bottom,
      );
      const roomAbove = Math.max(0, rect.top - boundary.top - 6);
      const roomBelow = Math.max(0, boundary.bottom - rect.bottom - 6);
      const targetRect =
        menuPortalTarget === document.body
          ? { left: 0, top: 0, bottom: window.innerHeight }
          : menuPortalTarget.getBoundingClientRect();

      menu.style.left = `${rect.left - targetRect.left}px`;
      menu.style.width = `${rect.width}px`;
      menu.style.maxHeight = `${Math.min(
        MENU_SPACE_REQUIRED,
        window.innerHeight * 0.6,
        shouldOpenUp ? roomAbove : roomBelow,
      )}px`;

      if (shouldOpenUp) {
        menu.style.top = 'auto';
        menu.style.bottom = `${targetRect.bottom - rect.top + 6}px`;
      } else {
        menu.style.bottom = 'auto';
        menu.style.top = `${rect.bottom - targetRect.top + 6}px`;
      }

      if (shouldOpenUp !== opensUp) {
        selectState((draft) => {
          draft.opensUp = shouldOpenUp;
        });
      }
    };

    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [isOpen, menuPortalTarget, opensUp, selectState]);

  const selectOption = (nextValue: string) => {
    onChange?.(nextValue);
    selectState?.((draft) => {
      draft.isOpen = false;
    });
    triggerRef.current?.focus();
  };

  return (
    <div
      className={`${styles.field} ${isOpen ? styles.fieldOpen : ''} ${className}`}
      ref={wrapperRef}
    >
      {label && (
        <span className={styles.label} id={id ? `${id}-label` : undefined}>
          {label}
        </span>
      )}
      <div className={styles.control}>
        <button
          id={id}
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={isOpen}
          aria-label={ariaLabel}
          aria-labelledby={id && label ? `${id}-label ${id}` : undefined}
          disabled={disabled}
          className={styles.trigger}
          onClick={(event) =>
            selectState?.((draft) => {
              const rect = event.currentTarget.getBoundingClientRect();
              const boundary = findVerticalMenuBoundary(event.currentTarget);
              draft.opensUp = shouldOpenSelectMenuUp(
                rect.top,
                rect.bottom,
                boundary.top,
                boundary.bottom,
              );
              draft.isOpen = !draft.isOpen;
            })
          }
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              selectState?.((draft) => {
                draft.isOpen = false;
              });
            }
          }}
          tabIndex={tabIndex}
        >
          <span className={styles.triggerText}>{selectedOption?.label}</span>
          <Icons.ChevronDown />
        </button>
        {isOpen && !disabled && menuPortalTarget
          ? createPortal(
              <div
                ref={menuRef}
                className={`${styles.menu} ${opensUp ? styles.menuAbove : ''} ${
                  dialogMenuRoot ? styles.menuInDialog : ''
                }`}
                aria-labelledby={id ? `${id}-label` : undefined}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    selectState?.((draft) => {
                      draft.isOpen = false;
                    });
                    triggerRef.current?.focus();
                  }
                }}
              >
                {options.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={option.value === value}
                    className={`${styles.option} ${option.value === value ? styles.optionSelected : ''}`}
                    onClick={() => selectOption(option.value)}
                  >
                    <span className={styles.optionHeader}>
                      <span className={styles.optionLabel}>{option.label}</span>
                      {((option.badges?.length ?? 0) > 0 || option.badge) && (
                        <span className={styles.optionBadges}>
                          {(option.badges || [option.badge]).filter(Boolean).map((badge) => (
                            <span key={badge} className={styles.optionBadge}>
                              {badge}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                    {option.description && (
                      <span className={styles.optionDescription}>{option.description}</span>
                    )}
                  </button>
                ))}
              </div>,
              menuPortalTarget,
            )
          : null}
      </div>
    </div>
  );
}
