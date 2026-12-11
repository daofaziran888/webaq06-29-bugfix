// 旧班出件入口：现场简报编辑台（旧班）。
import { renderOldBulletin } from './brief-render.js'

const draft = document.querySelector('#brief-draft')
const article = document.querySelector('#brief-published')
const saveButton = document.querySelector('#brief-save')

draft.value = localStorage.getItem('field-bulletin') ?? '<p>北岭步道开放</p>'
renderOldBulletin(article, draft.value)

saveButton.addEventListener('click', () => {
  localStorage.setItem('field-bulletin', draft.value)
  renderOldBulletin(article, draft.value)
})
