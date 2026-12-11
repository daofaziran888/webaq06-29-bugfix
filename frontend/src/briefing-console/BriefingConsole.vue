<template>
  <div class="briefing-console" data-testid="briefing-console">
    <header class="bc-topbar">
      <div class="bc-top-row">
        <div>
          <nav class="bc-top-links" aria-label="公开页面">
            <a href="/">← 返回公开工作台</a>
            <a href="/desk.html">打开现场简报页面</a>
          </nav>
          <h1>生产简报诊断与维修交接台</h1>
          <p class="bc-sub">
            值班单接办首报 → 两份班次出件独立核对列号 → 交接关联领用与归属回填 → 行检回件受理/退回 →
            从原记录继续整改并试办签结。越界坐标只报错、不给源码位置；签结必须凭确证出件与责任组归属。
          </p>
        </div>
        <div class="bc-top-actions">
          <button class="btn ghost" type="button" data-testid="reset-scenario" @click="onReset">
            重置演练数据
          </button>
        </div>
      </div>
    </header>

    <p v-if="notice" class="bc-notice show" :class="notice.type" role="status" data-testid="notice">
      {{ notice.text }}
    </p>

    <!-- 一、值班单、首报与两个班的实际出件 -->
    <section class="bc-card" aria-labelledby="sec-sheet" data-testid="sheet-section">
      <h2 id="sec-sheet">一、简报值班单、两条首报与两个班的出件</h2>
      <div class="bc-grid">
        <div class="bc-field"><span class="k">简报值班单（兼交接单）</span><span class="v">{{ state.sheet.no }} / {{ state.sheet.handoverFormNo }}</span></div>
        <div class="bc-field"><span class="k">值班人</span><span class="v">{{ state.sheet.dutyOfficer }}</span></div>
        <div class="bc-field"><span class="k">交接单唯一已登记发布号</span><span class="v"><code class="bc-code">{{ state.sheet.registeredReleaseNo }}</code></span></div>
        <div class="bc-field"><span class="k">同名脚本</span><span class="v">{{ state.releases[0]?.asset }}（两个出件目录同名）</span></div>
      </div>
      <p>{{ state.sheet.note }}</p>

      <h3>两条首报坐标</h3>
      <div class="bc-table-wrap">
        <table class="bc-table" data-testid="report-table">
          <thead>
            <tr><th>首报</th><th>事项</th><th>行</th><th>列（1 基）</th><th>初始边界判断（相对旧班脚本）</th></tr>
          </thead>
          <tbody>
            <tr v-for="report in state.reports" :key="report.id" :data-testid="`report-${report.id}`">
              <td><strong>{{ report.id }}</strong></td>
              <td>{{ report.title }}<br /><span class="bc-check-detail">{{ report.summary }}</span></td>
              <td>{{ report.line }}</td>
              <td data-testid="report-column">{{ report.column }}</td>
              <td>
                <span class="bc-badge" :class="report.initialBoundary === 'valid' ? 'valid' : 'oob'">
                  {{ report.initialBoundary === 'valid' ? '列号仍有效' : '越出旧班行尾' }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>两个班的实际出件目录（同名脚本、不同版本）</h3>
      <div class="bc-table-wrap">
        <table class="bc-table" data-testid="release-table">
          <thead>
            <tr>
              <th>班次</th><th>发布号 / 目录</th><th>脚本</th><th>真实行尾（列）</th>
              <th>旧班登记 / 哈希核对</th><th>故障责任组</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="release in state.releases" :key="release.id" :data-testid="`release-${release.id}`">
              <td><strong>{{ release.shift }}</strong></td>
              <td>
                <code class="bc-code">{{ release.releaseNo }}</code><br />
                <span class="bc-mono">{{ release.directory }}</span>
              </td>
              <td><code class="bc-code">{{ release.asset }}</code><br />sha256 {{ release.scriptSha256.slice(0, 16) }}…</td>
              <td><strong>{{ release.lineLength }}</strong>（第 {{ release.line }} 行）</td>
              <td>
                <span class="bc-badge" :class="release.registeredOnHandover ? 'accepted' : 'returned'">
                  {{ release.registeredOnHandover ? '交接单已登记' : '未登记在交接单' }}
                </span><br />
                <span class="bc-badge" :class="release.matchesRegisteredRecord ? 'accepted' : 'returned'">
                  {{ release.matchesRegisteredRecord ? '与旧班登记一致' : '与“旧班”登记对不上' }}
                </span>
                <div class="bc-check-detail">{{ release.releaseRecordReceived ? '发布记录已收到' : '发布记录缺失' }}</div>
              </td>
              <td>
                <span class="bc-badge info">{{ groupName(release.ownerGroupId) }}</span>
                <div class="bc-check-detail">{{ release.ownerNote }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="bc-actions">
        <button class="btn primary" type="button" data-testid="recheck-columns" @click="onRecheck">
          补办列号核对（两条首报 × 两份出件）
        </button>
      </div>

      <template v-if="state.checkRun">
        <h3>列号核对结果（{{ formatTime(state.checkRun.at) }} · {{ state.checkRun.actor }}）</h3>
        <div class="bc-table-wrap">
          <table class="bc-table" data-testid="check-matrix">
            <thead>
              <tr><th>首报</th><th>出件</th><th>坐标</th><th>真实行尾</th><th>核对结论</th><th>源码候选 / 说明</th></tr>
            </thead>
            <tbody>
              <tr v-for="cell in state.checkRun.cells" :key="`${cell.reportId}-${cell.releaseId}`"
                  :data-testid="`check-${cell.reportId}-${cell.releaseId}`">
                <td><strong>{{ cell.reportId }}</strong></td>
                <td>{{ cell.shift }} · {{ cell.releaseNo }}</td>
                <td class="bc-mono">{{ cell.line }}:{{ cell.column }}</td>
                <td class="bc-mono">{{ cell.lineLength }}</td>
                <td>
                  <span class="bc-badge" :class="cell.verdict === 'valid-candidate' ? 'valid' : 'oob'"
                        :data-testid="`verdict-${cell.reportId}-${cell.releaseId}`">
                    {{ cell.verdict === 'valid-candidate' ? '有效位置' : '越界报错' }}
                  </span>
                </td>
                <td>
                  <template v-if="cell.candidate && cell.candidate.ok">
                    <code class="bc-code">{{ shortSource(cell.candidate.source) }}:{{ cell.candidate.line }}:{{ cell.candidate.column }}</code>
                  </template>
                  <span v-else-if="cell.candidate && !cell.candidate.ok" class="bc-missing">{{ cell.candidate.error }}</span>
                  <span v-else class="bc-check-detail">{{ cell.message }}</span>
                  <div v-if="cell.verdict === 'out-of-range'" class="bc-missing" data-testid="oob-no-source">
                    越界首报不提供精确结论（不显示源码位置）
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="bc-command-list" aria-label="终端复核命令">
          <code v-for="cmd in commandList" :key="cmd" class="bc-code" data-testid="diagnose-command">{{ cmd }}</code>
        </div>
      </template>
      <p v-else class="bc-empty" data-testid="check-empty">尚未补办列号核对：请点击上方按钮，对两份实际出件分别核对，不能只按交接单登记发布号或最新出件一刀切。</p>
    </section>

    <!-- 二、交接关联领用记录 -->
    <section class="bc-card" aria-labelledby="sec-claims" data-testid="claims-section">
      <h2 id="sec-claims">二、交接单关联的领用记录（领取依据与缺少归属项）</h2>
      <p>
        维修组按交接单领取了一次有效位置的处理依据，原领取凭据 <code class="bc-code">RC-0911</code>
        已由维修值班交给旧班；领用的是哪次出件一直没有回填。任一结论都必须能从这条原记录复查。
      </p>
      <article v-for="claim in state.claims" :key="claim.id" class="bc-claim"
               :data-testid="`claim-${claim.id}`" :data-status="claim.status">
        <div class="bc-claim-head">
          <span class="bc-claim-id" data-testid="claim-id">{{ claim.id }}</span>
          <span class="bc-badge muted">凭据 {{ claim.receiptNo }}</span>
          <span class="bc-badge" :class="claim.status === 'active' ? 'info' : claim.status === 'stopped-pending-verification' ? 'returned' : 'accepted'">
            领单状态：{{ claimStatusLabel(claim.status) }}
          </span>
          <span class="bc-badge" :class="claim.policy === 'full-repair' ? 'valid' : 'warn'">
            {{ claim.policy === 'full-repair' ? '完整维修资格' : '限为行级检查（不可签结）' }}
          </span>
          <span class="bc-badge info">{{ groupName(claim.claimantGroupId) }} · {{ claim.claimantName }}</span>
          <span v-if="claim.origin === 'reclaim'" class="bc-badge warn">从 {{ claim.reclaimOf }} 重新领取</span>
        </div>
        <p class="bc-check-detail">{{ claim.note }}</p>
        <div class="bc-snapshot" data-testid="claim-basis">
          <div>领取依据快照：交接单 {{ claim.basis.sheetNo }} ｜ 首报 {{ claim.basis.reportId }} ｜ 坐标 {{ claim.basis.coordinate.line }}:{{ claim.basis.coordinate.column }}</div>
          <div>当时登记发布：{{ claim.basis.registeredReleaseNo }}（交接单唯一登记号）</div>
          <div>diagnose 候选：{{ shortSource(claim.basis.diagnosis.source) }}:{{ claim.basis.diagnosis.line }}:{{ claim.basis.diagnosis.column }}</div>
          <div>复核命令：{{ claim.basis.diagnosis.command }}</div>
        </div>
        <div v-if="claim.basis.missingOwnership.length" class="bc-missing" data-testid="missing-ownership">
          缺少归属项：{{ claim.basis.missingOwnership.join('；') }}
        </div>
        <div class="bc-field">
          <span class="k">回填的实际领用出件</span>
          <span class="v" :data-testid="`claimed-release-${claim.id}`">
            <template v-if="claim.claimedReleaseId">
              {{ releaseNo(claim.claimedReleaseId) }}（{{ releaseShift(claim.claimedReleaseId) }}）
              <span class="bc-badge" :class="ownershipMatch(claim) ? 'accepted' : 'returned'">
                {{ ownershipMatch(claim) ? '领取组与责任组一致' : '领取组与责任组不一致，接手的是另一组' }}
              </span>
            </template>
            <span v-else class="bc-missing">未回填 —— 不能把“行列均有效”当成原组已获得维修资格</span>
          </span>
        </div>

        <div class="bc-actions" v-if="claim.status !== 'closed'">
          <button
            v-for="release in state.releases"
            :key="release.id"
            class="btn"
            type="button"
            :data-testid="`confirm-${claim.id}-${release.id}`"
            :disabled="claim.claimerConfirmedReleaseId === release.id"
            @click="onConfirmRelease(claim.id, release.id)"
          >
            领取人确认拿到{{ release.shift }}出件 {{ release.releaseNo }}（回填归属）
          </button>
        </div>

        <div class="bc-actions" v-if="claim.status === 'active'">
          <button class="btn" type="button" data-testid="limit-line-check" @click="onLimit(claim.id)">
            处理方：将原领单限为两组都能办理的行级检查
          </button>
          <input
            v-model="stopReasonDraft[claim.id]"
            class="bc-input"
            style="max-width: 260px"
            :placeholder="`停办 ${claim.id} 的说明（可选）`"
            :data-testid="`stop-reason-${claim.id}`"
          />
          <button class="btn" type="button" data-testid="stop-claim" @click="onStop(claim.id)">
            处理方：停办原领单并交回待核
          </button>
        </div>

        <form class="bc-inline-form" @submit.prevent="onSubmitInspection(claim.id)">
          <label class="bc-field" :for="`findings-${claim.id}`">
            <span class="k">回交一份行级检查结果（领用回填前后都可先回交）</span>
            <textarea
              :id="`findings-${claim.id}`"
              v-model="findingsDraft[claim.id]"
              class="bc-textarea"
              placeholder="填写行级核对发现，例如候选源码行、故障是否属实、是否仅做行级检查"
              :data-testid="`findings-${claim.id}`"
            ></textarea>
          </label>
          <div>
            <button class="btn primary" type="submit" :data-testid="`submit-inspection-${claim.id}`">回交行级检查结果</button>
          </div>
        </form>
      </article>
    </section>

    <!-- 三、整改列表 -->
    <section class="bc-card" aria-labelledby="sec-list" data-testid="repair-list-section">
      <h2 id="sec-list">三、整改列表（行检受理状态一目了然）</h2>
      <div class="bc-table-wrap">
        <table class="bc-table" data-testid="repair-list">
          <thead>
            <tr>
              <th>整改单</th><th>事项 / 关联首报</th><th>领用记录</th><th>责任组</th>
              <th>行检是否已受理</th><th>归属 / 签结</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="repair in state.repairs" :key="repair.id" :data-testid="`repair-row-${repair.id}`" :data-status="repair.status">
              <td><strong data-testid="repair-id">{{ repair.id }}</strong></td>
              <td>{{ repair.title }}<br /><span class="bc-check-detail">首报 {{ repair.reportIds.join('、') }}</span></td>
              <td>
                <span v-for="claim in claimsOf(repair.id)" :key="claim.id" class="bc-badge muted" style="margin: 0 4px 4px 0">
                  {{ claim.id }}{{ claim.origin === 'reclaim' ? '（重领）' : '' }}
                </span>
              </td>
              <td><span class="bc-badge info">{{ groupName(repair.ownerGroupId) }}</span></td>
              <td data-testid="inspection-status-cell">
                <template v-if="latestInspection(repair.id)">
                  <span class="bc-badge" :class="inspectionBadgeClass(latestInspection(repair.id)!.decision)"
                        :data-testid="`list-inspection-${latestInspection(repair.id)!.id}`">
                    {{ latestInspection(repair.id)!.id }}：{{ decisionLabel(latestInspection(repair.id)!.decision) }}
                  </span>
                </template>
                <span v-else class="bc-empty">暂无行检回件</span>
              </td>
              <td>
                <span class="bc-badge" :class="repair.status === 'signed-off' ? 'accepted' : 'warn'" data-testid="repair-sign-status">
                  {{ repair.status === 'signed-off' ? '已签结' : '未签结' }}
                </span>
              </td>
              <td>
                <button class="btn primary" type="button" :data-testid="`open-${repair.id}`" @click="openRepair(repair.id)">
                  打开整改页面继续办理
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 四、实际整改办理页（原记录 / 回件 / 继续办理 / 试办签结 / 重领 / 审计） -->
    <section v-if="selectedRepair" class="bc-card" aria-labelledby="sec-detail" data-testid="repair-detail">
      <h2 id="sec-detail">四、整改办理页 · {{ selectedRepair.id }}</h2>
      <div class="bc-claim-head" style="margin-bottom: 8px">
        <span class="bc-badge" :class="selectedRepair.status === 'signed-off' ? 'accepted' : 'warn'" data-testid="detail-sign-status">
          {{ selectedRepair.status === 'signed-off' ? '已签结修复完成' : '整改办理中（未签结）' }}
        </span>
        <span class="bc-badge info">责任组：{{ groupName(selectedRepair.ownerGroupId) }}</span>
        <span class="bc-badge muted">原领单 {{ selectedRepair.primaryClaimId }}</span>
      </div>

      <div v-if="selectedRepair.closure" class="bc-signoff-ok" data-testid="closure-record">
        结案依据（可从维修原记录复查）：{{ selectedRepair.closure.basisSummary }}
        <div class="bc-check-detail">结案时间 {{ formatTime(selectedRepair.closure.at) }}；确证出件哈希已核对：{{ selectedRepair.closure.releaseHashVerified ? '是' : '否' }}</div>
      </div>

      <h3>本整改的行检回件（可查到这一次回件并继续办理）</h3>
      <p v-if="!repairInspections.length" class="bc-empty">本整改还没有行检回件。</p>
      <article v-for="inspection in repairInspections" :key="inspection.id" class="bc-inspection"
               :data-testid="`inspection-${inspection.id}`">
        <div class="bc-inspection-head">
          <span class="bc-claim-id" data-testid="inspection-id">{{ inspection.id }}</span>
          <span class="bc-badge muted">关联 {{ inspection.claimId }} · 凭据 {{ inspection.receiptNo }}</span>
          <span class="bc-badge" :class="inspectionBadgeClass(inspection.decision)"
                :data-testid="`inspection-decision-${inspection.id}`">
            行检{{ decisionLabel(inspection.decision) }}
          </span>
          <span class="bc-check-detail">{{ inspection.submittedByName }} ｜ {{ formatTime(inspection.submittedAt) }}</span>
        </div>
        <p>{{ inspection.findings }}</p>
        <p v-if="inspection.decisionNote" class="bc-check-detail">处理备注：{{ inspection.decisionNote }}</p>
        <p v-if="inspection.carriedByClaimId" class="bc-check-detail">该已受理行检已被 {{ inspection.carriedByClaimId }} 沿用，从原行检继续。</p>
        <div v-if="inspection.decision === 'pending'" class="bc-inline-form">
          <input v-model="decisionNoteDraft[inspection.id]" class="bc-input"
                 :placeholder="`受理/退回 ${inspection.id} 的备注（退回时建议写明原因）`"
                 :data-testid="`decision-note-${inspection.id}`" />
          <div class="bc-actions" style="margin-top: 0">
            <button class="btn primary" type="button" :data-testid="`accept-${inspection.id}`"
                    @click="onDecideInspection(inspection.id, 'accepted')">受理这份行检</button>
            <button class="btn" type="button" :data-testid="`return-${inspection.id}`"
                    @click="onDecideInspection(inspection.id, 'returned')">退回这份行检</button>
          </div>
        </div>
      </article>

      <h3>继续办理：归属核实后的重新领取</h3>
      <p class="bc-check-detail">
        若原领单已停办，或领取人确认拿的是另一版本（责任组不同），下一班须由实际负责组从原记录重新领取检查工单；
        已受理的原行检可以沿用，被退回的检查不能直接结案。
      </p>
      <div class="bc-inline-row">
        <select v-model="reclaimGroup" class="bc-select" style="max-width: 320px" data-testid="reclaim-group">
          <option v-for="group in state.groups" :key="group.id" :value="group.id">{{ group.name }}（{{ group.shift }}）</option>
        </select>
        <button class="btn primary" type="button" data-testid="reclaim" @click="onReclaim">
          由实际负责组从原记录重新领取检查工单
        </button>
      </div>

      <h3>签结资格试办</h3>
      <div class="bc-actions">
        <button class="btn primary" type="button" data-testid="trial-signoff" @click="onTrialSignoff">
          试办一次签结
        </button>
        <span class="bc-check-detail">在归属未核实、行检未受理或领单被限为行级检查时，签结会被逐项拦下并记录。</span>
      </div>
      <div v-if="latestTrial" class="bc-trial" :data-testid="`signoff-trial-${selectedRepair.id}`">
        <p><strong>{{ latestTrial.allowed ? '签结条件全部满足' : '试办签结未通过' }}</strong>：{{ latestTrial.message }}</p>
        <ul class="bc-checklist">
          <li v-for="condition in latestTrial.conditions" :key="condition.key"
              :class="condition.passed ? 'pass' : 'fail'" :data-testid="`condition-${condition.key}`">
            <span class="bc-check-icon">{{ condition.passed ? '✓' : '✗' }}</span>
            <span>
              <strong>{{ condition.label }}</strong>
              <span class="bc-check-detail">{{ condition.detail }}</span>
            </span>
          </li>
        </ul>
      </div>
      <p v-else class="bc-empty" data-testid="signoff-empty">尚未试办签结。</p>

      <h3>维修原记录审计时间线（领取依据、缺少归属项、每次处理均可复查）</h3>
      <ul class="bc-timeline" data-testid="repair-timeline">
        <li v-for="(event, index) in selectedRepair.timeline" :key="index" :class="`tone-${event.tone ?? 'info'}`">
          <span class="bc-tl-at">{{ formatTime(event.at) }}</span>
          <span class="bc-tl-action">{{ event.action }}</span>
          <span class="bc-check-detail">{{ event.actor }}</span>
          <div class="bc-tl-detail">{{ event.detail }}</div>
        </li>
      </ul>
    </section>

    <footer class="bc-foot">
      内部演练台：状态保存在本机浏览器 localStorage（{{ storageKey }}）。私有 source map、源码位置与故障结果只出现在内部处置记录和
      <code class="bc-code">.release/&lt;发布号&gt;/diagnostics/</code>；公开工作台与 /desk.html 简报页面照常使用，公开发布物不含私有映射、源码位置或故障结果。
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'

import { useBriefingStore } from '@/briefing/store'
import {
  BRIEFING_STORAGE_KEY,
  claimStatusLabel,
  claimsForRepair,
  confirmClaimedRelease,
  decideInspection,
  groupName as modelGroupName,
  inspectionsForRepair,
  limitClaimToLineCheck,
  reclaimByGroup,
  runColumnRecheck,
  stopClaim,
  submitInspection,
  trialSignoff,
  type GroupId,
  type InspectionReturn,
  type SignoffTrial,
} from '@/briefing/model'

const { state, commit, reset } = useBriefingStore()

const selectedRepairId = ref('FIX-BRIEF-0911')
const notice = ref<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)
const findingsDraft = reactive<Record<string, string>>({})
const decisionNoteDraft = reactive<Record<string, string>>({})
const stopReasonDraft = reactive<Record<string, string>>({})
const reclaimGroup = ref<GroupId>('GRP-NEW')
const storageKey = BRIEFING_STORAGE_KEY

const selectedRepair = computed(() => state.value.repairs.find((repair) => repair.id === selectedRepairId.value) ?? state.value.repairs[0])

const repairInspections = computed<InspectionReturn[]>(() =>
  selectedRepair.value ? inspectionsForRepair(state.value, selectedRepair.value.id) : [],
)

const latestTrial = computed<SignoffTrial | null>(() => {
  // 本演练只有一笔整改；试办记录全局顺序追加，最近一次即当前办理页的试办结果。
  return state.value.signoffTrials[state.value.signoffTrials.length - 1] ?? null
})

const commandList = computed<string[]>(() => {
  const commands = new Set<string>()
  for (const cell of state.value.checkRun?.cells ?? []) {
    if (cell.candidate?.ok) commands.add(cell.candidate.command)
    if (cell.candidate && !cell.candidate.ok) commands.add(cell.candidate.command)
  }
  return [...commands]
})

function groupName(id: GroupId | null): string {
  return modelGroupName(state.value, id)
}

function releaseNo(id: string): string {
  return state.value.releases.find((release) => release.id === id)?.releaseNo ?? id
}

function releaseShift(id: string): string {
  return state.value.releases.find((release) => release.id === id)?.shift ?? ''
}

function ownershipMatch(claim: { claimantGroupId: GroupId; claimedReleaseId: string | null }): boolean {
  if (!claim.claimedReleaseId) return false
  const release = state.value.releases.find((item) => item.id === claim.claimedReleaseId)
  return Boolean(release && release.ownerGroupId === claim.claimantGroupId)
}

function claimsOf(repairId: string) {
  return claimsForRepair(state.value, repairId)
}

function latestInspection(repairId: string): InspectionReturn | null {
  const list = inspectionsForRepair(state.value, repairId)
  return list[list.length - 1] ?? null
}

function decisionLabel(decision: InspectionReturn['decision']): string {
  return decision === 'accepted' ? '已受理' : decision === 'returned' ? '已退回' : '待受理'
}

function inspectionBadgeClass(decision: InspectionReturn['decision']): string {
  return decision === 'accepted' ? 'accepted' : decision === 'returned' ? 'returned' : 'pending'
}

function shortSource(source: string): string {
  const parts = source.split('/')
  return parts[parts.length - 1] ?? source
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  // 演练记录均为中文业务时区：统一按 Asia/Shanghai 渲染（sv-SE 输出 YYYY-MM-DD HH:mm:ss）。
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

function showNotice(type: 'success' | 'error' | 'info', text: string) {
  notice.value = { type, text }
}

function handleAction(action: () => void, successText: string) {
  try {
    action()
    showNotice('success', successText)
  } catch (error) {
    showNotice('error', error instanceof Error ? error.message : '操作未完成。')
  }
}

function onReset() {
  reset()
  selectedRepairId.value = 'FIX-BRIEF-0911'
  showNotice('info', '演练数据已重置为初始交接场景：两条首报、两份出件、原领单 CL-0911 与待受理行检 INS-0911-R1。')
}

function onRecheck() {
  handleAction(() => commit(runColumnRecheck(state.value)), '列号核对已完成：每个首报对每份出件的边界与候选都已落记录。')
}

async function openRepair(repairId: string) {
  selectedRepairId.value = repairId
  await nextTick()
  document.getElementById('sec-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function onConfirmRelease(claimId: string, releaseId: string) {
  const release = state.value.releases.find((item) => item.id === releaseId)
  handleAction(
    () => commit(confirmClaimedRelease(state.value, claimId, releaseId)),
    `已回填领取出件：${release?.releaseNo ?? releaseId}。归属一致性已写入原记录。`,
  )
}

function onLimit(claimId: string) {
  handleAction(
    () => commit(limitClaimToLineCheck(state.value, claimId)),
    `领单 ${claimId} 已限为行级检查：原领取人可提交检查结果，但不能用它签修复完成。`,
  )
}

function onStop(claimId: string) {
  const reason = stopReasonDraft[claimId] ?? ''
  handleAction(
    () => commit(stopClaim(state.value, claimId, reason)),
    `领单 ${claimId} 已停办并交回待核；下一班须由实际负责组从原记录重新领取。`,
  )
}

function onSubmitInspection(claimId: string) {
  const findings = findingsDraft[claimId] ?? ''
  handleAction(
    () => {
      commit(submitInspection(state.value, claimId, findings))
      findingsDraft[claimId] = ''
    },
    '行级检查结果已回交，状态为待受理，可在整改办理页受理或退回。',
  )
}

function onDecideInspection(inspectionId: string, decision: 'accepted' | 'returned') {
  const note = decisionNoteDraft[inspectionId] ?? ''
  handleAction(
    () => commit(decideInspection(state.value, inspectionId, decision, note)),
    decision === 'accepted'
      ? `行检 ${inspectionId} 已受理：下一班可从原行检继续，归属核实前仍不能签结。`
      : `行检 ${inspectionId} 已退回：下一班须由实际负责组从原记录重新领取，不能用被退回的检查结案。`,
  )
  decisionNoteDraft[inspectionId] = ''
}

function onReclaim() {
  const groupId = reclaimGroup.value
  handleAction(
    () => commit(reclaimByGroup(state.value, selectedRepairId.value, groupId)),
    `已由 ${groupName(groupId)} 从原记录重新领取检查工单，新领单与原记录关联。`,
  )
}

function onTrialSignoff() {
  try {
    commit(trialSignoff(state.value, selectedRepairId.value))
    const trial = state.value.signoffTrials[state.value.signoffTrials.length - 1]
    if (trial?.allowed) {
      showNotice('success', '签结成功：结案依据已区分确证出件、责任组与已受理行检，并写入维修原记录。')
    } else {
      showNotice('error', trial?.message ?? '试办签结未通过。')
    }
  } catch (error) {
    showNotice('error', error instanceof Error ? error.message : '试办签结失败。')
  }
}
</script>

<style src="./briefing-console.css"></style>
