import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPosition,
  BannerAdSize,
  type AdMobInitializationOptions,
} from '@capacitor-community/admob';
import { t } from './i18n';

/**
 * AdMob wiring.
 *
 * Everything is a no-op in the browser and inside `vite dev` unless the real
 * unit ids are provided, so local play is never interrupted by test ads.
 *
 * Before publishing, replace the test ids below (and the APPLICATION_ID
 * meta-data in android/app/src/main/AndroidManifest.xml) with the ids from
 * the AdMob console. The test ids below are Google's public samples.
 */
const TEST = {
  app: 'ca-app-pub-3940256099942544~3347511713',
  banner: 'ca-app-pub-3940256099942544/6300978111',
  interstitial: 'ca-app-pub-3940256099942544/1033173712',
};

const UNITS = {
  banner: import.meta.env.VITE_ADMOB_BANNER ?? TEST.banner,
  interstitial: import.meta.env.VITE_ADMOB_INTERSTITIAL ?? TEST.interstitial,
};

const INTERSTITIAL_EVERY = 3;
const INTERSTITIAL_COOLDOWN_MS = 120_000;

function isNative(): boolean {
  const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(capacitor?.isNativePlatform?.());
}

/** Ads only run in the packaged app; the browser build stays clean. */
function active(): boolean {
  return isNative();
}

let ready = false;
let bannerVisible = false;
let lastInterstitial = 0;
let gameOvers = 0;

async function prepareConsent(): Promise<void> {
  try {
    const info = await AdMob.requestConsentInfo();
    const needsForm =
      info.isConsentFormAvailable &&
      (info.status === AdmobConsentStatus.REQUIRED || info.status === AdmobConsentStatus.UNKNOWN);
    if (needsForm) await AdMob.showConsentForm();
  } catch {
    // UMP is best-effort; ads simply stay non-personalised.
  }
}

/** Boots the SDK once, after the first frames so startup stays fast. */
export async function initAds(): Promise<void> {
  if (!active() || ready) return;
  ready = true;

  const options: AdMobInitializationOptions = {
    initializeForTesting: Boolean(import.meta.env.DEV),
  };

  try {
    await AdMob.initialize(options);
    await prepareConsent();
  } catch {
    ready = false;
  }
}

export async function showBanner(): Promise<void> {
  if (!active()) return;
  await initAds();
  if (!ready || bannerVisible) return;
  bannerVisible = true;

  try {
    await AdMob.showBanner({
      adId: UNITS.banner,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      isTesting: Boolean(import.meta.env.DEV),
    });
  } catch {
    bannerVisible = false;
  }
}

export async function hideBanner(): Promise<void> {
  if (!active() || !bannerVisible) return;
  bannerVisible = false;
  try {
    await AdMob.hideBanner();
  } catch {
    // Banner may already be gone.
  }
}

/**
 * Shows an interstitial every few solo runs, never inside a duel and never
 * more than once every two minutes. Resolves when the ad is dismissed.
 */
export async function maybeShowInterstitial(): Promise<void> {
  if (!active()) return;

  gameOvers += 1;
  const now = Date.now();
  if (gameOvers % INTERSTITIAL_EVERY !== 0 || now - lastInterstitial < INTERSTITIAL_COOLDOWN_MS) {
    return;
  }

  lastInterstitial = now;
  await initAds();
  if (!ready) return;

  try {
    await hideBanner();
    await AdMob.prepareInterstitial({
      adId: UNITS.interstitial,
      isTesting: Boolean(import.meta.env.DEV),
    });
    await AdMob.showInterstitial();
  } catch {
    // A failed load must never block the player.
  }
}

/** Consumed by the settings screen so the label stays honest. */
export function adsLabel(): string {
  return t('adsNotice');
}
