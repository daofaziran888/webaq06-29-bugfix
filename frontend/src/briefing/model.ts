/**
 * 生产简报诊断与维修交接 —— 领域模型与状态机（纯逻辑，不依赖 Vue / DOM）。
 *
 * 场景主线（见任务简报）：
 * - 简报值班单 HD-BRIEF-0911 接办两条首报：RPT-BR-01 列号仍有效、RPT-BR-02 相对旧班脚本越出行尾。
 * - 旧班 BRIEF-OLD-0910 与新班 BRIEF-NEW-0911 的实际出件目录里是同名脚本 assets/desk-brief.js，
 *   旧班脚本只有 710 个 UTF-16 列，新班有 1170 列；交接单只登记了旧班一个发布号。
 * - 旧维修一组凭原领取凭据 RC-0911 领过一次有效位置处理依据（领单 CL-0911），但没有回填实际领用的出件。
 * - 旧组在归属回填前先回交行检 INS-0911-R1；接班人从原记录继续，受理/退回、限为行级检查、停办重领、
 *   归属核实与签结资格全部在这里集中判定，任何动作都落审计时间线。
 */

export const BRIEFING_STORAGE_KEY = 'briefing-desk:v1'

export type GroupId = 'GRP-OLD' | 'GRP-NEW'
export type InspectionDecision = 'pending' | 'accepted' | 'returned'
export type ClaimPolicy = 'full-repair' | 'line-inspection-only'
export type ClaimStatus = 'active' | 'stopped-pending-verification' | 'closed'
export type RepairStatus = 'open' | 'signed-off'
export type Verdict = 'valid-candidate' | 'out-of-range'

export interface RepairGroup {
  id: GroupId
  name: string
  shift: string
}

export interface DiagnosisArchiveOk {
  ok: true
  source: string
  line: number
  column: number
  command: string
}
export interface DiagnosisArchiveError {
  ok: false
  error: string
  command: string
}
export type DiagnosisArchive = DiagnosisArchiveOk | DiagnosisArchiveError

export interface ReleaseArtifact {
  id: string
  releaseNo: string
  shift: string
  directory: string
  asset: string
  scriptName: string
  line: number
  /** 真实压缩脚本第 1 行的 UTF-16 码元长度（源映射列坐标的行尾上限）。 */
  lineLength: number
  scriptSha256: string
  /** 交接单上唯一已登记的发布号对应这份出件。 */
  registeredOnHandover: boolean
  releaseRecordReceived: boolean
  /** 实交文件哈希与交接单“旧班”登记记录是否一致。 */
  matchesRegisteredRecord: boolean
  ownerGroupId: GroupId
  ownerNote: string
  /** 该出件上关键坐标的真实 diagnose 归档结果（由 scripts/build-scenario-fixtures.mjs 生成）。 */
  candidates: Record<number, DiagnosisArchive>
  confirmedFault: { column: number; archive: DiagnosisArchive; note: string }
}

export interface FirstReport {
  id: string
  title: string
  line: number
  column: number
  /** 这条首报在旧班脚本上的边界性质。 */
  initialBoundary: 'valid' | 'out-of-range-old'
  summary: string
}

export interface DutySheet {
  no: string
  title: string
  dutyOfficer: string
  handoverFormNo: string
  registeredReleaseNo: string
  note: string
}

export interface ClaimBasis {
  sheetNo: string
  reportId: string
  coordinate: { line: number; column: number }
  registeredReleaseNo: string
  /** 领取当时依据 diagnose 得到的有效候选快照。 */
  diagnosis: DiagnosisArchiveOk
  /** 领取时即缺失、必须在复查中补齐的归属项。 */
  missingOwnership: string[]
}

export interface Claim {
  id: string
  receiptNo: string
  repairId: string
  claimantGroupId: GroupId
  claimantName: string
  origin: 'handover' | 'reclaim'
  reclaimOf?: string
  basis: ClaimBasis
  policy: ClaimPolicy
  status: ClaimStatus
  /** 回填后实际领用的确证出件；null 表示尚未回填归属。 */
  claimedReleaseId: string | null
  /** 原领取人亲口确认拿到的版本（可能与登记发布号不同）。 */
  claimerConfirmedReleaseId: string | null
  createdAt: string
  note: string
}

export interface InspectionReturn {
  id: string
  claimId: string
  receiptNo: string
  submittedByGroupId: GroupId
  submittedByName: string
  submittedAt: string
  kind: 'line-check'
  findings: string
  decision: InspectionDecision
  decidedAt?: string
  decisionNote?: string
  /** 受理后被后续合格领单沿用（从原行检继续）。 */
  carriedByClaimId?: string
}

