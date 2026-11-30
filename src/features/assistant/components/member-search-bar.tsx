import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import SearchField from '@/components/common/search-field';
import FilterDropdown, { type FilterOption } from '@/features/praktikan/components/filter-dropdown';
import { FunnelIcon } from '@/features/praktikan/components/praktikan-home-icons';

/**
 * Pencarian nama / NIM dan urutan nama A-Z atau Z-A untuk daftar anggota kelas
 * (Daftar Praktikan Asprak, Kehadiran di Detail Sesi, Detail Kelas Aslab).
 */

export type NameSort = 'az' | 'za';

const SORT_OPTIONS: FilterOption[] = [
  { value: 'az', label: 'Nama A-Z' },
  { value: 'za', label: 'Nama Z-A' },
];

const ACCENT = '#F47321';

/** Menyaring (nama / NIM) dan mengurutkan daftar berdasarkan nama. */
export function useMemberSearch<T>(
  items: readonly T[],
  getName: (item: T) => string,
  getNim: (item: T) => string | null | undefined,
) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<NameSort>('az');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter(
      (item) => !q || getName(item).toLowerCase().includes(q) || (getNim(item) ?? '').toLowerCase().includes(q),
    );
    const direction = sort === 'za' ? -1 : 1;
    return [...list].sort((a, b) => getName(a).localeCompare(getName(b), 'id') * direction);
    // getName/getNim berupa fungsi pemetaan sederhana; cukup bergantung pada data & filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, query, sort]);

  return { query, setQuery, sort, setSort, filtered, resetKey: `${query}|${sort}` };
}

/** Kolom cari (pil putih) + tombol urutan nama. */
export default function MemberSearchBar({
  query,
  onQuery,
  sort,
  onSort,
  placeholder = 'Cari nama atau NIM',
}: {
  query: string;
  onQuery: (value: string) => void;
  sort: NameSort;
  onSort: (value: NameSort) => void;
  placeholder?: string;
}) {
  return (
    <View style={styles.row}>
      <SearchField value={query} onChangeText={onQuery} placeholder={placeholder} />
      <FilterDropdown
        accessibilityLabel="Urutkan nama"
        icon={<FunnelIcon size={14} color={ACCENT} />}
        label={sort === 'za' ? 'Z-A' : 'A-Z'}
        options={SORT_OPTIONS}
        value={sort}
        onChange={(value) => onSort(value as NameSort)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
});
