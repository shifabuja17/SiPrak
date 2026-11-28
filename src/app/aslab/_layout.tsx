import { Stack } from 'expo-router';

import AslabRoleGuard from '@/components/auth/aslab-role-guard';

/**
 * Navigator khusus untuk peran Asisten Lab (ASLAB).
 */
export default function AslabNavigator() {
  return (
    <AslabRoleGuard featureName="Portal Aslab">
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="bulk-laboratories" />
        <Stack.Screen name="lab-detail/[labId]" />
        <Stack.Screen name="praktikan-insert" />
        <Stack.Screen name="asprak-insert" />
        <Stack.Screen name="transfer-praktikan" />
        <Stack.Screen name="transfer-asprak" />
      </Stack>
    </AslabRoleGuard>
  );
}
