// Indonesian month names, used to build default list names like
// "Belanja Maret 01 2026" and to format the date shown on list cards.
const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "Belanja Maret 01 2026" — the prefilled name when creating a list. */
export function defaultListName(ts: number = Date.now()): string {
  const d = new Date(ts);
  return `Belanja ${MONTHS_ID[d.getMonth()]} ${pad2(d.getDate())} ${d.getFullYear()}`;
}

/** "30 Mei 2026" — compact date label for a list card. */
export function formatListDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}
