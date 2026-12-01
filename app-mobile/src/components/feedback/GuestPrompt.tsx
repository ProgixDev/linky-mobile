// L'écran d'un onglet qui n'a de sens qu'avec un compte (Messages, Profil),
// vu par un visiteur sans compte.
//
// Apple 5.1.1(v), 2026-12-01 : on peut parcourir Linky sans compte ; seuls les
// espaces liés à un compte le demandent. Plutôt qu'un onglet vide ou une erreur
// « Session invalide », l'onglet dit ce qu'il contiendrait et propose de se
// connecter. La fin du parcours ramène ici, connecté (finishAuthFlow).
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { Text } from '../primitives/Text';
import { Button } from '../primitives/Button';
import { I } from '../../icons/Icon';
import { haptic } from '../../lib/haptics';
import { useAuth } from '../../stores/auth';

export function GuestPrompt({ kind }: { kind: 'messages' | 'profil' }) {
  const { colors, radii } = useTheme();
  const { t } = useTranslation();
  const Icon = kind === 'messages' ? I.msg : I.user;

  const go = (login: boolean) => {
    haptic.light();
    useAuth.getState().setReturnAfterAuth(true);
    router.push(login ? '/(onboarding)/auth-choice?mode=login' : '/(onboarding)/auth-choice');
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }}>
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: radii.lg,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 18,
            alignSelf: 'center',
          }}
        >
          <Icon size={28} color={colors.primaryDeep} />
        </View>
        <Text variant="titleM" center style={{ marginBottom: 8 }}>
          {t(`guestPrompt.${kind}.title`)}
        </Text>
        <Text variant="bodyM" tone="muted" center style={{ letterSpacing: 0, lineHeight: 21, marginBottom: 26 }}>
          {t(`guestPrompt.${kind}.body`)}
        </Text>
        <View style={{ gap: 10 }}>
          <Button variant="dark" size="lg" block label={t('accountGate.create')} onPress={() => go(false)} />
          <Button variant="outline" size="lg" block label={t('accountGate.signIn')} onPress={() => go(true)} />
        </View>
      </View>
    </SafeAreaView>
  );
}
