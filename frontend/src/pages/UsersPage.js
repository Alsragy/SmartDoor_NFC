import { createPageHeader } from '../components/layout/PageHeader.js';
import { createButton, updateButton } from '../components/ui/Button.js';
import { openConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { createDetailList } from '../components/ui/DetailList.js';
import { createPagination } from '../components/ui/Pagination.js';
import { createPanel } from '../components/ui/Panel.js';
import { createProgressBar } from '../components/ui/ProgressBar.js';
import { createSearchInput } from '../components/ui/SearchInput.js';
import { createSegmentedControl } from '../components/ui/SegmentedControl.js';
import { createStatCard } from '../components/ui/StatCard.js';
import { createStatusChip } from '../components/ui/StatusChip.js';
import { openEnrollmentModal } from '../components/users/EnrollmentModal.js';
import { createResidentTable } from '../components/users/ResidentTable.js';
import { QUOTA_PER_DOOR, ROLES } from '../config/constants.js';
import { clear, el, setChildren } from '../lib/dom.js';
import { selectCredentialStatus, selectSummary } from '../services/selectors.js';
import { truncateMiddle } from '../utils/format.js';

const PAGE_SIZE = 8;
const ROLE_FILTERS = [
  { value: 'all', label: 'Semua Role' },
  { value: 'resident', label: 'Penghuni' },
  { value: 'admin', label: 'Admin' },
  { value: 'revoked', label: 'Dicabut' },
];

export function mount(container, { dataSource, state, notify }) {
  let currentState = state;
  let roleFilter = 'all';
  let query = '';
  let page = 1;
  let now = Date.now();
  let activeEnrollment = null;

  const openEnroll = () => {
    activeEnrollment = openEnrollmentModal({
      dataSource,
      notify,
      onClose: () => {
        activeEnrollment = null;
      },
    });
  };

  const addCardBtn = createButton({
    variant: 'primary',
    icon: 'add_card',
    text: 'Tambah Kartu',
    disabled: !state.internetOnline,
    title: state.internetOnline ? undefined : 'Butuh koneksi internet',
    onClick: openEnroll,
  });

  const header = createPageHeader({
    eyebrow: 'Access control & node ledger • Polygon L2',
    title: 'Manajemen Pengguna & Kredensial NFC',
    description:
      'Kredensial MIFARE Classic 1K terenkripsi AES-128, terdaftar di smart contract dengan batas alokasi per pintu: 1 Penghuni dan 2 Admin.',
    actions: addCardBtn,
  });

  const activeFooter = el('p', { className: 'text-label-mono-sm text-slate-400' });
  const activeCard = createStatCard({
    label: 'Kredensial Aktif',
    value: 0,
    unit: 'kartu',
    icon: 'contactless',
    footer: activeFooter,
  });

  const residentBar = createProgressBar({ value: 0, tone: 'info', label: 'Slot penghuni' });
  const residentCard = createStatCard({
    label: 'Slot Penghuni Terpakai',
    value: 0,
    unit: '/ 0',
    badge: createStatusChip({ tone: 'info', text: `Maks ${ROLES.resident.limit}/pintu` }),
    footer: residentBar.root,
  });

  const adminBar = createProgressBar({ value: 0, tone: 'warning', label: 'Slot admin' });
  const adminCard = createStatCard({
    label: 'Slot Admin Terpakai',
    value: 0,
    unit: '/ 0',
    badge: createStatusChip({ tone: 'warning', text: `Maks ${ROLES.admin.limit}/pintu` }),
    footer: adminBar.root,
  });

  const statsGrid = el(
    'div',
    { className: 'stats-grid-3' },
    activeCard.root,
    residentCard.root,
    adminCard.root,
  );

  const searchInput = createSearchInput({
    value: query,
    label: 'Cari pengguna',
    placeholder: 'Cari nama, kamar, atau telepon...',
    className: 'search-box--users',
    onChange: (value) => {
      query = value;
      page = 1;
      renderDynamic(currentState);
    },
  });

  const roleControl = createSegmentedControl({
    label: 'Filter role',
    options: ROLE_FILTERS,
    value: roleFilter,
    onChange: (value) => {
      roleFilter = value;
      page = 1;
      renderDynamic(currentState);
    },
  });

  const filterBar = el(
    'div',
    { className: 'filter-bar filter-bar--bordered filter-bar--row-lg' },
    searchInput.root,
    roleControl.root,
  );

  const quotaFor = (roomId, role) => dataSource.getQuota(roomId, role);

  const requestRevoke = (target) => {
    openConfirmDialog({
      tone: 'destructive',
      title: 'Cabut Akses Pengguna?',
      description:
        'Kartu akan dihapus dari whitelist node pintu dan status kredensial di smart contract menjadi revoked. Aksi ini tidak dapat dibatalkan; kartu harus didaftarkan ulang bila diperlukan.',
      confirmLabel: 'Ya, Cabut Akses',
      details: createDetailList([
        ['Nama', target.name],
        ['Kamar', target.roomId],
        ['Tipe', ROLES[target.role]?.label ?? target.role],
        ['UID hash', truncateMiddle(target.uidHash, 8, 4)],
      ]),
      onConfirm: async () => {
        const { txHash } = await dataSource.revokeCredential(target.id);
        notify({
          tone: 'success',
          title: `Akses ${target.name} dicabut`,
          message: `Kartu dihapus dari whitelist Kamar ${target.roomId}. Tx ${truncateMiddle(txHash, 10, 6)}`,
        });
      },
    });
  };

  const residentTable = createResidentTable({
    rows: [],
    quotaFor,
    onRevoke: requestRevoke,
    canRevoke: state.internetOnline,
    now,
  });

  const footerMetaEl = el('p', { className: 'table-footer__meta' });
  const pagination = createPagination({
    page: 1,
    pageCount: 1,
    onChange: (nextPage) => {
      page = nextPage;
      renderDynamic(currentState);
    },
  });

  const tableFooter = el('footer', { className: 'table-footer' }, footerMetaEl, pagination.root);

  const tablePanel = createPanel({
    flush: true,
    ariaLabel: 'Daftar pengguna',
    children: [filterBar, residentTable.root, tableFooter],
  });

  const renderDynamic = (nextState) => {
    currentState = nextState;
    const summary = selectSummary(nextState, undefined, now);
    const residentSlots = nextState.roomIds.length * QUOTA_PER_DOOR.resident;
    const adminSlots = nextState.roomIds.length * QUOTA_PER_DOOR.admin;

    updateButton(addCardBtn, {
      disabled: !nextState.internetOnline,
      title: nextState.internetOnline ? '' : 'Butuh koneksi internet',
    });

    activeFooter.replaceChildren(
      `${summary.residentCredentials} penghuni • `,
      el('span', { className: 'text-tertiary-light' }, `${summary.adminCredentials} admin`),
    );
    activeCard.update({ value: summary.activeCredentials });

    residentBar.update(residentSlots > 0 ? (summary.residentCredentials / residentSlots) * 100 : 0, 'info');
    residentCard.update({
      value: summary.residentCredentials,
      unit: `/ ${residentSlots}`,
    });

    adminBar.update(adminSlots > 0 ? (summary.adminCredentials / adminSlots) * 100 : 0, 'warning');
    adminCard.update({
      value: summary.adminCredentials,
      unit: `/ ${adminSlots}`,
    });

    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const matchesQuery = (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.roomId.toLowerCase().includes(q) ||
      (digits.length > 0 && c.phone.replace(/\D/g, '').includes(digits));

    const rows = nextState.credentials
      .map((credential) => ({ credential, status: selectCredentialStatus(credential, now) }))
      .filter(({ credential: c, status }) => {
        if (roleFilter === 'revoked') return status === 'revoked' && matchesQuery(c);
        if (roleFilter !== 'all' && (c.role !== roleFilter || status === 'revoked')) return false;
        return matchesQuery(c);
      })
      .sort(
        (a, b) =>
          a.credential.roomId.localeCompare(b.credential.roomId) ||
          a.credential.role.localeCompare(b.credential.role),
      );

    const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (page > pageCount) page = pageCount;
    const pageItems = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    residentTable.update({
      rows: pageItems,
      canRevoke: nextState.internetOnline,
      now,
    });

    footerMetaEl.textContent = `Menampilkan ${pageItems.length} dari ${rows.length} kredensial`;
    pagination.update({ page, pageCount });
  };

  setChildren(container, header.root, statsGrid, tablePanel);
  renderDynamic(state);

  const nowTimer = setInterval(() => {
    now = Date.now();
    renderDynamic(currentState);
  }, 30_000);

  return {
    update: (nextState) => {
      activeEnrollment?.updateState(nextState);
      renderDynamic(nextState);
    },
    unmount: () => {
      clearInterval(nowTimer);
      searchInput.destroy();
      activeEnrollment?.close();
      clear(container);
    },
  };
}
