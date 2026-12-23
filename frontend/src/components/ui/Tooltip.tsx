import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { getPortalContainer } from '../../utils/themePortal';

interface TooltipProps {
  content: string;
  children: React.ReactNode;
  delay?: number;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

export const Tooltip = ({ content, children, delay = 500, placement = 'top', className = '' }: TooltipProps) => {
  const [isVisible, setIsVisible] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tooltipWidth = 200; // Ancho estimado del tooltip
    const tooltipHeight = 40; // Altura estimada del tooltip

    let top = 0;
    let left = 0;

    switch (placement) {
      case 'top':
        top = rect.top - tooltipHeight - 8;
        left = rect.left + rect.width / 2 - tooltipWidth / 2;
        break;
      case 'bottom':
        top = rect.bottom + 8;
        left = rect.left + rect.width / 2 - tooltipWidth / 2;
        break;
      case 'left':
        top = rect.top + rect.height / 2 - tooltipHeight / 2;
        left = rect.left - tooltipWidth - 8;
        break;
      case 'right':
        top = rect.top + rect.height / 2 - tooltipHeight / 2;
        left = rect.right + 8;
        break;
    }

    // Asegurar que el tooltip no se salga de la pantalla
    if (left < 10) left = 10;
    if (left + tooltipWidth > window.innerWidth - 10) left = window.innerWidth - tooltipWidth - 10;
    if (top < 10) top = 10;
    if (top + tooltipHeight > window.innerHeight - 10) top = window.innerHeight - tooltipHeight - 10;

    setPosition({ top, left });
  };

  const handleMouseEnter = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      updatePosition();
      setIsVisible(true);
    }, delay);
  };

  const handleMouseLeave = () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setIsVisible(false);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={handleMouseEnter}
        onFocus={handleMouseEnter}
        onBlur={handleMouseLeave}
        onKeyDown={event => { if (event.key === 'Escape') handleMouseLeave(); }}
        onMouseLeave={handleMouseLeave}
        className={className}
      >
        {children}
      </div>

      {isVisible && createPortal(
        <div
          role="tooltip"
          style={{ position: 'fixed', top: position.top, left: position.left, zIndex: 'var(--z-dropdown)', pointerEvents: 'none' }}
          className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium px-3 py-2 rounded-lg shadow-xl shadow-black/20 max-w-xs whitespace-normal break-words animate-in fade-in duration-200"
        >
          {content}
        </div>,
        getPortalContainer(triggerRef.current)
      )}
    </>
  );
};
