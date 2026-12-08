import { describe, expect, it } from 'vitest'

import { mergeUiPreferences } from '../src/app/(frontend)/api/app/preferences/merge'
import { uiPreferencesSchema } from '../src/lib/validation'

describe('mergeUiPreferences', () => {
  it('defaults both keys to false when nothing is stored', () => {
    expect(mergeUiPreferences(undefined, {})).toEqual({ tourSeen: false, onboardingDismissed: false })
    expect(mergeUiPreferences(null, {})).toEqual({ tourSeen: false, onboardingDismissed: false })
  })

  it('preserves stored values when the patch is empty', () => {
    expect(mergeUiPreferences({ tourSeen: true }, {})).toEqual({
      tourSeen: true,
      onboardingDismissed: false,
    })
    expect(mergeUiPreferences({ tourSeen: true, onboardingDismissed: true }, {})).toEqual({
      tourSeen: true,
      onboardingDismissed: true,
    })
  })

  it('merges partial patches without clearing the other key', () => {
    expect(mergeUiPreferences({ tourSeen: true }, { onboardingDismissed: true })).toEqual({
      tourSeen: true,
      onboardingDismissed: true,
    })
    expect(mergeUiPreferences({ tourSeen: true, onboardingDismissed: true }, { tourSeen: false })).toEqual({
      tourSeen: false,
      onboardingDismissed: true,
    })
  })

  it('treats non-object stored values as an empty object', () => {
    for (const corrupt of ['seen', 1, true, ['tourSeen'], 42]) {
      expect(mergeUiPreferences(corrupt, {})).toEqual({ tourSeen: false, onboardingDismissed: false })
      expect(mergeUiPreferences(corrupt, { tourSeen: true })).toEqual({
        tourSeen: true,
        onboardingDismissed: false,
      })
    }
  })

  it('ignores non-boolean stored values and unknown stored keys', () => {
    expect(
      mergeUiPreferences({ tourSeen: 'yes', onboardingDismissed: 1, somethingElse: true }, {}),
    ).toEqual({ tourSeen: false, onboardingDismissed: false })
  })

  it('ignores non-boolean patch values', () => {
    expect(
      mergeUiPreferences(
        {},
        { tourSeen: 'yes' as unknown as boolean, onboardingDismissed: 1 as unknown as boolean },
      ),
    ).toEqual({ tourSeen: false, onboardingDismissed: false })
  })
})

describe('uiPreferencesSchema', () => {
  it('accepts partial patches', () => {
    expect(uiPreferencesSchema.safeParse({ tourSeen: true }).success).toBe(true)
    expect(uiPreferencesSchema.safeParse({ onboardingDismissed: false }).success).toBe(true)
    expect(uiPreferencesSchema.safeParse({}).success).toBe(true)
  })

  it('rejects unknown keys', () => {
    expect(uiPreferencesSchema.safeParse({ tourSeen: true, userId: 'someone-else' }).success).toBe(false)
    expect(uiPreferencesSchema.safeParse({ id: 'someone-else', tourSeen: true }).success).toBe(false)
    expect(uiPreferencesSchema.safeParse({ tourSeen: true, admin: true }).success).toBe(false)
  })

  it('rejects non-boolean values', () => {
    expect(uiPreferencesSchema.safeParse({ tourSeen: 'yes' }).success).toBe(false)
    expect(uiPreferencesSchema.safeParse({ onboardingDismissed: 1 }).success).toBe(false)
  })
})
