import {
  AdMob,
  AdmobConsentStatus,
  BannerAdPosition,
  BannerAdSize,
  RewardAdPluginEvents,
  type AdMobInitializationOptions,
} from '@capacitor-community/admob';
import type { PluginListenerHandle } from '@capacitor/core';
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
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
};

const UNITS = {
  banner: import.meta.env.VITE_ADMOB_BANNER ?? TEST.banner,
  interstitial: import.meta.env.VITE_ADMOB_INTERSTITIAL ?? TEST.interstitial,
  rewarded: import.meta.env.VITE_ADMOB_REWARDED ?? TEST.rewarded,
};

const IS_TESTING =
  Boolean(import.meta.env.DEV) ||
  (!import.meta.env.VITE_ADMOB_BANNER &&
    !import.meta.env.VITE_ADMOB_INTERSTITIAL &&
    !import.meta.env.VITE_ADMOB_REWARDED);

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
let initPromise: Promise<void> | null = null;
let bannerVisible = false;
let rewardedPrepared = false;
let lastInterstitial = 0;
let gameOvers = 0;

async function prepareConsent(): Promise<void> {
  try {
    const info = await AdMob.requestConsentInfo();
    const needsForm =
      info.isConsentFormAvailable &&
      (info.status === AdmobConsentStatus.REQUIRED || info.status === AdmobConsentStatus.UNKNOWN);
    if (needsForm) await AdMob.showConsentForm();
  } catch (err) {
    // UMP is best-effort; ads simply stay non-personalised.
    console.warn('[ads] consent skipped:', err);
  }
}

/** Boots the SDK once, after the first frames so startup stays fast. */
export async function initAds(): Promise<void> {
  if (!active() || ready) return;
  if (initPromise) return initPromise;

  const options: AdMobInitializationOptions = {
    initializeForTesting: IS_TESTING,
  };

  initPromise = (async () => {
    try {
      await AdMob.initialize(options);
      await prepareConsent();
      ready = true;
    } catch (err) {
      console.warn('[ads] init failed:', err);
      ready = false;
    } finally {
      initPromise = null;
    }
  })();

  return initPromise;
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
      margin: 16,
      isTesting: IS_TESTING,
    });
  } catch (err) {
    console.warn('[ads] showBanner failed:', err);
    bannerVisible = false;
  }
}

export async function hideBanner(): Promise<void> {
  if (!active() || !bannerVisible) return;
  bannerVisible = false;
  try {
    await AdMob.removeBanner();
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
      isTesting: IS_TESTING,
    });
    await AdMob.showInterstitial();
  } catch (err) {
    // A failed load must never block the player.
    console.warn('[ads] interstitial failed:', err);
  }
}

export async function preloadRewardedAd(): Promise<void> {
  if (!active() || rewardedPrepared) return;
  await initAds();
  if (!ready) return;

  try {
    await AdMob.prepareRewardVideoAd({
      adId: UNITS.rewarded,
      isTesting: IS_TESTING,
    });
    rewardedPrepared = true;
  } catch (err) {
    console.warn('[ads] prepareRewardVideoAd failed:', err);
    rewardedPrepared = false;
  }
}

/**
 * Plays a rewarded video ad and resolves `true` only if the reward was earned.
 */
export async function showRewardedAd(): Promise<boolean> {
  if (!active()) {
    if (import.meta.env.DEV) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return true;
    }
    return false;
  }

  await initAds();
  if (!ready) return false;

  const handles: PluginListenerHandle[] = [];
  try {
    await hideBanner();
    if (!rewardedPrepared) {
      await AdMob.prepareRewardVideoAd({
        adId: UNITS.rewarded,
        isTesting: IS_TESTING,
      });
      rewardedPrepared = true;
    }

    let rewarded = false;
    const settled = new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (value: boolean): void => {
        if (done) return;
        done = true;
        resolve(value);
      };

      void (async () => {
        handles.push(
          await AdMob.addListener(RewardAdPluginEvents.Rewarded, (item) => {
            if (!item || item.amount > 0) rewarded = true;
          }),
          await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
            finish(rewarded);
          }),
          await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => {
            finish(false);
          }),
        );

        try {
          const item = await AdMob.showRewardVideoAd();
          if (item && item.amount > 0) rewarded = true;
        } catch (err) {
          console.warn('[ads] showRewardVideoAd failed:', err);
          finish(false);
        }
      })();
    });

    return await settled;
  } catch (err) {
    console.warn('[ads] rewarded ad failed:', err);
    return false;
  } finally {
    rewardedPrepared = false;
    await Promise.all(handles.map((handle) => handle.remove().catch(() => undefined)));
  }
}

/** Consumed by the settings screen so the label stays honest. */
export function adsLabel(): string {
  return t('adsNotice');
}
