export interface OneSignalClient {
  init(options: { appId: string; allowLocalhostAsSecureOrigin?: boolean; serviceWorkerPath?: string }): Promise<void>;
  login(externalId: string): Promise<void>;
  logout(): Promise<void>;
  User: {
    addEmail(email: string): Promise<unknown>;
    removeEmail(email: string): Promise<unknown>;
    PushSubscription: {
      optIn(): Promise<void>;
      optOut(): Promise<void>;
      optedIn?: boolean;
    };
  };
  Notifications: {
    requestPermission(): Promise<boolean>;
    isPushSupported(): boolean;
    permission: boolean;
  };
}

declare global {
  interface Window {
    OneSignalDeferred?: Array<(OneSignal: OneSignalClient) => void | Promise<void>>;
    __aderovaOneSignalPromise?: Promise<OneSignalClient>;
  }
}

const appId = import.meta.env.VITE_ONESIGNAL_APP_ID as string | undefined;
export const isOneSignalConfigured = Boolean(appId?.trim());

export function getOneSignal(): Promise<OneSignalClient> {
  if (!appId?.trim()) return Promise.reject(new Error('OneSignal App ID is not configured.'));
  if (window.__aderovaOneSignalPromise) return window.__aderovaOneSignalPromise;

  window.OneSignalDeferred = window.OneSignalDeferred || [];
  window.__aderovaOneSignalPromise = new Promise<OneSignalClient>((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('OneSignal SDK did not initialize. Check the app ID and service worker.')), 20_000);
    window.OneSignalDeferred!.push(async (OneSignal) => {
      try {
        await OneSignal.init({
          appId: appId.trim(),
          allowLocalhostAsSecureOrigin: ['localhost', '127.0.0.1'].includes(window.location.hostname),
          serviceWorkerPath: '/OneSignalSDKWorker.js',
        });
        window.clearTimeout(timeout);
        resolve(OneSignal);
      } catch (error) {
        window.clearTimeout(timeout);
        reject(error instanceof Error ? error : new Error('OneSignal initialization failed.'));
      }
    });

    if (!document.querySelector('script[data-onesignal-sdk="true"]')) {
      const script = document.createElement('script');
      script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
      script.defer = true;
      script.dataset.onesignalSdk = 'true';
      script.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Could not load the OneSignal SDK.'));
      };
      document.head.appendChild(script);
    }
  });
  return window.__aderovaOneSignalPromise;
}

export async function identifyOneSignalUser(userId: string | null): Promise<OneSignalClient | null> {
  if (!isOneSignalConfigured) return null;
  const sdk = await getOneSignal();
  if (userId) await sdk.login(userId);
  else await sdk.logout();
  return sdk;
}

export async function syncOneSignalPreferences(args: {
  userId: string;
  email: string | null | undefined;
  emailEnabled: boolean;
  pushEnabled: boolean;
  requestPushPermission?: boolean;
}): Promise<{ pushPermissionGranted: boolean }> {
  const sdk = await identifyOneSignalUser(args.userId);
  if (!sdk) return { pushPermissionGranted: false };

  if (args.email && args.emailEnabled) await sdk.User.addEmail(args.email);
  else if (args.email) await sdk.User.removeEmail(args.email);

  if (!args.pushEnabled) {
    await sdk.User.PushSubscription.optOut();
    return { pushPermissionGranted: false };
  }

  if (!sdk.Notifications.isPushSupported()) throw new Error('This browser does not support web push notifications.');
  let permission = sdk.Notifications.permission;
  if (args.requestPushPermission && !permission) permission = await sdk.Notifications.requestPermission();
  if (!permission) return { pushPermissionGranted: false };
  await sdk.User.PushSubscription.optIn();
  return { pushPermissionGranted: true };
}
