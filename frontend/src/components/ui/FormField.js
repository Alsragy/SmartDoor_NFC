import { el, nextUid } from './dom.js';

/** Label + kontrol + pesan error/hint yang terhubung via aria-*. */
export function createFormField({ label, control, error = '', hint = '' } = {}) {
  const id = control.id || nextUid('field');
  const messageId = `${id}-msg`;
  control.id = id;

  const msgEl = el('p', { id: messageId, hidden: true });
  const wrapper = el(
    'div',
    { className: 'form-field' },
    el('label', { htmlFor: id, className: 'form-field__label' }, label),
    control,
    msgEl,
  );

  const setError = (nextError) => {
    const text = nextError || '';
    if (text) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', messageId);
      msgEl.className = 'form-field__error';
      msgEl.textContent = text;
      msgEl.hidden = false;
    } else if (hint) {
      control.removeAttribute('aria-invalid');
      control.setAttribute('aria-describedby', messageId);
      msgEl.className = 'form-field__hint';
      msgEl.textContent = hint;
      msgEl.hidden = false;
    } else {
      control.removeAttribute('aria-invalid');
      control.removeAttribute('aria-describedby');
      msgEl.textContent = '';
      msgEl.hidden = true;
    }
  };

  setError(error);

  return { element: wrapper, control, setError };
}
