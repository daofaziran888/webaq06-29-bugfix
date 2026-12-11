import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  claimStatusLabel,
  confirmClaimedRelease,
  createSeedState,
  decideInspection,
  evaluateSignoff,
  limitClaimToLineCheck,
  reclaimByGroup,
  runColumnRecheck,
  stopClaim,
  submitInspection,
  trialSignoff,
  type BriefingState,
} from './model'

const here = dirname(fileURLToPath(import.meta.url))
const summaryPath = join(here, '..', '..', 'scripts', 'scenario-fixtures.summary.json')

function rechecked(): BriefingState {
  return runColumnRecheck(createSeedState())
}

describe('场景种子与真实夹具一致', () => {
  it('坐标、行尾长度与哈希与 build-scenario-fixtures 产物一致', () => {
    const seed = createSeedState()
    const old = seed.releases.find((r) => r.id === 'REL-OLD')!
    const next = seed.releases.find((r) => r.id === 'REL-NEW')!
    expect(old.lineLength).toBe(710)
    expect(next.lineLength).toBe(1170)
    expect(seed.reports.map((r) => r.column)).toEqual([142, 734])
    expect(old.scriptSha256).toMatch(/^7f141ece/)
    expect(next.scriptSha256).toMatch(/^a2a108aa/)
    if (existsSync(summaryPath)) {
      const manifest = JSON.parse(readFileSync(summaryPath, 'utf8'))
      expect(manifest.reports.RPT_BR_01.column).toBe(142)
      expect(manifest.reports.RPT_BR_02.column).toBe(734)
      expect(manifest.releases[0].lineLength).toBe(710)
      expect(manifest.releases[1].lineLength).toBe(1170)
    }
  })
})

describe('列号核对矩阵', () => {
  it('两条首报 × 两份出件共四格，旧班 C2 越界且不带源码', () => {
    const state = rechecked()
    expect(state.checkRun?.cells).toHaveLength(4)
    const oldC2 = state.checkRun!.cells.find((c) => c.reportId === 'RPT-BR-02' && c.releaseId === 'REL-OLD')!
    expect(oldC2.verdict).toBe('out-of-range')
    expect(oldC2.message).toContain('止于 710')
    expect(oldC2.candidate?.ok).toBe(false)
    if (oldC2.candidate && !oldC2.candidate.ok) {
      expect(oldC2.candidate.error).toContain('越界首报不提供精确源码结论')
    }
    const oldC1 = state.checkRun!.cells.find((c) => c.reportId === 'RPT-BR-01' && c.releaseId === 'REL-OLD')!
    expect(oldC1.verdict).toBe('valid-candidate')
    expect(oldC1.candidate?.ok).toBe(true)
    if (oldC1.candidate?.ok) expect(oldC1.candidate.source.endsWith('brief-render.js')).toBe(true)
    const newC2 = state.checkRun!.cells.find((c) => c.reportId === 'RPT-BR-02' && c.releaseId === 'REL-NEW')!
    expect(newC2.verdict).toBe('valid-candidate')
  })

  it('核对不修改输入种子（纯函数）', () => {
    const seed = createSeedState()
    const snapshot = JSON.stringify(seed)
    runColumnRecheck(seed)
    expect(JSON.stringify(seed)).toBe(snapshot)
  })
})

