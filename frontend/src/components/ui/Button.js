import { cx } from '../../utils/cx.js';
import { el } from './dom.js';
import { createIcon } from './Icon.js';

const VARIANT_CLASS = {
  primary: 'btn--primary',
  secondary: 'btn--secondary',
  outline: 'btn--outline',
  destructive: 'btn--destructive',
  danger: 'btn--danger',
  warning: 'btn--warning',
  info: 'btn--info',
  ghost: 'btn--ghost',
  dangerGhost: 'btn--danger-ghost',
};

const SIZE_CLASS = {
  sm: 'btn--sm',
  md: 'btn--md',
  lg: 'btn--lg',
  icon: 'btn--icon',
};

export function createButton({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  full = false,
  type = 'button',
  title,
  ariaLabel,
  className = '',
  onClick,
  children,
} = {}) {
  const iconSize = size === 'sm' ? 14 : 18;
  const iconNode = loading
    ? createIcon('progress_activity', { size: iconSize, className: 'icon-glyph--spin' })
    : icon
      ? createIcon(icon, { size: iconSize })
      : null;

  return el(
    'button',
    {
      type,
      disabled: disabled || loading,
      'aria-busy': loading ? 'true' : undefined,
      'aria-label': ariaLabel,
      title,
      className: cx(
        'btn',
        VARIANT_CLASS[variant] ?? 'btn--secondary',
        SIZE_CLASS[size] ?? 'btn--md',
        full && 'btn--full',
        loading && 'btn--loading',
        className,
      ),
      onClick,
    },
    iconNode,
    children,
  );
}