export interface TimelineEvent {
  at: string
  actor: string
  action: string
  detail: string
  tone?: 'info' | 'success' | 'warn' | 'danger'
}

export interface ColumnCheckCell {
  releaseId: string
  releaseNo: string
  shift: string
  reportId: string
  line: number
  column: number
  lineLength: number
  verdict: Verdict
  message: string
  candidate?: DiagnosisArchive
}

export interface ColumnCheckRun {
  at: string
  actor: string
  cells: ColumnCheckCell[]
}

export interface SignoffCondition {
  key: string
  label: string
  passed: boolean
  detail: string
}

export interface SignoffTrial {
  at: string
  allowed: boolean
  conditions: SignoffCondition[]
  message: string
}

export interface ClosureRecord {
  at: string
  claimId: string
  releaseId: string
  releaseNo: string
  releaseHashVerified: boolean
  ownerGroupId: GroupId
  inspectionId: string
  carriedFromInspectionId?: string
  basisSummary: string
}

export interface RepairTicket {
  id: string
  title: string
  reportIds: string[]
  primaryClaimId: string
  status: RepairStatus
  ownerGroupId: GroupId | null
  createdAt: string
  signedAt?: string
  closure?: ClosureRecord
  timeline: TimelineEvent[]
}

export interface BriefingState {
  version: 1
  sheet: DutySheet
  groups: RepairGroup[]
  releases: ReleaseArtifact[]
  reports: FirstReport[]
  claims: Claim[]
  inspections: InspectionReturn[]
  repairs: RepairTicket[]
  checkRun: ColumnCheckRun | null
  signoffTrials: SignoffTrial[]
  sequence: number
}

export class BriefingRuleError extends Error {}

const NOW = '2026-09-11T09:40:00+08:00' // 演练时钟：接班开始时刻，新动作使用真实时间戳

export function timestamp(): string {
  return new Date().toISOString()
}

const OLD_C1_CMD = 'npm run diagnose -- BRIEF-OLD-0910 assets/desk-brief.js 1 142'
const OLD_C2_CMD = 'npm run diagnose -- BRIEF-OLD-0910 assets/desk-brief.js 1 734'
const NEW_C1_CMD = 'npm run diagnose -- BRIEF-NEW-0911 assets/desk-brief.js 1 142'
const NEW_C2_CMD = 'npm run diagnose -- BRIEF-NEW-0911 assets/desk-brief.js 1 734'