describe('签结资格守卫', () => {
  it('初始状态试办签结被拦下：归属未回填、行检待受理', () => {
    const trial = evaluateSignoff(createSeedState(), 'FIX-BRIEF-0911')
    expect(trial.allowed).toBe(false)
    const failed = trial.conditions.filter((c) => !c.passed).map((c) => c.key)
    expect(failed).toContain('recheck')
    expect(failed).toContain('claimed-release')
    expect(failed).toContain('ownership')
    expect(failed).toContain('inspection-accepted')
  })

  it('正确路径：核对 → 受理原行检 → 原组确认旧班出件 → 签结成功并落结案依据', () => {
    let state = rechecked()
    state = decideInspection(state, 'INS-0911-R1', 'accepted', '行检与候选一致')
    state = confirmClaimedRelease(state, 'CL-0911', 'REL-OLD')
    const result = trialSignoff(state, 'FIX-BRIEF-0911')
    const repair = result.repairs[0]
    expect(repair.status).toBe('signed-off')
    expect(repair.closure?.releaseNo).toBe('BRIEF-OLD-0910')
    expect(repair.closure?.ownerGroupId).toBe('GRP-OLD')
    expect(repair.closure?.inspectionId).toBe('INS-0911-R1')
    expect(result.claims.find((c) => c.id === 'CL-0911')?.status).toBe('closed')
    expect(result.signoffTrials.at(-1)?.allowed).toBe(true)
  })

  it('错误归属路径：旧组确认拿到新版 → 不能签；由新组从原记录重领并沿用已受理行检后可签', () => {
    let state = rechecked()
    state = decideInspection(state, 'INS-0911-R1', 'accepted')
    state = confirmClaimedRelease(state, 'CL-0911', 'REL-NEW')
    let blocked = trialSignoff(state, 'FIX-BRIEF-0911')
    expect(blocked.repairs[0].status).toBe('open')
    const ownershipCondition = blocked.signoffTrials.at(-1)!.conditions.find((c) => c.key === 'ownership')!
    expect(ownershipCondition.passed).toBe(false)
    expect(ownershipCondition.detail).toContain('另一组')

    state = reclaimByGroup(state, 'FIX-BRIEF-0911', 'GRP-NEW')
    const reclaimClaim = state.claims.find((c) => c.reclaimOf === 'CL-0911')!
    expect(reclaimClaim.id).toBe('CL-0911-R1')
    // 新领单还没回填确证出件，仍不能签。
    expect(trialSignoff(state, 'FIX-BRIEF-0911').repairs[0].status).toBe('open')

    state = confirmClaimedRelease(state, reclaimClaim.id, 'REL-NEW')
    const signed = trialSignoff(state, 'FIX-BRIEF-0911')
    const repair = signed.repairs[0]
    expect(repair.status).toBe('signed-off')
    expect(repair.closure?.claimId).toBe(reclaimClaim.id)
    expect(repair.closure?.releaseNo).toBe('BRIEF-NEW-0911')
    expect(repair.closure?.carriedFromInspectionId).toBe('INS-0911-R1')
    expect(signed.inspections.find((i) => i.id === 'INS-0911-R1')?.carriedByClaimId).toBe(reclaimClaim.id)
  })

  it('限为行级检查后，原领取人提交结果也不能签完成', () => {
    let state = rechecked()
    state = decideInspection(state, 'INS-0911-R1', 'accepted')
    state = limitClaimToLineCheck(state, 'CL-0911')
    state = confirmClaimedRelease(state, 'CL-0911', 'REL-OLD')
    const result = trialSignoff(state, 'FIX-BRIEF-0911')
    expect(result.repairs[0].status).toBe('open')
    const policy = result.signoffTrials.at(-1)!.conditions.find((c) => c.key === 'policy')!
    expect(policy.passed).toBe(false)
    expect(policy.detail).toContain('行级检查')
    // 原领取人仍可提交检查结果。
    const withReturn = submitInspection(state, 'CL-0911', '补充行检：渲染标签降级现象复现。')
    expect(withReturn.inspections.at(-1)?.decision).toBe('pending')
  })

  it('行检被退回后不能直接结案；责任组重领并提交、受理新行检后才能签', () => {
    let state = rechecked()
    state = decideInspection(state, 'INS-0911-R1', 'returned', '行检缺少源码行佐证')
    state = confirmClaimedRelease(state, 'CL-0911', 'REL-OLD')
    let trial = trialSignoff(state, 'FIX-BRIEF-0911')
    expect(trial.repairs[0].status).toBe('open')
    expect(trial.signoffTrials.at(-1)!.conditions.find((c) => c.key === 'inspection-accepted')?.passed).toBe(false)

    state = stopClaim(state, 'CL-0911', '原领单归属待核')
    state = reclaimByGroup(state, 'FIX-BRIEF-0911', 'GRP-OLD')
    const newClaim = state.claims.find((c) => c.reclaimOf === 'CL-0911')!
    state = submitInspection(state, newClaim.id, '重领后行检：brief-render.js:13 集合大小写缺陷确认。')
    const newInspection = state.inspections.at(-1)!
    state = decideInspection(state, newInspection.id, 'accepted')
    state = confirmClaimedRelease(state, newClaim.id, 'REL-OLD')
    const signed = trialSignoff(state, 'FIX-BRIEF-0911')
    expect(signed.repairs[0].status).toBe('signed-off')
    expect(signed.repairs[0].closure?.inspectionId).toBe(newInspection.id)
  })

  it('待受理行检在列表状态中可被识别，且不能重复受理', () => {
    const seed = createSeedState()
    const pending = seed.inspections[0]
    expect(pending.decision).toBe('pending')
    expect(claimStatusLabel(seed.claims[0].status)).toBe('办理中')
    const accepted = decideInspection(seed, 'INS-0911-R1', 'accepted')
    expect(() => decideInspection(accepted, 'INS-0911-R1', 'returned')).toThrow(/已经/)
  })
})
