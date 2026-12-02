/**
 * Small taps you feel on the phone: a tick when a choice changes, a light bump on main buttons, and a success
 * buzz when something is saved. Nothing on the web, and a phone that can't do it just stays quiet.
 */
import * as Haptics from 'expo-haptics';

const on = process.env.EXPO_OS !== 'web';
const quiet = () => {};

export const haptic = {
  select: () => void (on && Haptics.selectionAsync().catch(quiet)),
  tap: () => void (on && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(quiet)),
  success: () => void (on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(quiet)),
  warning: () => void (on && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(quiet)),
};
