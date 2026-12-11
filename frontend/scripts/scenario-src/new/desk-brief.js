// 新班出件入口：现场简报编辑台（新班）。
// 归属：新班 · 现场接线二组（维修组 GRP-NEW）。
// 第一条首报在新班源码里核实到本文件的存储键接线行（与旧班不是同一维修组）。
import { renderNewBulletin } from './brief-render-fixed.js'

const draft = document.querySelector('#brief-draft')
const article = document.querySelector('#brief-published')
const saveButton = document.querySelector('#brief-save')
const statusLine = document.querySelector('#brief-status')
const STORAGE_KEY = 'field-bulletin-v2'
const DRAFT_LIMIT = 24000

function showStatus(text) {
  if (statusLine) statusLine.textContent = text
}

function readDraft() {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved ?? '<p>北岭步道开放</p><p>东沟巡检点已恢复通行。</p>'
}

function persistDraft(value) {
  if (value.length > DRAFT_LIMIT) throw new Error('简报正文超出长度限制')
  // 故障：读取用的是新键 field-bulletin-v2，保存却写回旧键 field-bulletin，
  // 刷新后值班人看不到刚保存的新简报。
  localStorage.setItem('field-bulletin', value)
  showStatus('简报已保存')
}

draft.value = readDraft()
renderNewBulletin(article, draft.value)

saveButton.addEventListener('click', () => {
  persistDraft(draft.value)
  renderNewBulletin(article, draft.value)
})

window.addEventListener('beforeunload', () => {
  try {
    localStorage.setItem('field-bulletin-draft-backup', draft.value)
  } catch {
    // 存储不可用时不阻断简报编辑。
  }
})
