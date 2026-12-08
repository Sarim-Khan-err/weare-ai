import { Alert, Platform } from 'react-native';

/**
 * Ask before something that can't be undone. Alert is a no-op on web, so the browser's
 * confirm is used there. `action` is the button label, e.g. "Delete" or "Forget".
 */
export function confirmDestructive(title: string, message: string, action: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}
