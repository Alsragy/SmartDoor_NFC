import { el, nextId } from '../../lib/dom.js';

/** Label + kontrol + pesan error/hint yang terhubung via aria-*. */
export function createFormField({ label = '', control, error = '', hint = '' } = {}) {
  const id = control.id || nextId('field');
  const messageId = `${id}-msg`;
  control.id = id;

  const msgEl = el('p', {
    id: messageId,
    className: error ? 'form-field__msg form-field__msg--error' : 'form-field__msg',
    hidden: !error && !hint,
  }, error || hint);

  const syncAria = (nextError, nextHint) => {
    if (nextError) {
      control.setAttribute('aria-invalid', 'true');
    } else {
      control.removeAttribute('aria-invalid');
    }
    if (nextError || nextHint) {
      control.setAttribute('aria-describedby', messageId);
      msgEl.hidden = false;
      msgEl.className = nextError ? 'form-field__msg form-field__msg--error' : 'form-field__msg';
      msgEl.textContent = nextError || nextHint;
    } else {
      control.removeAttribute('aria-describedby');
      msgEl.hidden = true;
      msgEl.textContent = '';
    }
  };

  syncAria(error, hint);

  const root = el(
    'div',
    { className: 'form-field' },
    el('label', { htmlFor: id, className: 'form-field__label' }, label),
    control,
    msgEl,
  );

  let currentHint = hint;
  let currentError = error;

  return {
    root,
    control,
    setError: (nextError) => {
      currentError = nextError || '';
      syncAria(currentError, currentHint);
    },
    setHint: (nextHint) => {
      currentHint = nextHint || '';
      syncAria(currentError, currentHint);
    },
  };
}
