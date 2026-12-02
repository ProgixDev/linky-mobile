import { Redirect } from 'expo-router';
import { useAuth } from '../src/stores/auth';

// Entry point — routes to onboarding or tabs based on auth state.
export default function Index() {
  const isOnboarded = useAuth((s) => s.isOnboarded);
  // Visiteur sans compte (« Explorer sans compte ») : directement les onglets.
  const isGuest = useAuth((s) => s.isGuest);
  if (!isOnboarded) return isGuest ? <Redirect href="/(tabs)" /> : <Redirect href="/(onboarding)/splash" />;
  return <Redirect href="/(tabs)" />;
}
