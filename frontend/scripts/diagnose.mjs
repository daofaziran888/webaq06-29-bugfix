import { readFile } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 发布产物根目录：frontend/.release/
export const RELEASE_ROOT = fileURLToPath(new URL('../.release/', import.meta.url))

export class DiagnoseError extends Error {}

const RELEASE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const ASSET_PATTERN = /^assets\/[\w.-]+\.js$/

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * 把压缩脚本切成物理行。坐标体系与 SourceMap.findEntry 一致：
 * 列按 JS 字符串的 UTF-16 码元偏移计数，输入行列均从 1 开始。
 * 文件末尾的换行只用于结束最后一行，不额外产生一个空行。
 */
export function splitGeneratedLines(text) {
  const normalized = String(text).replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * 越界防护：坐标必须落在真实脚本的物理行内。
 * 旧实现只调用 SourceMap.findEntry，而它对超出该行映射段（乃至行尾）的列
 * 会回退到本行最后一个映射段，于是越界列被误报成源码位置。
 */
export function assertCoordinateInLine(lines, line, column) {
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column) || line < 1 || column < 1) {
    throw new DiagnoseError('行列应为从 1 开始的整数。')
  }
  if (line > lines.length) {
    throw new DiagnoseError(
      `第 ${line} 行超出压缩脚本实际行数（该脚本只有 ${lines.length} 行），越出行尾的坐标没有源码位置。`,
    )
  }
  const lineText = lines[line - 1]
  // 1 基列号的合法上限是该行最后一个字符的列号（UTF-16 码元长度）。
  const lastColumn = lineText.length
  if (column > lastColumn) {
    throw new DiagnoseError(
      `第 ${line} 行第 ${column} 列超出真实脚本行尾（该行列号止于 ${lastColumn}），越界首报不提供精确源码结论。`,
    )
  }
  return { lineText, lastColumn }
}

/** 在发布目录里定位与诊断映射同一次出件的公开脚本。 */
async function resolveGeneratedScript(releaseDir, asset) {
  const candidates = [
    join(releaseDir, 'public', asset),
    join(releaseDir, 'diagnostics', asset),
    join(releaseDir, asset),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return { path: candidate, bytes: await readFile(candidate) }
  }
  throw new DiagnoseError(
    `找不到 ${asset} 的实际脚本文件（应位于发布目录的 public/${asset}），无法核对真实行尾。`,
  )
}

export async function diagnosePosition(options) {
  const { release, asset, line, column, root = RELEASE_ROOT } = options ?? {}
  if (!release || !RELEASE_PATTERN.test(release) || !asset || !ASSET_PATTERN.test(asset)) {
    throw new DiagnoseError('提供发布编号、该次构建的 assets 下脚本名称及从 1 开始的行列。')
  }
  if (!Number.isSafeInteger(line) || !Number.isSafeInteger(column) || line < 1 || column < 1) {
    throw new DiagnoseError('行列应为从 1 开始的整数。')
  }

  const releaseDir = join(root, release)
  const diagnosticsDir = join(releaseDir, 'diagnostics')
  const inventory = JSON.parse(await readFile(join(diagnosticsDir, 'inventory.json'), 'utf8'))
  if (inventory.release !== release) {
    throw new DiagnoseError('诊断清单登记的发布编号与请求的发布编号不一致。')
  }

  const mapName = `${asset}.map`
  const mapItem = inventory.files.find((file) => file.name === mapName && file.audience === 'diagnostics')
  if (!mapItem) throw new DiagnoseError('该发布编号没有对应的诊断映射。')
  const mapBytes = await readFile(join(diagnosticsDir, mapName))
  if (mapItem.sha256 !== sha256(mapBytes)) {
    throw new DiagnoseError('诊断映射与本次发布记录不一致。')
  }

  // 用同一次发布产出的真实压缩脚本做行尾边界校验，而不是只信 source map 的回退查找。
  const script = await resolveGeneratedScript(releaseDir, asset)
  const scriptItem = inventory.files.find((file) => file.name === asset)
  if (scriptItem && scriptItem.sha256 !== sha256(script.bytes)) {
    throw new DiagnoseError('脚本与发布清单记录的哈希不一致，诊断映射与脚本可能不是同一次出件。')
  }
  const lines = splitGeneratedLines(script.bytes.toString('utf8'))
  assertCoordinateInLine(lines, line, column)

  const map = JSON.parse(mapBytes.toString('utf8'))
  const entry = new SourceMap(map).findEntry(line - 1, column - 1)
  if (!entry || !entry.originalSource || entry.generatedLine !== line - 1) {
    throw new DiagnoseError('该位置没有对应源码。')
  }
  return {
    release,
    asset,
    source: entry.originalSource,
    line: entry.originalLine + 1,
    column: entry.originalColumn + 1,
  }
}

async function main() {
  const [release, asset, lineArg, columnArg] = process.argv.slice(2)
  const line = Number(lineArg)
  const column = Number(columnArg)
  const result = await diagnosePosition({ release, asset, line, column })
  console.log(JSON.stringify(result))
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isDirectRun) {
  main().catch((error) => {
    if (error instanceof DiagnoseError) {
      console.error(`诊断失败：${error.message}`)
    } else {
      console.error(error instanceof Error ? error.message : String(error))
    }
    process.exitCode = 1
  })
}
