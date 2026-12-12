import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

const VARIANTS = {
  primary: 'btn--primary',
  secondary: 'btn--secondary',
  destructive: 'btn--destructive',
  warning: 'btn--warning',
  info: 'btn--info',
  ghost: 'btn--ghost',
  dangerGhost: 'btn--danger-ghost',
};

const SIZES = {
  sm: 'btn--sm',
  md: 'btn--md',
  icon: 'btn--icon',
};

function renderButtonContent(btn, { size, icon, loading, text, children }) {
  const iconSize = size === 'sm' ? 14 : 18;
  const iconEl = loading
    ? createIcon({ name: 'progress_activity', size: iconSize, className: 'animate-spin' })
    : icon
      ? createIcon({ name: icon, size: iconSize })
      : null;

  setChildren(btn, iconEl, text ?? children);
}

export function createButton({
  variant = 'secondary',
  size = 'md',
  icon = null,
  loading = false,
  disabled = false,
  full = false,
  className = '',
  text,
  children,
  type = 'button',
  onClick,
  title,
  ariaLabel,
  autofocus = false,
} = {}) {
  const btn = el('button', {
    type,
    disabled: Boolean(disabled || loading),
    'aria-busy': loading ? 'true' : null,
    'aria-label': ariaLabel ?? null,
    title: title ?? null,
    autofocus,
    className: cx('btn', VARIANTS[variant] ?? VARIANTS.secondary, SIZES[size] ?? SIZES.md, full && 'btn--full', className),
    onClick,
  });

  btn._btnState = { variant, size, icon, loading, disabled, full, className, text, children };
  renderButtonContent(btn, btn._btnState);
  return btn;
}

export function updateButton(btn, patch = {}) {
  if (!btn || !btn._btnState) return;
  const next = { ...btn._btnState, ...patch };
  btn._btnState = next;

  btn.className = cx(
    'btn',
    VARIANTS[next.variant] ?? VARIANTS.secondary,
    SIZES[next.size] ?? SIZES.md,
    next.full && 'btn--full',
    next.className,
  );
  btn.disabled = Boolean(next.disabled || next.loading);

  if (next.loading) {
    btn.setAttribute('aria-busy', 'true');
  } else {
    btn.removeAttribute('aria-busy');
  }

  if (patch.title !== undefined) {
    if (patch.title) btn.setAttribute('title', patch.title);
    else btn.removeAttribute('title');
  }

  renderButtonContent(btn, next);
}