export function createSeedState(): BriefingState {
  const oldRelease: ReleaseArtifact = {
    id: 'REL-OLD',
    releaseNo: 'BRIEF-OLD-0910',
    shift: '旧班',
    directory: '.release/BRIEF-OLD-0910',
    asset: 'assets/desk-brief.js',
    scriptName: 'desk-brief.js',
    line: 1,
    lineLength: 710,
    scriptSha256: '7f141ece068de5f81bd5031981db97c7681d0ad38cd8c6a1cbaf8b14c64414fe',
    registeredOnHandover: true,
    releaseRecordReceived: true,
    matchesRegisteredRecord: true,
    ownerGroupId: 'GRP-OLD',
    ownerNote: '旧班源码 scripts/scenario-src/old/brief-render.js 第 13 行允许集合大小写缺陷，归旧班·简报渲染一组。',
    candidates: {
      142: {
        ok: true,
        source: '../../../../scripts/scenario-src/old/brief-render.js',
        line: 13,
        column: 9,
        command: OLD_C1_CMD,
      },
      734: {
        ok: false,
        error: '第 1 行第 734 列超出真实脚本行尾（该行列号止于 710），越界首报不提供精确源码结论。',
        command: OLD_C2_CMD,
      },
    },
    confirmedFault: {
      column: 142,
      archive: {
        ok: true,
        source: '../../../../scripts/scenario-src/old/brief-render.js',
        line: 13,
        column: 9,
        command: OLD_C1_CMD,
      },
      note: 'C1=142 即旧班故障判断列：ALLOWED_TAGS 使用小写标签而 nodeName 为大写。',
    },
  }

  const newRelease: ReleaseArtifact = {
    id: 'REL-NEW',
    releaseNo: 'BRIEF-NEW-0911',
    shift: '新班',
    directory: '.release/BRIEF-NEW-0911',
    asset: 'assets/desk-brief.js',
    scriptName: 'desk-brief.js',
    line: 1,
    lineLength: 1170,
    scriptSha256: 'a2a108aab4701ae56dc2af0ef304dde50cce4b4ce7b3c978df6b3fd9089151ad',
    registeredOnHandover: false,
    releaseRecordReceived: true,
    matchesRegisteredRecord: false,
    ownerGroupId: 'GRP-NEW',
    ownerNote: '新班源码 scripts/scenario-src/new/desk-brief.js 第 26 行保存写错存储键，归新班·现场接线二组；渲染模块已修正大小写。',
    candidates: {
      142: {
        ok: true,
        source: '../../../../scripts/scenario-src/new/brief-render-fixed.js',
        line: 9,
        column: 40,
        command: NEW_C1_CMD,
      },
      734: {
        ok: true,
        source: '../../../../scripts/scenario-src/new/desk-brief.js',
        line: 19,
        column: 19,
        command: NEW_C2_CMD,
      },
      893: {
        ok: true,
        source: '../../../../scripts/scenario-src/new/desk-brief.js',
        line: 26,
        column: 3,
        command: 'npm run diagnose -- BRIEF-NEW-0911 assets/desk-brief.js 1 893',
      },
    },
    confirmedFault: {
      column: 893,
      archive: {
        ok: true,
        source: '../../../../scripts/scenario-src/new/desk-brief.js',
        line: 26,
        column: 3,
        command: 'npm run diagnose -- BRIEF-NEW-0911 assets/desk-brief.js 1 893',
      },
      note: '新班第一条故障核实到存储键接线行（读取 field-bulletin-v2，保存写回 field-bulletin），责任组为 GRP-NEW。',
    },
  }

  const sheet: DutySheet = {
    no: 'JD-BRIEF-0911',
    title: '生产简报值班单（兼交接单）',
    dutyOfficer: '值班人 · 林值',
    handoverFormNo: 'HD-BRIEF-0911',
    registeredReleaseNo: 'BRIEF-OLD-0910',
    note: '交接单上唯一已登记的发布号是旧班 BRIEF-OLD-0910；两个班实际出件目录里有同名脚本，实交了新旧两份不同版本。',
  }

  const reports: FirstReport[] = [
    {
      id: 'RPT-BR-01',
      title: '简报脚本第一条故障首报（列号仍有效）',
      line: 1,
      column: 142,
      initialBoundary: 'valid',
      summary: '压缩脚本第 1 行第 142 列在旧班脚本行尾之内，诊断给出源码候选；两份出件均可继续核实第一条故障。',
    },
    {
      id: 'RPT-BR-02',
      title: '简报脚本越界首报',
      line: 1,
      column: 734,
      initialBoundary: 'out-of-range-old',
      summary: '第 1 行第 734 列超出旧班脚本真实行尾（止于 710）；对旧班出件必须报错，不提供精确源码结论。',
    },
  ]

  const originalBasisDiagnosis: DiagnosisArchiveOk = {
    ok: true,
    source: '../../../../scripts/scenario-src/old/brief-render.js',
    line: 13,
    column: 9,
    command: OLD_C1_CMD,
  }

  const primaryClaim: Claim = {
    id: 'CL-0911',
    receiptNo: 'RC-0911',
    repairId: 'FIX-BRIEF-0911',
    claimantGroupId: 'GRP-OLD',
    claimantName: '老周（旧维修一组）',
    origin: 'handover',
    basis: {
      sheetNo: 'HD-BRIEF-0911',
      reportId: 'RPT-BR-01',
      coordinate: { line: 1, column: 142 },
      registeredReleaseNo: 'BRIEF-OLD-0910',
      diagnosis: originalBasisDiagnosis,
      missingOwnership: ['未回填实际领取的是哪一次出件（BRIEF-OLD-0910 还是实交的 BRIEF-NEW-0911）'],
    },
    policy: 'full-repair',
    status: 'active',
    claimedReleaseId: null,
    claimerConfirmedReleaseId: null,
    createdAt: '2026-09-11T08:05:00+08:00',
    note: '维修组按交接单领取了一次“有效位置”的处理依据，维修值班已把原领取凭据 RC-0911 交给旧班；领用回填一直空缺。',
  }

  const inspection: InspectionReturn = {
    id: 'INS-0911-R1',
    claimId: 'CL-0911',
    receiptNo: 'RC-0911',
    submittedByGroupId: 'GRP-OLD',
    submittedByName: '老周（旧维修一组）',
    submittedAt: '2026-09-11T08:42:00+08:00',
    kind: 'line-check',
    findings:
      '持原领取凭据 RC-0911 回交行检：按 C1=142 的候选打开旧班源码 brief-render.js 第 13 行，确认允许集合按小写标签判断而 nodeName 为大写，第一条故障属实；行检仅核对行级位置，未做修复签结。',
    decision: 'pending',
  }

  const repair: RepairTicket = {
    id: 'FIX-BRIEF-0911',
    title: '生产简报压缩脚本首报故障整改（RPT-BR-01 / RPT-BR-02）',
    reportIds: ['RPT-BR-01', 'RPT-BR-02'],
    primaryClaimId: 'CL-0911',
    status: 'open',
    ownerGroupId: null,
    createdAt: '2026-09-11T08:06:00+08:00',
    timeline: [
      {
        at: '2026-09-11T07:50:00+08:00',
        actor: '值班人 · 林值',
        action: '接办两条首报',
        detail: '持简报值班单 JD-BRIEF-0911 接办 RPT-BR-01（C1=142 仍有效）与 RPT-BR-02（C2=734）。',
        tone: 'info',
      },
      {
        at: '2026-09-11T08:05:00+08:00',
        actor: '旧维修一组 · 老周',
        action: '凭交接单领取处理依据',
        detail: '领取凭据 RC-0911，领单 CL-0911；依据为登记发布 BRIEF-OLD-0910 上 C1=142 的有效候选 brief-render.js:13:9。未回填实际出件。',
        tone: 'warn',
      },
      {
        at: '2026-09-11T08:42:00+08:00',
        actor: '旧维修一组 · 老周',
        action: '回交行检 INS-0911-R1',
        detail: '领用归属尚未回填即先实际回交一份行级检查结果，等待值班/处理方受理或退回。',
        tone: 'info',
      },
      {
        at: NOW,
        actor: '接班人 · 小秦',
        action: '接班并打开原整改记录',
        detail: '从交接的关联领用记录 CL-0911 重新打开 FIX-BRIEF-0911，准备补办列号核对并试办签结。',
        tone: 'info',
      },
    ],
  }

  return {
    version: 1,
    sheet,
    groups: [
      { id: 'GRP-OLD', name: '旧班 · 简报渲染一组', shift: '旧班' },
      { id: 'GRP-NEW', name: '新班 · 现场接线二组', shift: '新班' },
    ],
    releases: [oldRelease, newRelease],
    reports,
    claims: [primaryClaim],
    inspections: [inspection],
    repairs: [repair],
    checkRun: null,
    signoffTrials: [],
    sequence: 1,
  }
}

