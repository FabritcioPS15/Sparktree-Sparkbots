import React from 'react';
import { cn } from '../../utils/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
  size?: 'xs' | 'sm' | 'md';
  shape?: 'pill' | 'rounded' | 'square';
  icon?: React.ReactNode;
  dot?: boolean;
  dotColor?: string;
}

const variantStyles: Record<string, string> = {
  default: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 ring-1 ring-inset ring-slate-500/25',
  primary: 'bg-accent-500/10 text-accent-600 dark:text-accent-400 ring-1 ring-inset ring-accent-500/25',
  success: 'bg-[rgb(var(--badge-success)/0.12)] text-emerald-800 dark:text-emerald-300 ring-1 ring-inset ring-[rgb(var(--badge-success)/0.3)]',
  warning: 'bg-[rgb(var(--badge-warning)/0.14)] text-amber-900 dark:text-amber-300 ring-1 ring-inset ring-[rgb(var(--badge-warning)/0.3)]',
  danger: 'bg-[rgb(var(--badge-danger)/0.12)] text-rose-800 dark:text-rose-300 ring-1 ring-inset ring-[rgb(var(--badge-danger)/0.3)]',
  info: 'bg-[rgb(var(--badge-info)/0.12)] text-sky-800 dark:text-sky-300 ring-1 ring-inset ring-[rgb(var(--badge-info)/0.3)]',
};

const sizeStyles: Record<string, string> = {
  xs: 'px-2 py-0.5 text-xs',
  sm: 'px-2.5 py-0.5 text-xs',
  md: 'px-3 py-1 text-xs',
};

const shapeStyles: Record<string, string> = {
  pill: 'rounded-full',
  rounded: 'rounded-lg',
  square: 'rounded-md',
};

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(
  ({ className, variant = 'default', size = 'sm', shape = 'pill', icon, dot, dotColor, children, ...props }, ref) => {
    return (
      <span
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 font-semibold leading-4 whitespace-nowrap',
          sizeStyles[size],
          shapeStyles[shape],
          variantStyles[variant],
          className
        )}
        {...props}
      >
        {dot && (
          <span
            className={cn('w-1.5 h-1.5 rounded-full shrink-0', dotColor || ({ success: 'bg-[rgb(var(--badge-success))]', warning: 'bg-[rgb(var(--badge-warning))]', danger: 'bg-[rgb(var(--badge-danger))]', info: 'bg-[rgb(var(--badge-info))]', default: 'bg-slate-500', primary: 'bg-current' })[variant])}
            style={dotColor && !dotColor.startsWith('bg-') ? { backgroundColor: dotColor } : undefined}
          />
        )}
        {icon}
        {children}
      </span>
    );
  }
);

Badge.displayName = 'Badge';
