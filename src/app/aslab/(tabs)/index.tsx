import AslabDashboard from '@/features/aslab-dashboard/components/aslab-dashboard';
import { useAslabDashboard } from '@/features/aslab-dashboard/hooks/use-aslab-dashboard';
import { useSessionStats } from '@/features/aslab-dashboard/hooks/use-session-stats';
import { useUserNames } from '@/features/aslab-dashboard/hooks/use-user-names';
import { useAuth } from '@/context/AuthContext';

/** Dashboard Aslab (FR-27–FR-30, P3). */
export default function AslabDashboardScreen() {
  const { profile } = useAuth();
  const data = useAslabDashboard();
  const name = profile?.nama?.trim() || 'Aslab';

  return <AslabDashboard name={name} data={data} useStats={useSessionStats} useNames={useUserNames} />;
}
