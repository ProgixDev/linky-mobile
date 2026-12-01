// Fin d'un parcours de connexion ou d'inscription : où atterrir ?
//
// Apple 5.1.1(v), 2026-12-01 : on peut désormais parcourir Linky SANS compte.
// Quand un visiteur touche une action qui en demande un (commander, écrire au
// vendeur, publier…), la feuille « Connecte-toi » (AccountGate) l'envoie dans
// le parcours (onboarding) PAR-DESSUS l'écran qu'il regardait.
//
// À la fin, `router.replace('/(tabs)')` aurait laissé cet écran et l'ancien jeu
// d'onglets dessous — deux accueils empilés, et un geste retour qui ramène dans
// l'inscription. On referme donc tout le groupe (onboarding) d'un coup : le
// visiteur retrouve la fiche ou l'onglet qu'il regardait, connecté cette fois.
//
// Partout ailleurs (premier lancement, déconnexion puis reconnexion), rien ne
// change : les onglets, comme avant.
import { router } from 'expo-router';
import { useAuth } from '../stores/auth';
import { queryClient } from './queryClient';

/** Ce dont on a besoin de l'objet `useNavigation()` d'un écran du parcours :
 *  atteindre la pile racine. Typage minimal, compatible avec expo-router. */
interface AuthFlowNavigation {
  getParent: () => { canGoBack: () => boolean; goBack: () => void } | undefined;
}

export function finishAuthFlow(navigation: AuthFlowNavigation): void {
  const { returnAfterAuth, setReturnAfterAuth } = useAuth.getState();
  if (returnAfterAuth) {
    setReturnAfterAuth(false);
    // Le parent d'un écran du groupe (onboarding) est la pile RACINE : y
    // revenir en arrière retire le groupe entier, quelle que soit sa
    // profondeur (choix, e-mail, code, profil…).
    const root = navigation.getParent();
    if (root?.canGoBack()) {
      // Les fiches publiques répondent différemment à un compte connecté
      // (favoris, auteurs bloqués masqués) : on les relit.
      void queryClient.invalidateQueries();
      root.goBack();
      return;
    }
  }
  router.replace('/(tabs)');
}
