import { useEffect, useState } from 'react';

import { useAuth } from '@/context/AuthContext';

import { subscribeMyNotifications } from '../services/notification-inbox';

/** Jumlah notifikasi yang belum dibaca milik pengguna yang login (real-time). */
export function useUnreadNotificationCount(): number {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!uid) {
      setCount(0);
      return;
    }
    return subscribeMyNotifications(
      uid,
      (items) => setCount(items.filter((item) => !item.read).length),
      () => setCount(0),
    );
  }, [uid]);

  return count;
}
