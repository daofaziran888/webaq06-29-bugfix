// 新班出件 BRIEF-NEW-0911 中的简报渲染模块（已修正标签大小写）。
// 归属：新班 · 现场接线二组（维修组 GRP-NEW）。
const ALLOWED_TAGS = new Set(['P', 'EM', 'STRONG', 'BR'])

function copyBulletinNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.data)
  }
  const target = ALLOWED_TAGS.has(node.nodeName)
    ? document.createElement(node.nodeName.toLowerCase())
    : document.createDocumentFragment()
  for (const child of node.childNodes) {
    target.append(copyBulletinNode(child))
  }
  return target
}

export function renderNewBulletin(article, markup) {
  const template = document.createElement('template')
  template.innerHTML = markup
  article.replaceChildren(copyBulletinNode(template.content))
}
