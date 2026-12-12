import { ENROLLMENT_TIMEOUT_SECONDS, ROLES, ROLE_VALUES } from '../../config/constants.js';
import { el, setChildren } from '../../lib/dom.js';
import { isoDateFromNow } from '../../utils/format.js';
import {
  sanitizeDate,
  sanitizeEnum,
  sanitizeName,
  sanitizePhone,
  validateEnrollmentForm,
} from '../../utils/sanitize.js';
import { createButton, updateButton } from '../ui/Button.js';
import { createDetailList } from '../ui/DetailList.js';
import { createFormField } from '../ui/FormField.js';
import { createHashText } from '../ui/HashText.js';
import { createIcon } from '../ui/Icon.js';
import { openModal } from '../ui/Modal.js';
import { createSegmentedControl } from '../ui/SegmentedControl.js';
import { createCountdownRing } from './CountdownRing.js';

const ROLE_OPTIONS = ROLE_VALUES.map((value) => ({ value, label: ROLES[value].label }));

function emptyForm() {
  return { name: '', phone: '', roomId: '', role: 'resident', validUntil: isoDateFromNow(180) };
}

/**
 * Alur pendaftaran kartu NFC:
 * form -> waiting (hitung mundur 30 dtk menunggu ESP32) -> registering -> success
 * dengan cabang timeout / error yang bisa diulang.
 * Berjalan di #modal-root sehingga tick latar belakang tidak menghapus input form.
 */
