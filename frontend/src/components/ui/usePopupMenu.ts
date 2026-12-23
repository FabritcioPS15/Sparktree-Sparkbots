import { useId, useLayoutEffect, useRef, useState } from 'react';

export function usePopupMenu(align?: 'left' | 'right') {
  const id = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!open || !trigger || !panel) return;
    const place = () => {
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(align ? 196 : Math.max(160, rect.width), window.innerWidth - 16);
      const left = align === 'right' ? rect.right - width : rect.left;
      const bounds = trigger.closest('[data-dialog-body]')?.getBoundingClientRect();
      const below = (bounds?.bottom ?? window.innerHeight) - rect.bottom - 14;
      const above = rect.top - (bounds?.top ?? 0) - 14;
      panel.style.width = width + 'px';
      const desired = Math.min(panel.scrollHeight + 2, 320);
      // At high zoom the space beside the field can be smaller than one option.
      // Float over the field itself, keeping the dialog footer available.
      const compact = bounds && Math.max(above, below) < Math.min(desired, 120);
      const up = below < desired && above > below;
      Object.assign(panel.style, {
        left: Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px',
        maxHeight: Math.max(0, Math.min(compact ? bounds.height - 4 : up ? above : below, 320)) + 'px',
        top: compact ? bounds.top + 2 + 'px' : up ? 'auto' : rect.bottom + 6 + 'px',
        bottom: !compact && up ? window.innerHeight - rect.top + 6 + 'px' : 'auto',
      });
    };
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!trigger.contains(target) && !panel.contains(target)) setOpen(false);
    };
    const keys = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if (event.key === 'Escape' || event.key === 'Tab') {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
        }
        close();
        return;
      }
      const choices = Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index = choices.findIndex(item => item === document.activeElement);
      if (event.target instanceof HTMLInputElement && event.key === 'Enter') {
        event.preventDefault();
        choices[0]?.click();
        return;
      }
      if (event.target instanceof HTMLInputElement && !event.key.startsWith('Arrow')) return;
      if (!choices.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const last = choices.length - 1;
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? last
        : event.key === 'ArrowDown' ? (index + 1) % choices.length : index <= 0 ? last : index - 1;
      choices[next].focus();
    };
    place();
    const initial = panel.querySelector<HTMLElement>('input, [aria-selected="true"]')
      || panel.querySelector<HTMLButtonElement>('button:not(:disabled)');
    initial?.focus({ preventScroll: true });
    initial?.scrollIntoView({ block: 'nearest' });
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', keys, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', keys, true);
    };
  }, [open, align]);

  return { id, open, setOpen, close, triggerRef, panelRef };
}