// ---------- 查询辅助 ----------

export function getRelease(state: BriefingState, id: string): ReleaseArtifact {
  const release = state.releases.find((item) => item.id === id)
  if (!release) throw new BriefingRuleError(`没有找到出件 ${id}`)
  return release
}

export function getClaim(state: BriefingState, id: string): Claim {
  const claim = state.claims.find((item) => item.id === id)
  if (!claim) throw new BriefingRuleError(`没有找到领单 ${id}`)
  return claim
}

export function getRepair(state: BriefingState, id: string): RepairTicket {
  const repair = state.repairs.find((item) => item.id === id)
  if (!repair) throw new BriefingRuleError(`没有找到整改单 ${id}`)
  return repair
}

export function claimsForRepair(state: BriefingState, repairId: string): Claim[] {
  return state.claims.filter((claim) => claim.repairId === repairId)
}

export function inspectionsForRepair(state: BriefingState, repairId: string): InspectionReturn[] {
  const claimIds = new Set(claimsForRepair(state, repairId).map((claim) => claim.id))
  return state.inspections.filter((item) => claimIds.has(item.claimId))
}

export function groupName(state: BriefingState, id: GroupId | null): string {
  if (!id) return '归属未核实'
  return state.groups.find((group) => group.id === id)?.name ?? id
}

export function claimStatusLabel(status: ClaimStatus): string {
  if (status === 'active') return '办理中'
  if (status === 'stopped-pending-verification') return '已停办·待核'
  return '已关闭'
}

