import { Dropdown } from './Dropdown';

interface SelectProps {
  value?: string | number;
  onChange?: (e: { target: { value: string } }) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export const Select = ({ className, options, placeholder, value, onChange, disabled }: SelectProps) => {
  return (
    <Dropdown
      value={value === undefined || value === null ? '' : String(value)}
      disabled={disabled}
      placeholder={placeholder}
      options={options}
      onChange={(v) => onChange?.({ target: { value: v } })}
      className={className}
    />
  );
};
