import * as Keychain from 'react-native-keychain';
import { staffApi } from '../api/staff.api';
import { useAuthStore } from '../store/authStore';

const APP_RATING_SERVICE = 'ihms_app_rating_state';

export interface AppRatingState {
  punchInCount: number;
  hasRated: boolean;
  neverAskAgain: boolean;
  lastPromptedCount: number;
}

function getUserInfo(): { empCode: string; compCode: string } {
  const user = useAuthStore.getState().currentUser;
  const empCode = (user?.empCode || user?.username || '').trim().toUpperCase();
  const compCode = (user?.companyId || 'C01').trim() || 'C01';
  return { empCode, compCode };
}

/**
 * Loads current rating tracking state from Keychain, synced with server pay_mobile_app_settings.
 */
export async function getAppRatingState(): Promise<AppRatingState> {
  let localState: AppRatingState = {
    punchInCount: 0,
    hasRated: false,
    neverAskAgain: false,
    lastPromptedCount: 0,
  };

  try {
    const creds = await Keychain.getGenericPassword({ service: APP_RATING_SERVICE });
    if (creds && creds.password) {
      const parsed = JSON.parse(creds.password);
      localState = {
        punchInCount: Number(parsed.punchInCount || parsed.loginCount) || 0,
        hasRated: Boolean(parsed.hasRated),
        neverAskAgain: Boolean(parsed.neverAskAgain),
        lastPromptedCount: Number(parsed.lastPromptedCount) || 0,
      };
    }
  } catch {}

  const { empCode, compCode } = getUserInfo();
  if (empCode) {
    try {
      const res = await staffApi.mobileSettings({
        emp_code: empCode,
        comp_code: compCode,
        action: 'GET_SETTINGS',
      });
      const settings = res.data?.data || res.data;
      if (res.success && settings) {
        const merged: AppRatingState = {
          punchInCount: Math.max(localState.punchInCount, Number(settings.punch_in_count) || 0),
          hasRated: Boolean(Number(settings.has_rated_app) === 1) || localState.hasRated,
          neverAskAgain: Boolean(Number(settings.never_ask_rating) === 1) || localState.neverAskAgain,
          lastPromptedCount: localState.lastPromptedCount,
        };
        await saveAppRatingState(merged);
        return merged;
      }
    } catch {}
  }

  return localState;
}

/**
 * Saves rating tracking state into Keychain.
 */
async function saveAppRatingState(state: AppRatingState): Promise<void> {
  try {
    await Keychain.setGenericPassword('rating_state', JSON.stringify(state), {
      service: APP_RATING_SERVICE,
    });
  } catch {}
}

/**
 * Increments Punch IN counter after a successful shift punch IN (synced to server).
 * Returns true if the user has reached their 5th Punch IN (or every 10 punches thereafter if postponed)
 * and has not yet rated or dismissed permanently.
 */
export async function trackPunchInAndCheckPrompt(): Promise<{ shouldPrompt: boolean; currentCount: number }> {
  const current = await getAppRatingState();
  let nextCount = current.punchInCount + 1;
  let hasRated = current.hasRated;
  let neverAskAgain = current.neverAskAgain;

  const { empCode, compCode } = getUserInfo();
  if (empCode) {
    try {
      const res = await staffApi.mobileSettings({
        emp_code: empCode,
        comp_code: compCode,
        action: 'INCREMENT_PUNCH',
      });
      const settings = res.data?.data || res.data;
      if (res.success && settings) {
        if (typeof settings.punch_in_count === 'number') {
          nextCount = settings.punch_in_count;
        }
        if (settings.has_rated_app !== undefined) {
          hasRated = Number(settings.has_rated_app) === 1;
        }
        if (settings.never_ask_rating !== undefined) {
          neverAskAgain = Number(settings.never_ask_rating) === 1;
        }
      }
    } catch {}
  }

  if (hasRated || neverAskAgain) {
    await saveAppRatingState({ ...current, punchInCount: nextCount, hasRated, neverAskAgain });
    return { shouldPrompt: false, currentCount: nextCount };
  }

  // Trigger on exact 5th Punch IN, or every 10 punches thereafter if postponed
  const shouldPrompt = nextCount === 5 || (nextCount > 5 && (nextCount - current.lastPromptedCount) >= 10);

  const updated: AppRatingState = {
    ...current,
    punchInCount: nextCount,
    hasRated,
    neverAskAgain,
    lastPromptedCount: shouldPrompt ? nextCount : current.lastPromptedCount,
  };

  await saveAppRatingState(updated);
  return { shouldPrompt, currentCount: nextCount };
}

/**
 * Marks that user completed rating (e.g. redirected to Play Store or Complaint screen).
 */
export async function markAppAsRated(): Promise<void> {
  const current = await getAppRatingState();
  await saveAppRatingState({ ...current, hasRated: true });

  const { empCode, compCode } = getUserInfo();
  if (empCode) {
    try {
      await staffApi.mobileSettings({
        emp_code: empCode,
        comp_code: compCode,
        action: 'MARK_RATED',
        never_ask_rating: 0,
      });
    } catch {}
  }
}

/**
 * Marks that user chose "Don't ask again".
 */
export async function markNeverAskAgain(): Promise<void> {
  const current = await getAppRatingState();
  await saveAppRatingState({ ...current, neverAskAgain: true });

  const { empCode, compCode } = getUserInfo();
  if (empCode) {
    try {
      await staffApi.mobileSettings({
        emp_code: empCode,
        comp_code: compCode,
        action: 'MARK_RATED',
        never_ask_rating: 1,
      });
    } catch {}
  }
}
