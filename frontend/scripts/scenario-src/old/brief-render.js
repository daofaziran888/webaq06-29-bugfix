// 旧班出件 BRIEF-OLD-0910 中的简报渲染模块。
// 归属：旧班 · 简报渲染一组（维修组 GRP-OLD）。
// 第一条首报 RPT-BR-01 的候选位置最终核实到本文件的允许集合判断行。
const ALLOWED_TAGS = new Set(['p', 'em', 'strong', 'br'])

function copyBulletinNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return document.createTextNode(node.data)
  }
  const tagName = node.nodeName
  // 故障：DOM 元素的 nodeName 是大写（STRONG），集合里却是小写，
  // 导致允许的富文本标签被降级成 DocumentFragment，简报重点样式丢失。
  const target = ALLOWED_TAGS.has(tagName)
    ? document.createElement(tagName.toLowerCase())
    : document.createDocumentFragment()
  for (const child of node.childNodes) {
    target.append(copyBulletinNode(child))
  }
  return target
}

export function renderOldBulletin(article, markup) {
  const template = document.createElement('template')
  template.innerHTML = markup
  article.replaceChildren(copyBulletinNode(template.content))
}
