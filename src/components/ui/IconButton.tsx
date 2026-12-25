import type { ButtonHTMLAttributes } from 'react';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: 'primary' | 'quiet';
}

export function IconButton({ label, variant = 'primary', className = '', children, ...props }: IconButtonProps) {
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      title={label}
      className={`icon-button icon-button--${variant} ${className}`}
    >
      {children}
    </button>
  );
}
