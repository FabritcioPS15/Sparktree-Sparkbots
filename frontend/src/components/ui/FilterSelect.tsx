import type { ComponentType } from 'react';
import { Dropdown } from './Dropdown';

export interface FilterOption {
  value: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
}

export interface FilterSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  className?: string;
  onPageReset?: () => void;
}

export const FilterSelect = ({ value, onChange, options, className, onPageReset }: FilterSelectProps) => {
  return (
    <div className="inline-block min-w-[160px]">
      <Dropdown
        value={value}
        onChange={(v) => {
          onChange(v);
          onPageReset?.();
        }}
        options={options}
        className={className}
      />
    </div>
  );
};