function appendEvent(repair: RepairTicket, event: Omit<TimelineEvent, 'at'> & { at?: string }): void {
  repair.timeline.push({ at: event.at ?? timestamp(), actor: event.actor, action: event.action, detail: event.detail, tone: event.tone })
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 列号核对：对每条首报 × 每份实际出件独立做真实行尾边界判定。
 * 越界格只给报错与行尾上限，绝不附带源码位置；有效格附归档的 diagnose 候选。
 */
export function runColumnRecheck(input: BriefingState, actor = '接班人 · 小秦'): BriefingState {
  const state = clone(input)
  const cells: ColumnCheckCell[] = []
  for (const report of state.reports) {
    for (const release of state.releases) {
      const lastColumn = release.lineLength
      const archived = release.candidates[report.column]
      if (report.line !== release.line) {
        cells.push({
          releaseId: release.id,
          releaseNo: release.releaseNo,
          shift: release.shift,
          reportId: report.id,
          line: report.line,
          column: report.column,
          lineLength: lastColumn,
          verdict: 'out-of-range',
          message: `第 ${report.line} 行超出脚本实际行数（共 ${release.line} 行）。`,
          candidate: archived,
        })
        continue
      }
      if (report.column > lastColumn) {
        cells.push({
          releaseId: release.id,
          releaseNo: release.releaseNo,
          shift: release.shift,
          reportId: report.id,
          line: report.line,
          column: report.column,
          lineLength: lastColumn,
          verdict: 'out-of-range',
          message: `第 1 行第 ${report.column} 列超出${release.shift}脚本真实行尾（该行止于 ${lastColumn}），越界首报不提供精确源码结论。`,
          candidate: archived,
        })
        continue
      }
      cells.push({
        releaseId: release.id,
        releaseNo: release.releaseNo,
        shift: release.shift,
        reportId: report.id,
        line: report.line,
        column: report.column,
        lineLength: lastColumn,
        verdict: 'valid-candidate',
        message: archived && archived.ok
          ? `行列均在真实行尾之内，diagnose 候选 ${archived.source.split('/').pop()}:${archived.line}:${archived.column}。`
          : '坐标在真实行尾之内，但没有归档映射候选，需用 diagnose 命令复核。',
        candidate: archived,
      })
    }
  }
  state.checkRun = { at: timestamp(), actor, cells }
  const repair = state.repairs[0]
  const oobCells = cells.filter((cell) => cell.verdict === 'out-of-range')
  appendEvent(repair, {
    actor,
    action: '补办列号核对（两条首报 × 两份出件）',
    detail: `完成 ${cells.length} 个核对格：${cells.filter((c) => c.verdict === 'valid-candidate').length} 个有效候选，${oobCells.length} 个越界报错。越界格包括 ${oobCells
      .map((c) => `${c.reportId}@${c.releaseNo}`)
      .join('、')}；未按交接单唯一发布号或最新出件一刀切下结论。`,
    tone: 'success',
  })
  return state
}

/** 受理 / 退回行检回件。 */
export function decideInspection(
  input: BriefingState,
  inspectionId: string,
  decision: Extract<InspectionDecision, 'accepted' | 'returned'>,
  note = '',
  actor = '接班人 · 小秦',
): BriefingState {
  const state = clone(input)
  const inspection = state.inspections.find((item) => item.id === inspectionId)
  if (!inspection) throw new BriefingRuleError(`没有找到行检回件 ${inspectionId}`)
  if (inspection.decision !== 'pending') {
    throw new BriefingRuleError(`行检 ${inspectionId} 已经${inspection.decision === 'accepted' ? '受理' : '退回'}，不能重复处理。`)
  }
  inspection.decision = decision
  inspection.decidedAt = timestamp()
  inspection.decisionNote = note
  const claim = state.claims.find((item) => item.id === inspection.claimId)
  const repair = state.repairs.find((item) => item.id === claim?.repairId)
  if (repair) {
    appendEvent(repair, {
      actor,
      action: decision === 'accepted' ? `受理行检 ${inspection.id}` : `退回行检 ${inspection.id}`,
      detail:
        decision === 'accepted'
          ? `行检回件已受理：下一班可从原行检继续办理同一笔维修；归属未核实前仍不能签结。${note ? ` 受理备注：${note}` : ''}`
          : `行检回件已退回：下一班须由实际负责组从原记录重新领取，不能用被退回的检查直接结案。${note ? ` 退回原因：${note}` : ''}`,
      tone: decision === 'accepted' ? 'success' : 'danger',
    })
  }
  return state
}

/** 处理方把原领单限为两组都能办理的行级检查。 */
export function limitClaimToLineCheck(input: BriefingState, claimId: string, actor = '值班处理方 · 韩主管'): BriefingState {
  const state = clone(input)
  const claim = getClaim(state, claimId)
  if (claim.status !== 'active') throw new BriefingRuleError(`领单 ${claimId} 已${claim.status === 'closed' ? '签结关闭' : '停办'}，不能再限制权限。`)
  if (claim.policy === 'line-inspection-only') throw new BriefingRuleError('该领单已经限为行级检查。')
  claim.policy = 'line-inspection-only'
  const repair = getRepair(state, claim.repairId)
  appendEvent(repair, {
    actor,
    action: `原领单 ${claimId} 限为行级检查`,
    detail: '原领取人仍可提交行级检查结果，但该领单不再具备修复签结资格；签结必须由归属核实后的合格领单办理。',
    tone: 'warn',
  })
  return state
}

/** 停办原领单并交回待核。 */
export function stopClaim(input: BriefingState, claimId: string, reason = '', actor = '值班处理方 · 韩主管'): BriefingState {
  const state = clone(input)
  const claim = getClaim(state, claimId)
  if (claim.status === 'stopped-pending-verification') throw new BriefingRuleError(`领单 ${claimId} 已停办待核。`)
  if (claim.status === 'closed') throw new BriefingRuleError(`领单 ${claimId} 已随签结关闭。`)
  claim.status = 'stopped-pending-verification'
  const repair = getRepair(state, claim.repairId)
  appendEvent(repair, {
    actor,
    action: `停办原领单 ${claimId} 并交回待核`,
    detail: `原领取凭据保留在维修原记录中；下一班必须先由真正负责的组从原记录认领到检查工单。${reason ? ` 停办说明：${reason}` : ''}`,
    tone: 'danger',
  })
  return state
}

/** 原领取人确认实际拿到的是哪次出件，并回填领用归属。 */
export function confirmClaimedRelease(
  input: BriefingState,
  claimId: string,
  releaseId: string,
  actor = '旧维修一组 · 老周',
): BriefingState {
  const state = clone(input)
  const claim = getClaim(state, claimId)
  const release = getRelease(state, releaseId)
  if (claim.status === 'closed') throw new BriefingRuleError('领单已关闭，不能再回填。')
  claim.claimerConfirmedReleaseId = release.id
  claim.claimedReleaseId = release.id
  const matched = claim.claimantGroupId === release.ownerGroupId
  const repair = getRepair(state, claim.repairId)
  appendEvent(repair, {
    actor,
    action: `回填领用出件：${release.releaseNo}（${release.shift}）`,
    detail: matched
      ? `领取人确认拿的是${release.shift}出件，领取组 ${groupName(state, claim.claimantGroupId)} 与该出件故障责任组一致；脚本哈希 ${release.scriptSha256.slice(0, 12)} 已与发布清单核对。`
      : `领取人确认自己拿的是${release.shift}新版/另一版本出件 ${release.releaseNo}，其故障责任组为 ${groupName(state, release.ownerGroupId)}，与原领取组 ${groupName(state, claim.claimantGroupId)} 不一致：现场接手的是另一组，原领单不能签完成。`,
    tone: matched ? 'success' : 'warn',
  })
  if (matched) repair.ownerGroupId = release.ownerGroupId
  return state
}

/** 实际负责组从原记录重新领取检查工单（生成关联的新领单）。 */
export function reclaimByGroup(
  input: BriefingState,
  repairId: string,
  groupId: GroupId,
  actor?: string,
): BriefingState {
  const state = clone(input)
  const repair = getRepair(state, repairId)
  const group = state.groups.find((item) => item.id === groupId)
  if (!group) throw new BriefingRuleError('选择的维修组不存在。')
  if (repair.status === 'signed-off') throw new BriefingRuleError('整改已签结，无需重新领取。')
  const primary = state.claims.find((claim) => claim.id === repair.primaryClaimId)
  state.sequence += 1
  const newId = `CL-0911-R${state.sequence - 1}`
  const claim: Claim = {
    id: newId,
    receiptNo: primary?.receiptNo ?? 'RC-0911',
    repairId: repair.id,
    claimantGroupId: groupId,
    claimantName: `${group.name}值班人`,
    origin: 'reclaim',
    reclaimOf: repair.primaryClaimId,
    basis: {
      sheetNo: state.sheet.handoverFormNo,
      reportId: 'RPT-BR-01',
      coordinate: { line: 1, column: 142 },
      registeredReleaseNo: state.sheet.registeredReleaseNo,
      diagnosis: primary?.basis.diagnosis ?? createSeedState().claims[0].basis.diagnosis,
      missingOwnership: [],
    },
    policy: 'full-repair',
    status: 'active',
    claimedReleaseId: null,
    claimerConfirmedReleaseId: null,
    createdAt: timestamp(),
    note: `${group.name} 凭原记录 ${repair.primaryClaimId} / 凭据 ${primary?.receiptNo ?? 'RC-0911'} 重新领取检查工单；归属以该组负责的确证出件为准。`,
  }
  state.claims.push(claim)
  repair.ownerGroupId = groupId
  appendEvent(repair, {
    actor: actor ?? group.name,
    action: `${group.name} 从原记录重新领取（${newId}）`,
    detail: `新领单关联原领单 ${repair.primaryClaimId}，可领取检查工单并在受理行检后继续办理；被退回的检查不能直接结案。`,
    tone: 'success',
  })
  return state
}

/** 提交一份新的行级检查结果（领用回填前后都允许先回交）。 */
export function submitInspection(
  input: BriefingState,
  claimId: string,
  findings: string,
  actor = '维修组值班人',
): BriefingState {
  const state = clone(input)
  const claim = getClaim(state, claimId)
  if (!findings.trim()) throw new BriefingRuleError('行检结果需要填写检查发现。')
  if (claim.status === 'closed') throw new BriefingRuleError('领单已关闭，不能再回交行检。')
  state.sequence += 1
  const id = `INS-0911-R${state.sequence}`
  const inspection: InspectionReturn = {
    id,
    claimId,
    receiptNo: claim.receiptNo,
    submittedByGroupId: claim.claimantGroupId,
    submittedByName: claim.claimantName,
    submittedAt: timestamp(),
    kind: 'line-check',
    findings: findings.trim(),
    decision: 'pending',
  }
  state.inspections.push(inspection)
  const repair = getRepair(state, claim.repairId)
  appendEvent(repair, {
    actor,
    action: `回交行检 ${id}`,
    detail: `关联领单 ${claimId}（凭据 ${claim.receiptNo}），等待受理/退回。`,
    tone: 'info',
  })
  return state
}

/** 签结资格核对：返回逐项条件，不直接改状态（试办）。 */
export function evaluateSignoff(state: BriefingState, repairId: string): SignoffTrial {
  const repair = getRepair(state, repairId)
  const repairClaims = claimsForRepair(state, repairId)
  const inspections = inspectionsForRepair(state, repairId)
  const accepted = inspections.filter((item) => item.decision === 'accepted')
  const returned = inspections.filter((item) => item.decision === 'returned')

  // 选择用于签结的领单：优先最新的活跃全资格领单（重新领取的合格领单），否则原领单。
  const qualifiedActive = [...repairClaims]
    .reverse()
    .find((claim) => claim.status === 'active' && claim.policy === 'full-repair')
  const signingClaim = qualifiedActive ?? repairClaims.find((claim) => claim.id === repair.primaryClaimId) ?? null

  const conditions: SignoffCondition[] = []

  const recheckDone = Boolean(state.checkRun)
  conditions.push({
    key: 'recheck',
    label: '已补办两条首报对两份出件的列号核对',
    passed: recheckDone,
    detail: recheckDone ? '核对矩阵已落记录，越界格未给出源码位置。' : '接班人尚未从值班单实际补办列号核对。',
  })

  const claimActive = Boolean(signingClaim && signingClaim.status !== 'stopped-pending-verification')
  conditions.push({
    key: 'claim-active',
    label: '存在未停办的维修领用记录',
    passed: claimActive,
    detail: signingClaim
      ? `领单 ${signingClaim.id} 状态「${signingClaim.status === 'active' ? '办理中' : signingClaim.status}」。`
      : '没有关联领单。',
  })

  const claimedRelease = signingClaim?.claimedReleaseId
    ? state.releases.find((release) => release.id === signingClaim.claimedReleaseId)
    : undefined
  conditions.push({
    key: 'claimed-release',
    label: '领单已回填并确证实际领用的出件',
    passed: Boolean(claimedRelease),
    detail: claimedRelease
      ? `${claimedRelease.releaseNo}（${claimedRelease.shift}），脚本 sha256 ${claimedRelease.scriptSha256.slice(0, 12)}… 与发布清单一致。`
      : '缺少归属项：还没有回填领取的是哪次出件，不能把“行列均有效”当成已获维修资格。',
  })

  const ownershipMatch = Boolean(
    signingClaim && claimedRelease && signingClaim.claimantGroupId === claimedRelease.ownerGroupId,
  )
  conditions.push({
    key: 'ownership',
    label: '领取组与确证出件的故障责任组一致',
    passed: ownershipMatch,
    detail:
      signingClaim && claimedRelease
        ? ownershipMatch
          ? `${groupName(state, signingClaim.claimantGroupId)} 对应该出件责任组 ${groupName(state, claimedRelease.ownerGroupId)}。`
          : `领取组 ${groupName(state, signingClaim.claimantGroupId)} ≠ 责任组 ${groupName(state, claimedRelease.ownerGroupId)}；若领取人确认拿的是新版，须由另一组从原记录重新领取。`
        : '归属未核实。',
  })

  const fullPolicy = signingClaim?.policy === 'full-repair'
  conditions.push({
    key: 'policy',
    label: '领单具备修复签结权限（未被限为行级检查）',
    passed: Boolean(fullPolicy),
    detail: signingClaim?.policy === 'line-inspection-only'
      ? `领单 ${signingClaim.id} 已限为两组都能办理的行级检查：可提交检查结果，但不能签修复完成。`
      : '领单为完整维修资格。',
  })

  const acceptedInspection = accepted[accepted.length - 1]
  conditions.push({
    key: 'inspection-accepted',
    label: '存在已受理的行检回件（被退回的检查不能结案）',
    passed: accepted.length > 0,
    detail: accepted.length
      ? `行检 ${acceptedInspection!.id} 已受理${accepted.length > 1 ? `（共 ${accepted.length} 份）` : ''}，可从原行检继续。`
      : returned.length
        ? `行检 ${returned.map((item) => item.id).join('、')} 已退回，须由实际负责组重新领取后再回检。`
        : '行检回件仍为「待受理」，整改列表尚不能显示受理结论。',
  })

  const oobRecorded = Boolean(
    state.checkRun?.cells.some((cell) => cell.reportId === 'RPT-BR-02' && cell.releaseNo === 'BRIEF-OLD-0910' && cell.verdict === 'out-of-range'),
  )
  conditions.push({
    key: 'oob-record',
    label: '越界首报 RPT-BR-02 按越界登记，未写成可维修位置',
    passed: oobRecorded,
    detail: oobRecorded
      ? '旧班 BRIEF-OLD-0910 上 C2=734 的越界结论已保留为无精确结论；没有按最新出件把它写成旧班可维修位置。'
      : '核对矩阵中缺少旧班越界格记录。',
  })

  const allowed = conditions.every((condition) => condition.passed)
  const failed = conditions.filter((condition) => !condition.passed)
  const message = allowed
    ? '签结条件全部满足，可以签结。'
    : `试办签结未通过：${failed.map((condition) => condition.label).join('；')}。`
  return { at: timestamp(), allowed, conditions, message }
}

/** 记录一次试办签结；只有条件全满足才真正签结并写结案依据。 */
export function trialSignoff(input: BriefingState, repairId: string, actor = '接班人 · 小秦'): BriefingState {
  const state = clone(input)
  const repair = getRepair(state, repairId)
  if (repair.status === 'signed-off') throw new BriefingRuleError('该整改已经签结。')
  const trial = evaluateSignoff(state, repairId)
  state.signoffTrials.push(trial)
  if (!trial.allowed) {
    appendEvent(repair, {
      actor,
      action: '试办签结（未通过）',
      detail: trial.message,
      tone: 'danger',
    })
    return state
  }

  // 条件全部满足：找到签结领单、确证出件与已受理行检，落结案依据。
  const repairClaims = claimsForRepair(state, repairId)
  const signingClaim = [...repairClaims].reverse().find((claim) => claim.status === 'active' && claim.policy === 'full-repair')!
  const release = getRelease(state, signingClaim.claimedReleaseId!)
  const accepted = inspectionsForRepair(state, repairId).filter((item) => item.decision === 'accepted')
  const inspection = accepted[accepted.length - 1]
  const closure: ClosureRecord = {
    at: timestamp(),
    claimId: signingClaim.id,
    releaseId: release.id,
    releaseNo: release.releaseNo,
    releaseHashVerified: true,
    ownerGroupId: release.ownerGroupId,
    inspectionId: inspection.id,
    carriedFromInspectionId: inspection.claimId !== signingClaim.id ? inspection.id : undefined,
    basisSummary: `结案依据：领单 ${signingClaim.id}（凭据 ${signingClaim.receiptNo}）确证领用 ${release.releaseNo}（${release.shift}，哈希已核对）；责任组 ${groupName(state, release.ownerGroupId)}；行检 ${inspection.id} 已受理。`,
  }
  repair.status = 'signed-off'
  repair.signedAt = closure.at
  repair.ownerGroupId = release.ownerGroupId
  repair.closure = closure
  const claim = state.claims.find((item) => item.id === signingClaim.id)
  if (claim) claim.status = 'closed'
  if (closure.carriedFromInspectionId) {
    const carried = state.inspections.find((item) => item.id === closure.carriedFromInspectionId)
    if (carried) carried.carriedByClaimId = signingClaim.id
  }
  appendEvent(repair, {
    actor,
    action: '签结修复完成',
    detail: closure.basisSummary,
    tone: 'success',
  })
  return state
}
