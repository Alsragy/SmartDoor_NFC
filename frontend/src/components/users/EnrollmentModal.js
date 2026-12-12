import { ENROLLMENT_TIMEOUT_SECONDS, ROLES, ROLE_VALUES } from '../../config/constants.js';
import { isoDateFromNow } from '../../utils/format.js';
import {
  sanitizeDate,
  sanitizeEnum,
  sanitizeName,
  sanitizePhone,
  validateEnrollmentForm,
} from '../../utils/sanitize.js';
import { createButton } from '../ui/Button.js';
import { createDetailList } from '../ui/DetailList.js';
import { el, setChildren } from '../ui/dom.js';
import { createFormField } from '../ui/FormField.js';
import { createHashText } from '../ui/HashText.js';
import { createIcon } from '../ui/Icon.js';
import { openModal } from '../ui/Modal.js';
import { createSegmentedControl } from '../ui/SegmentedControl.js';
import { createCountdownRing } from './CountdownRing.js';

const ROLE_OPTIONS = ROLE_VALUES.map((value) => ({ value, label: ROLES[value].label }));

/**
 * Alur pendaftaran kartu NFC di `#modal-root`:
 * form -> waiting (hitung mundur 30 dtk menunggu ESP32) -> registering -> success
 * dengan cabang timeout / error yang bisa diulang.
 * Input form tetap persisten dan kebal terhadap tick dataSource di latar belakang.
 */
