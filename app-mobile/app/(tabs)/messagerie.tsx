import MessagesListScreen from '../../src/components/messages/MessagesListScreen';
import { GuestPrompt } from '../../src/components/feedback/GuestPrompt';
import { useAuth } from '../../src/stores/auth';

// Visiteur sans compte (Apple 5.1.1(v), 2026-12-01) : l'onglet propose de se
// connecter au lieu de demander des conversations qu'il n'a pas.
export default function MessagerieTab() {
  const authed = useAuth((s) => !!s.authUserId);
  return authed ? <MessagesListScreen /> : <GuestPrompt kind="messages" />;
}
