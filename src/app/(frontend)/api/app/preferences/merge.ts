/**
 * Pure merge for per-user UI preferences (Sprint 2, Stream B).
 *
 * Route-local on purpose: this is the only logic the preferences
 * route needs, and it is unit-tested in tests/ui-preferences.test.ts.
 * The stored value comes from the users collection's `uiPreferences`
 * JSON field, so it may be anything JSON can hold — including a
 * corrupt or legacy value written by an older client. Only a plain
 * object contributes stored keys, and only boolean values count for
 * either key; anything else is treated as absent (default false).
 * A patch only ever overrides the keys it sets with a boolean.
 */

export interface UiPreferencesState {
  tourSeen: boolean
  onboardingDismissed: boolean
  // Index signature so the state is assignable to the users
  // collection's `uiPreferences` JSON field type.
  [key: string]: boolean
}

export const DEFAULT_UI_PREFERENCES: UiPreferencesState = {
  tourSeen: false,
  onboardingDismissed: false,
}

function storedState(stored: unknown): { tourSeen?: boolean; onboardingDismissed?: boolean } {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
    return {}
  }
  const record = stored as Record<string, unknown>
  return {
    ...(typeof record.tourSeen === 'boolean' ? { tourSeen: record.tourSeen } : {}),
    ...(typeof record.onboardingDismissed === 'boolean'
      ? { onboardingDismissed: record.onboardingDismissed }
      : {}),
  }
}

export function mergeUiPreferences(
  stored: unknown,
  patch: Partial<UiPreferencesState>,
): UiPreferencesState {
  const merged: UiPreferencesState = { ...DEFAULT_UI_PREFERENCES }
  const base = storedState(stored)
  if (typeof base.tourSeen === 'boolean') merged.tourSeen = base.tourSeen
  if (typeof base.onboardingDismissed === 'boolean') merged.onboardingDismissed = base.onboardingDismissed
  if (typeof patch?.tourSeen === 'boolean') merged.tourSeen = patch.tourSeen
  if (typeof patch?.onboardingDismissed === 'boolean') merged.onboardingDismissed = patch.onboardingDismissed
  return merged
}