export function openEnrollmentModal({ dataSource, notify, modalRoot, onClose } = {}) {
  let step = 'form';
  let form = { name: '', phone: '', roomId: '', role: 'resident', validUntil: isoDateFromNow(180) };
  let result = null;
  let failure = '';
  let abortController = null;
  let countdownTimer = null;

  // Referensi elemen step 'form' untuk update selektif tanpa merusak fokus input
  let formRefs = null;
  const contentContainer = el('div');

  const modal = openModal({
    modalRoot,
    title: 'Daftarkan Kartu NFC Baru',
    icon: 'add_card',
    iconTone: 'success',
    size: 'lg',
    dismissible: true,
    body: contentContainer,
    onClose: () => {
      cleanupSession();
      unsubscribe?.();
      onClose?.();
    },
  });

  function cleanupSession() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    abortController?.abort();
    abortController = null;
  }

  const quotaFor = (roomId, role) => dataSource.getQuota(roomId, role);
  const isRoomFull = (roomId, role) => {
    const { used, limit } = quotaFor(roomId, role);
    return used >= limit;
  };

  function cleanPayload() {
    const { roomIds } = dataSource.getState();
    return {
      name: sanitizeName(form.name),
      phone: sanitizePhone(form.phone),
      roomId: sanitizeEnum(form.roomId, roomIds),
      role: sanitizeEnum(form.role, ROLE_VALUES, 'resident'),
      validUntil: sanitizeDate(form.validUntil),
    };
  }

  function updateRoomOptions(selectEl, roomIds, role) {
    const currentValue = form.roomId;
    setChildren(
      selectEl,
      el('option', { value: '' }, 'Pilih kamar'),
      roomIds.map((roomId) => {
        const { used, limit } = quotaFor(roomId, role);
        const full = used >= limit;
        return el(
          'option',
          { value: roomId, disabled: full },
          `Kamar ${roomId} • ${ROLES[role].label} ${used}/${limit}${full ? ' (penuh)' : ''}`,
        );
      }),
    );
    selectEl.value = roomIds.includes(currentValue) ? currentValue : '';
  }

  function syncFormMetaFromState(state) {
    if (step !== 'form' || !formRefs) return;
    formRefs.offlineAlert.hidden = state.internetOnline;
    formRefs.submitBtn.disabled = !state.internetOnline;
    updateRoomOptions(formRefs.roomSelect, state.roomIds, form.role);
  }

  function renderFormStep() {
    step = 'form';
    modal.setDismissible(true);
    const state = dataSource.getState();

    const offlineAlert = el(
      'p',
      { role: 'alert', className: 'enrollment-modal__alert', hidden: state.internetOnline },
      createIcon('cloud_off', { size: 16 }),
      'Internet OFF: kartu tidak dapat dicatat ke smart contract sampai koneksi pulih.',
    );

    const nameInput = el('input', {
      type: 'text',
      value: form.name,
      maxLength: 60,
      autoComplete: 'off',
      placeholder: 'Contoh: Budi Santoso',
      className: 'field',
    });

    const phoneInput = el('input', {
      type: 'tel',
      inputmode: 'tel',
      value: form.phone,
      maxLength: 20,
      autoComplete: 'off',
      placeholder: '+62 812-3456-7890',
      className: 'field field--mono',
    });

    const roomSelect = el('select', { className: 'field' });
    updateRoomOptions(roomSelect, state.roomIds, form.role);

    const validUntilInput = el('input', {
      type: 'date',
      value: form.validUntil,
      min: isoDateFromNow(1),
      max: isoDateFromNow(730),
      className: 'field field--mono',
    });

    const nameField = createFormField({ label: 'Nama lengkap', control: nameInput });
    const phoneField = createFormField({ label: 'Nomor telepon', control: phoneInput });
    const roomField = createFormField({ label: 'Kamar / node pintu', control: roomSelect });
    const validUntilField = createFormField({ label: 'Masa berlaku hingga', control: validUntilInput });

    nameInput.addEventListener('input', () => {
      const cleaned = sanitizeName(nameInput.value, { trim: false });
      if (cleaned !== nameInput.value) {
        const pos = nameInput.selectionStart ?? cleaned.length;
        nameInput.value = cleaned;
        try {
          nameInput.setSelectionRange(Math.min(pos, cleaned.length), Math.min(pos, cleaned.length));
        } catch {
          // ignore
        }
      }
      form.name = cleaned;
      nameField.setError('');
    });

    phoneInput.addEventListener('input', () => {
      const cleaned = sanitizePhone(phoneInput.value, { trim: false });
      if (cleaned !== phoneInput.value) {
        const pos = phoneInput.selectionStart ?? cleaned.length;
        phoneInput.value = cleaned;
        try {
          phoneInput.setSelectionRange(Math.min(pos, cleaned.length), Math.min(pos, cleaned.length));
        } catch {
          // ignore
        }
      }
      form.phone = cleaned;
      phoneField.setError('');
    });

    roomSelect.addEventListener('change', () => {
      const { roomIds } = dataSource.getState();
      form.roomId = sanitizeEnum(roomSelect.value, roomIds);
      roomField.setError('');
    });

    validUntilInput.addEventListener('change', () => {
      form.validUntil = sanitizeDate(validUntilInput.value);
      validUntilField.setError('');
    });

    const roleControl = createSegmentedControl({
      label: 'Tipe kredensial',
      options: ROLE_OPTIONS,
      value: form.role,
      onChange: (value) => {
        form.role = sanitizeEnum(value, ROLE_VALUES, 'resident');
        updateRoomOptions(roomSelect, dataSource.getState().roomIds, form.role);
        roomField.setError('');
      },
    });

    const cancelBtn = createButton({
      variant: 'secondary',
      onClick: () => modal.close(),
      children: 'Batal',
    });

    const submitBtn = createButton({
      type: 'submit',
      variant: 'primary',
      icon: 'contactless',
      disabled: !state.internetOnline,
      children: 'Tambah Kartu',
    });

    const formEl = el(
      'form',
      {
        novalidate: true,
        className: 'enrollment-modal__form',
        onSubmit: (event) => {
          event.preventDefault();
          const currentState = dataSource.getState();
          const payload = cleanPayload();
          const nextErrors = validateEnrollmentForm(payload, {
            roomIds: currentState.roomIds,
            roleValues: ROLE_VALUES,
          });
          if (payload.roomId && isRoomFull(payload.roomId, payload.role)) {
            const { used, limit } = quotaFor(payload.roomId, payload.role);
            nextErrors.roomId = `Kuota ${ROLES[payload.role].label} kamar ini penuh (${used}/${limit}).`;
          }

          form = payload;
          nameInput.value = payload.name;
          phoneInput.value = payload.phone;
          roomSelect.value = payload.roomId;
          validUntilInput.value = payload.validUntil;

          nameField.setError(nextErrors.name ?? '');
          phoneField.setError(nextErrors.phone ?? '');
          roomField.setError(nextErrors.roomId ?? '');
          validUntilField.setError(nextErrors.validUntil ?? '');

          if (Object.keys(nextErrors).length === 0) {
            startWaiting(payload);
          }
        },
      },
      offlineAlert,
      el('div', { className: 'form-grid-2' }, nameField.element, phoneField.element),
      el(
        'div',
        { className: 'enrollment-modal__role-group' },
        el('span', { className: 'form-field__label' }, 'Tipe kredensial'),
        roleControl.element,
        el('p', { className: 'form-field__hint' }, 'Batas per pintu: 1 Penghuni dan 2 Admin Pengelola.'),
      ),
      el('div', { className: 'form-grid-2' }, roomField.element, validUntilField.element),
      el('div', { className: 'form-actions' }, cancelBtn, submitBtn),
    );

    formRefs = { offlineAlert, submitBtn, roomSelect };
    setChildren(contentContainer, formEl);
    nameInput.focus();
  }

  async function startWaiting(payload) {
    cleanupSession();
    formRefs = null;
    step = 'waiting';
    failure = '';
    modal.setDismissible(true);

    const controller = new AbortController();
    abortController = controller;

    const ring = createCountdownRing({
      remaining: ENROLLMENT_TIMEOUT_SECONDS,
      total: ENROLLMENT_TIMEOUT_SECONDS,
    });

    const deadline = Date.now() + ENROLLMENT_TIMEOUT_SECONDS * 1000;
    countdownTimer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      ring.update(left);
      if (left === 0 && countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
    }, 250);

    setChildren(
      contentContainer,
      el(
        'div',
        { className: 'enrollment-modal__center' },
        ring.element,
        el(
          'div',
          null,
          el(
            'p',
            { className: 'enrollment-modal__title' },
            createIcon('contactless', { size: 20, className: 'icon-glyph--pulse text-secondary' }),
            'Menunggu kartu ditempel pada reader...',
          ),
          el(
            'p',
            { className: 'enrollment-modal__desc' },
            'Letakkan kartu MIFARE pada reader USB ESP32 (COM4). Kartu untuk ',
            el('strong', { className: 'text-white' }, payload.name),
            ', Kamar ',
            el('span', { className: 'font-mono text-secondary' }, payload.roomId),
            '.',
          ),
        ),
        el(
          'div',
          { className: 'enrollment-modal__actions' },
          createButton({
            variant: 'secondary',
            onClick: () => {
              cleanupSession();
              renderFormStep();
            },
            children: 'Batalkan',
          }),
          dataSource.capabilities?.simulation &&
            createButton({
              variant: 'primary',
              icon: 'touch_app',
              onClick: () => dataSource.simulateCardTap(),
              children: 'Simulasikan Tap Sukses',
            }),
        ),
      ),
    );

    try {
      const { uid } = await dataSource.waitForCardTap({
        timeoutMs: ENROLLMENT_TIMEOUT_SECONDS * 1000,
        signal: controller.signal,
      });
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      renderRegisteringStep();
      const credential = await dataSource.registerCredential(payload, uid);
      result = credential;
      renderSuccessStep();
      notify({
        tone: 'success',
        title: 'Kartu NFC terdaftar',
        message: `${credential.name} • Kamar ${credential.roomId}`,
      });
    } catch (error) {
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      if (error.code === 'ABORTED') return;
      failure = error.message;
      renderFailureStep(error.code === 'TIMEOUT' ? 'timeout' : 'error');
    }
  }

  function renderRegisteringStep() {
    step = 'registering';
    modal.setDismissible(false);
    setChildren(
      contentContainer,
      el(
        'div',
        { className: 'enrollment-modal__center enrollment-modal__center--lg' },
        createIcon('progress_activity', { size: 40, className: 'icon-glyph--spin text-secondary' }),
        el('p', { className: 'enrollment-modal__title' }, 'Kartu terbaca. Menulis kredensial ke smart contract...'),
        el('p', { className: 'enrollment-modal__desc' }, 'Hash UID SHA-256 dikirim ke Polygon L2. Jangan tutup jendela ini.'),
      ),
    );
  }

  function renderSuccessStep() {
    step = 'success';
    modal.setDismissible(true);
    setChildren(
      contentContainer,
      el(
        'div',
        { className: 'enrollment-modal__success' },
        el(
          'div',
          { className: 'enrollment-modal__success-banner' },
          createIcon('verified', { size: 28, filled: true, className: 'text-primary' }),
          el(
            'div',
            null,
            el('p', { className: 'enrollment-modal__success-title' }, 'Kredensial aktif'),
            el(
              'p',
              { className: 'enrollment-modal__success-sub' },
              `Node Kamar ${result.roomId} akan menerima whitelist baru pada sinkronisasi berikutnya.`,
            ),
          ),
        ),
        el(
          'div',
          { className: 'inset-well inset-well--padded' },
          createDetailList([
            ['Pengguna', result.name],
            ['Tipe', ROLES[result.role]?.label ?? result.role],
            ['UID kartu', result.uid],
            ['UID hash', createHashText({ value: result.uidHash, head: 8, tail: 6, label: 'hash UID' })],
            ['Tx hash', createHashText({ value: result.txHash, head: 10, tail: 6, info: true, label: 'hash transaksi' })],
          ]),
        ),
        el(
          'div',
          { className: 'enrollment-modal__success-actions' },
          createButton({
            variant: 'secondary',
            onClick: () => {
              form = { name: '', phone: '', roomId: '', role: 'resident', validUntil: isoDateFromNow(180) };
              renderFormStep();
            },
            children: 'Daftarkan Lagi',
          }),
          createButton({
            variant: 'primary',
            onClick: () => modal.close(),
            children: 'Selesai',
          }),
        ),
      ),
    );
  }

  function renderFailureStep(kind) {
    step = kind;
    modal.setDismissible(true);
    const isTimeout = kind === 'timeout';
    setChildren(
      contentContainer,
      el(
        'div',
        { className: 'enrollment-modal__center' },
        createIcon(isTimeout ? 'timer_off' : 'error', {
          size: 40,
          className: isTimeout ? 'text-warning' : 'text-critical',
        }),
        el(
          'div',
          null,
          el('p', { className: 'enrollment-modal__title' }, isTimeout ? 'Waktu tunggu habis' : 'Pendaftaran gagal'),
          el('p', { className: 'enrollment-modal__desc' }, failure),
        ),
        el(
          'div',
          { className: 'enrollment-modal__actions' },
          createButton({
            variant: 'secondary',
            onClick: () => renderFormStep(),
            children: 'Ubah Data',
          }),
          createButton({
            variant: 'primary',
            icon: 'refresh',
            onClick: () => startWaiting(cleanPayload()),
            children: 'Coba Lagi',
          }),
        ),
      ),
    );
  }

  const unsubscribe = dataSource.subscribe(() => {
    syncFormMetaFromState(dataSource.getState());
  });

  renderFormStep();
  return modal;
}
