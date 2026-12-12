import { createPageHeader } from '../components/layout/PageHeader.js';
import { createButton } from '../components/ui/Button.js';
import { openConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { createDetailList } from '../components/ui/DetailList.js';
import { el, setChildren } from '../components/ui/dom.js';
import { createPagination } from '../components/ui/Pagination.js';
import { createProgressBar } from '../components/ui/ProgressBar.js';
import { createSearchInput } from '../components/ui/SearchInput.js';
import { createSegmentedControl } from '../components/ui/SegmentedControl.js';
import { createStatCard } from '../components/ui/StatCard.js';
import { createStatusChip } from '../components/ui/StatusChip.js';
import { openEnrollmentModal } from '../components/users/EnrollmentModal.js';
import { createResidentTable } from '../components/users/ResidentTable.js';
import { QUOTA_PER_DOOR, ROLES } from '../config/constants.js';
import { selectCredentialStatus, selectSummary } from '../services/selectors.js';
import { truncateMiddle } from '../utils/format.js';

const PAGE_SIZE = 8;
const ROLE_FILTERS = [
  { value: 'all', label: 'Semua Role' },
  { value: 'resident', label: 'Penghuni' },
  { value: 'admin', label: 'Admin' },
  { value: 'revoked', label: 'Dicabut' },
];

export function mountUsersPage(container, ctx) {
  const { dataSource, notify, modalRoot } = ctx;

  let roleFilter = 'all';
  let query = '';
  let page = 1;
  let now = Date.now();
  let lastState = null;

  const addCardBtn = createButton({
    variant: 'primary',
    icon: 'add_card',
    onClick: () => openEnrollmentModal({ dataSource, notify, modalRoot }),
    children: 'Tambah Kartu',
  });

  const header = createPageHeader({
    eyebrow: 'Access control & node ledger • Polygon L2',
    title: 'Manajemen Pengguna & Kredensial NFC',
    description:
      'Kredensial MIFARE Classic 1K terenkripsi AES-128, terdaftar di smart contract dengan batas alokasi per pintu: 1 Penghuni dan 2 Admin.',
    actions: [addCardBtn],
  });

  const statsContainer = el('div', { className: 'stats-grid--3' });

  const searchInput = createSearchInput({
    value: query,
    label: 'Cari pengguna',
    placeholder: 'Cari nama, kamar, atau telepon...',
    className: 'filter-bar__search filter-bar__search--wide',
    onChange: (val) => {
      query = val;
      page = 1;
      if (lastState) renderDynamic(lastState);
    },
  });

  const roleControl = createSegmentedControl({
    label: 'Filter role',
    options: ROLE_FILTERS,
    value: roleFilter,
    onChange: (val) => {
      roleFilter = val;
      page = 1;
      if (lastState) renderDynamic(lastState);
    },
  });

  const toolbar = el('div', { className: 'filter-bar filter-bar--bordered' }, searchInput.element, roleControl.element);

  const residentTable = createResidentTable({
    quotaFor: (roomId, role) => dataSource.getQuota(roomId, role),
    onRevoke: (credential) => requestRevoke(credential),
  });

  const summaryTextEl = el('p', { className: 'pagination__summary' });
  const paginationSlot = el('div');
  const tableFooter = el('footer', { className: 'table-footer' }, summaryTextEl, paginationSlot);

  const tableSection = el(
    'section',
    { className: 'panel panel--flush', 'aria-label': 'Daftar pengguna' },
    toolbar,
    residentTable.element,
    tableFooter,
  );

  container.append(header.element, statsContainer, tableSection);

  function requestRevoke(target) {
    openConfirmDialog({
      modalRoot,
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
  }

  function renderDynamic(state) {
    const summary = selectSummary(state, undefined, now);
    const residentSlots = state.roomIds.length * QUOTA_PER_DOOR.resident;
    const adminSlots = state.roomIds.length * QUOTA_PER_DOOR.admin;

    addCardBtn.disabled = !state.internetOnline;
    addCardBtn.title = state.internetOnline ? '' : 'Butuh koneksi internet';

    setChildren(
      statsContainer,
      createStatCard({
        label: 'Kredensial Aktif',
        value: String(summary.activeCredentials),
        unit: 'kartu',
        icon: 'contactless',
        children: el(
          'p',
          { className: 'stat-card__meta' },
          `${summary.residentCredentials} penghuni • `,
          el('span', { className: 'text-warning' }, `${summary.adminCredentials} admin`),
        ),
      }),
      createStatCard({
        label: 'Slot Penghuni Terpakai',
        value: String(summary.residentCredentials),
        unit: `/ ${residentSlots}`,
        badge: createStatusChip({ tone: 'info', label: `Maks ${ROLES.resident.limit}/pintu` }),
        children: createProgressBar({
          value: residentSlots ? (summary.residentCredentials / residentSlots) * 100 : 0,
          tone: 'info',
          label: 'Slot penghuni',
        }),
      }),
      createStatCard({
        label: 'Slot Admin Terpakai',
        value: String(summary.adminCredentials),
        unit: `/ ${adminSlots}`,
        badge: createStatusChip({ tone: 'warning', label: `Maks ${ROLES.admin.limit}/pintu` }),
        children: createProgressBar({
          value: adminSlots ? (summary.adminCredentials / adminSlots) * 100 : 0,
          tone: 'warning',
          label: 'Slot admin',
        }),
      }),
    );

    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const matchesQuery = (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.roomId.includes(q) ||
      (digits.length > 0 && c.phone.replace(/\D/g, '').includes(digits));

    const rows = state.credentials
      .map((credential) => ({ credential, status: selectCredentialStatus(credential, now) }))
      .filter(({ credential: c, status }) => {
        if (roleFilter === 'revoked') return status === 'revoked' && matchesQuery(c);
        if (roleFilter !== 'all' && (c.role !== roleFilter || status === 'revoked')) return false;
        return matchesQuery(c);
      })
      .sort((a, b) => a.credential.roomId.localeCompare(b.credential.roomId) || a.credential.role.localeCompare(b.credential.role));

    const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (page > pageCount) page = pageCount;
    const pageItems = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    residentTable.update({ rows: pageItems, canRevoke: state.internetOnline, now });
    summaryTextEl.textContent = `Menampilkan ${pageItems.length} dari ${rows.length} kredensial`;
    setChildren(
      paginationSlot,
      createPagination({
        page,
        pageCount,
        onChange: (nextPage) => {
          page = nextPage;
          if (lastState) renderDynamic(lastState);
        },
      }),
    );
  }

  const nowTimer = setInterval(() => {
    now = Date.now();
    if (lastState) renderDynamic(lastState);
  }, 30_000);

  function update(state) {
    lastState = state;
    renderDynamic(state);
  }

  function destroy() {
    clearInterval(nowTimer);
    searchInput.destroy();
  }

  return { update, destroy };
}
