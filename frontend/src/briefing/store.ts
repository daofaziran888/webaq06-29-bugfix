import { ref } from 'vue'

import {
  BRIEFING_STORAGE_KEY,
  createSeedState,
  type BriefingState,
} from './model'

function readState(): BriefingState {
  if (typeof window === 'undefined' || !window.localStorage) return createSeedState()
  const raw = window.localStorage.getItem(BRIEFING_STORAGE_KEY)
  if (!raw) {
    const seed = createSeedState()
    window.localStorage.setItem(BRIEFING_STORAGE_KEY, JSON.stringify(seed))
    return seed
  }
  try {
    const parsed = JSON.parse(raw) as BriefingState
    if (parsed && parsed.version === 1 && Array.isArray(parsed.releases) && Array.isArray(parsed.claims)) {
      return parsed
    }
  } catch {
    // 损坏的本地记录回落到演练种子，保证页面可打开。
  }
  const seed = createSeedState()
  window.localStorage.setItem(BRIEFING_STORAGE_KEY, JSON.stringify(seed))
  return seed
}

/** 简报处置台的单例响应式状态；所有状态流转都经过 model.ts 的纯函数。 */
const state = ref<BriefingState>(readState())

function persist(next: BriefingState): BriefingState {
  state.value = next
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(BRIEFING_STORAGE_KEY, JSON.stringify(next))
  }
  return next
}

export function useBriefingStore() {
  return {
    state,
    commit: persist,
    reset(): BriefingState {
      return persist(createSeedState())
    },
  }
}