export function openEnrollmentModal({ dataSource, notify, onClose } = {}) {
  let currentState = dataSource.getState();
  let step = 'form';
  let form = emptyForm();
  let result = null;
  let failure = '';
  let abortController = null;
  let countdownInterval = null;

  // Refs for the form step so background updates mutate only status/options without wiping focus/text
  let offlineBannerEl = null;
  let submitBtnEl = null;
  let roomSelectEl = null;

  const stopCountdown = () => {
    if (countdownInterval !== null) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  };

  const abortWaiting = () => {
    stopCountdown();
    abortController?.abort();
    abortController = null;
  };

  const quotaFor = (roomId, role) => dataSource.getQuota(roomId, role);
  const isRoomFull = (roomId, role) => {
    const { used, limit } = quotaFor(roomId, role);
    return used >= limit;
  };

  const cleanPayload = () => ({
    name: sanitizeName(form.name),
    phone: sanitizePhone(form.phone),
    roomId: sanitizeEnum(form.roomId, currentState.roomIds),
    role: sanitizeEnum(form.role, ROLE_VALUES, 'resident'),
    validUntil: sanitizeDate(form.validUntil),
  });

  const populateRoomOptions = (selectEl, roomIds, role, selectedRoomId) => {
    const options = [
      el('option', { value: '' }, 'Pilih kamar'),
      ...roomIds.map((roomId) => {
        const { used, limit } = quotaFor(roomId, role);
        const full = used >= limit;
        return el(
          'option',
          { value: roomId, disabled: full },
          `Kamar ${roomId} • ${ROLES[role].label} ${used}/${limit}${full ? ' (penuh)' : ''}`,
        );
      }),
    ];
    setChildren(selectEl, options);
    selectEl.value = roomIds.includes(selectedRoomId) ? selectedRoomId : '';
  };

  const renderFormStep = () => {
    step = 'form';
    modal.setDismissible(true);

    offlineBannerEl = el(
      'p',
      {
        role: 'alert',
        className: 'alert-box alert-box--warning',
        hidden: currentState.internetOnline,
      },
      createIcon({ name: 'cloud_off', size: 16 }),
      'Internet OFF: kartu tidak dapat dicatat ke smart contract sampai koneksi pulih.',
    );

    const nameInput = el('input', {
      type: 'text',
      value: form.name,
      maxLength: 60,
      autoComplete: 'off',
      placeholder: 'Contoh: Budi Santoso',
      className: 'field field--md',
    });
    const nameField = createFormField({ label: 'Nama lengkap', control: nameInput });

    nameInput.addEventListener('input', () => {
      const clean = sanitizeName(nameInput.value, { trim: false });
      if (nameInput.value !== clean) {
        const start = nameInput.selectionStart;
        nameInput.value = clean;
        if (typeof start === 'number') {
          const pos = Math.min(start, clean.length);
          nameInput.setSelectionRange(pos, pos);
        }
      }
      form.name = clean;
      nameField.setError('');
    });

    const phoneInput = el('input', {
      type: 'tel',
      inputMode: 'tel',
      value: form.phone,
      maxLength: 20,
      autoComplete: 'off',
      placeholder: '+62 812-3456-7890',
      className: 'field field--md field--mono',
    });
    const phoneField = createFormField({ label: 'Nomor telepon', control: phoneInput });

    phoneInput.addEventListener('input', () => {
      const clean = sanitizePhone(phoneInput.value, { trim: false });
      if (phoneInput.value !== clean) {
        const start = phoneInput.selectionStart;
        phoneInput.value = clean;
        if (typeof start === 'number') {
          const pos = Math.min(start, clean.length);
          phoneInput.setSelectionRange(pos, pos);
        }
      }
      form.phone = clean;
      phoneField.setError('');
    });

    roomSelectEl = el('select', { className: 'field field--md' });
    populateRoomOptions(roomSelectEl, currentState.roomIds, form.role, form.roomId);
    const roomField = createFormField({ label: 'Kamar / node pintu', control: roomSelectEl });

    roomSelectEl.addEventListener('change', () => {
      form.roomId = sanitizeEnum(roomSelectEl.value, currentState.roomIds);
      roomField.setError('');
    });

    const roleControl = createSegmentedControl({
      label: 'Tipe kredensial',
      options: ROLE_OPTIONS,
      value: form.role,
      className: 'segmented--self-start',
      onChange: (value) => {
        form.role = sanitizeEnum(value, ROLE_VALUES, 'resident');
        populateRoomOptions(roomSelectEl, currentState.roomIds, form.role, form.roomId);
        roomField.setError('');
      },
    });

    const dateInput = el('input', {
      type: 'date',
      value: form.validUntil,
      min: isoDateFromNow(1),
      max: isoDateFromNow(730),
      className: 'field field--md field--mono field--date',
    });
    const dateField = createFormField({ label: 'Masa berlaku hingga', control: dateInput });

    dateInput.addEventListener('change', () => {
      form.validUntil = sanitizeDate(dateInput.value);
      dateField.setError('');
    });

    submitBtnEl = createButton({
      type: 'submit',
      variant: 'primary',
      icon: 'contactless',
      disabled: !currentState.internetOnline,
      text: 'Tambah Kartu',
    });

    const formEl = el(
      'form',
      { className: 'enroll-form', noValidate: true },
      offlineBannerEl,
      el('div', { className: 'form-grid-2' }, nameField.root, phoneField.root),
      el(
        'div',
        { className: 'form-field' },
        el('span', { className: 'form-field__label' }, 'Tipe kredensial'),
        roleControl.root,
        el('p', { className: 'text-xs text-slate-500' }, 'Batas per pintu: 1 Penghuni dan 2 Admin Pengelola.'),
      ),
      el('div', { className: 'form-grid-2' }, roomField.root, dateField.root),
      el(
        'div',
        { className: 'enroll-form__footer' },
        createButton({ text: 'Batal', onClick: () => modal.close() }),
        submitBtnEl,
      ),
    );

    formEl.addEventListener('submit', (event) => {
      event.preventDefault();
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
      roomSelectEl.value = payload.roomId;
      dateInput.value = payload.validUntil;

      nameField.setError(nextErrors.name ?? '');
      phoneField.setError(nextErrors.phone ?? '');
      roomField.setError(nextErrors.roomId ?? '');
      dateField.setError(nextErrors.validUntil ?? '');

      if (Object.keys(nextErrors).length === 0) {
        startWaiting(payload);
      }
    });

    modal.setContent(formEl);
  };

  const renderWaitingStep = () => {
    step = 'waiting';
    modal.setDismissible(true);
    offlineBannerEl = null;
    submitBtnEl = null;
    roomSelectEl = null;

    const ring = createCountdownRing({
      remaining: ENROLLMENT_TIMEOUT_SECONDS,
      total: ENROLLMENT_TIMEOUT_SECONDS,
    });

    stopCountdown();
    const deadline = Date.now() + ENROLLMENT_TIMEOUT_SECONDS * 1000;
    countdownInterval = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      ring.update(left, ENROLLMENT_TIMEOUT_SECONDS);
      if (left === 0) stopCountdown();
    }, 250);

    const view = el(
      'div',
      { className: 'enroll-stage enroll-stage--waiting' },
      ring.root,
      el(
        'div',
        {},
        el(
          'p',
          { className: 'enroll-stage__headline' },
          createIcon({ name: 'contactless', size: 20, className: 'animate-pulse text-secondary-light' }),
          'Menunggu kartu ditempel pada reader...',
        ),
        el(
          'p',
          { className: 'mt-1 text-sm text-slate-400' },
          'Letakkan kartu MIFARE pada reader USB ESP32 (COM4). Kartu untuk ',
          el('strong', { className: 'text-slate-200' }, form.name),
          ', Kamar ',
          el('span', { className: 'font-mono text-secondary-light' }, form.roomId),
          '.',
        ),
      ),
      el(
        'div',
        { className: 'enroll-stage__actions' },
        createButton({
          text: 'Batalkan',
          onClick: () => {
            abortWaiting();
            renderFormStep();
          },
        }),
        dataSource.capabilities?.simulation
          ? createButton({
              variant: 'primary',
              icon: 'touch_app',
              text: 'Simulasikan Tap Sukses',
              onClick: () => dataSource.simulateCardTap?.(),
            })
          : null,
      ),
    );

    modal.setContent(view);
  };

  const renderRegisteringStep = () => {
    step = 'registering';
    stopCountdown();
    modal.setDismissible(false);

    modal.setContent(
      el(
        'div',
        { className: 'enroll-stage enroll-stage--registering' },
        createIcon({ name: 'progress_activity', size: 40, className: 'animate-spin text-secondary-light' }),
        el('p', { className: 'font-semibold text-white' }, 'Kartu terbaca. Menulis kredensial ke smart contract...'),
        el('p', { className: 'text-sm text-slate-400' }, 'Hash UID SHA-256 dikirim ke Polygon L2. Jangan tutup jendela ini.'),
      ),
    );
  };

  const renderSuccessStep = (credential) => {
    step = 'success';
    result = credential;
    stopCountdown();
    modal.setDismissible(true);

    modal.setContent(
      el(
        'div',
        { className: 'enroll-success-stack' },
        el(
          'div',
          { className: 'enroll-success-banner' },
          createIcon({ name: 'verified', size: 28, filled: true, className: 'text-primary-light' }),
          el(
            'div',
            {},
            el('p', { className: 'font-semibold text-primary-light' }, 'Kredensial aktif'),
            el(
              'p',
              { className: 'text-sm text-slate-300' },
              `Node Kamar ${credential.roomId} akan menerima whitelist baru pada sinkronisasi berikutnya.`,
            ),
          ),
        ),
        el(
          'div',
          { className: 'inset-well inset-well--p4' },
          createDetailList([
            ['Pengguna', credential.name],
            ['Tipe', ROLES[credential.role]?.label ?? credential.role],
            ['UID kartu', credential.uid],
            ['UID hash', createHashText({ value: credential.uidHash, head: 8, tail: 6, label: 'hash UID' })],
            [
              'Tx hash',
              createHashText({
                value: credential.txHash,
                head: 10,
                tail: 6,
                label: 'hash transaksi',
                className: 'text-secondary-light',
              }),
            ],
          ]),
        ),
        el(
          'div',
          { className: 'enroll-success-actions' },
          createButton({
            text: 'Daftarkan Lagi',
            onClick: () => {
              form = emptyForm();
              result = null;
              renderFormStep();
            },
          }),
          createButton({
            variant: 'primary',
            text: 'Selesai',
            onClick: () => modal.close(),
          }),
        ),
      ),
    );
  };

  const renderFailureStep = (nextStep, message) => {
    step = nextStep;
    failure = message;
    stopCountdown();
    modal.setDismissible(true);

    modal.setContent(
      el(
        'div',
        { className: 'enroll-stage enroll-stage--result' },
        createIcon({
          name: nextStep === 'timeout' ? 'timer_off' : 'error',
          size: 40,
          className: nextStep === 'timeout' ? 'text-tertiary-light' : 'text-critical-light',
        }),
        el(
          'div',
          {},
          el(
            'p',
            { className: 'font-semibold text-white' },
            nextStep === 'timeout' ? 'Waktu tunggu habis' : 'Pendaftaran gagal',
          ),
          el('p', { className: 'mt-1 text-sm text-slate-400' }, failure),
        ),
        el(
          'div',
          { className: 'enroll-stage__actions' },
          createButton({
            text: 'Ubah Data',
            onClick: () => renderFormStep(),
          }),
          createButton({
            variant: 'primary',
            icon: 'refresh',
            text: 'Coba Lagi',
            onClick: () => startWaiting(cleanPayload()),
          }),
        ),
      ),
    );
  };

  const startWaiting = async (payload) => {
    abortWaiting();
    const controller = new AbortController();
    abortController = controller;
    failure = '';
    renderWaitingStep();

    try {
      const { uid } = await dataSource.waitForCardTap({
        timeoutMs: ENROLLMENT_TIMEOUT_SECONDS * 1000,
        signal: controller.signal,
      });
      renderRegisteringStep();
      const credential = await dataSource.registerCredential(payload, uid);
      renderSuccessStep(credential);
      notify({
        tone: 'success',
        title: 'Kartu NFC terdaftar',
        message: `${credential.name} • Kamar ${credential.roomId}`,
      });
    } catch (error) {
      if (error?.code === 'ABORTED') return;
      renderFailureStep(error?.code === 'TIMEOUT' ? 'timeout' : 'error', error?.message ?? 'Terjadi kesalahan.');
    }
  };

  const modal = openModal({
    title: 'Daftarkan Kartu NFC Baru',
    icon: 'add_card',
    iconTone: 'text-primary-light',
    dismissible: true,
    size: 'lg',
    onClose: () => {
      abortWaiting();
      onClose?.();
    },
  });

  renderFormStep();

  return {
    close: () => modal.close(),
    updateState: (nextState) => {
      currentState = nextState;
      if (step === 'form') {
        if (offlineBannerEl) offlineBannerEl.hidden = Boolean(nextState.internetOnline);
        if (submitBtnEl) updateButton(submitBtnEl, { disabled: !nextState.internetOnline });
        if (roomSelectEl) populateRoomOptions(roomSelectEl, nextState.roomIds, form.role, form.roomId);
      }
    },
  };
}
