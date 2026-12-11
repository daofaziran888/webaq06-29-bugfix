// 生成「两个班两套同名脚本」的演练出件目录，布局与 scripts/release.mjs 的产物一致：
//   .release/<发布号>/public/assets/desk-brief.js        （压缩脚本，不含 sourceMappingURL）
//   .release/<发布号>/diagnostics/assets/desk-brief.js.map（私有诊断映射）
//   .release/<发布号>/diagnostics/inventory.json
//
// 同时用修好的 diagnose 核心探测坐标矩阵，把结果写到 scripts/scenario-fixtures.summary.json，
// 供前端演练台播种与人工复查。运行：node scripts/build-scenario-fixtures.mjs
import { build } from 'esbuild'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SourceMap } from 'node:module'
import { diagnosePosition, splitGeneratedLines } from './diagnose.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const frontendRoot = join(here, '..')
const releaseRoot = join(frontendRoot, '.release')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const SCENARIOS = [
  {
    release: 'BRIEF-OLD-0910',
    shift: '旧班',
    entry: join(here, 'scenario-src/old/desk-brief.js'),
    mapSourcesRewrite: (source) => {
      const base = source.includes('/scenario-src/old/')
        ? '../../../../scripts/scenario-src/old/'
        : null
      if (!base) return source
      return base + source.split('/scenario-src/old/')[1]
    },
    faultSourceSuffix: 'brief-render.js',
    faultOriginalLine: 13, // ALLOWED_TAGS.has(tagName) 缺陷判断行（1 基）
    ownerGroupId: 'GRP-OLD',
    ownerGroupName: '旧班 · 简报渲染一组',
  },
  {
    release: 'BRIEF-NEW-0911',
    shift: '新班',
    entry: join(here, 'scenario-src/new/desk-brief.js'),
    mapSourcesRewrite: (source) => {
      const marker = '/scenario-src/new/'
      if (!source.includes(marker)) return source
      return '../../../../scripts/scenario-src/new/' + source.split(marker)[1]
    },
    faultSourceSuffix: 'desk-brief.js',
    faultOriginalLine: 26, // localStorage.setItem 写错存储键行（1 基）
    ownerGroupId: 'GRP-NEW',
    ownerGroupName: '新班 · 现场接线二组',
  },
]

async function buildRelease(spec) {
  const releaseDir = join(releaseRoot, spec.release)
  const publicAssetDir = join(releaseDir, 'public/assets')
  const diagAssetDir = join(releaseDir, 'diagnostics/assets')
  await rm(releaseDir, { recursive: true, force: true })
  await mkdir(publicAssetDir, { recursive: true })
  await mkdir(diagAssetDir, { recursive: true })

  const outfile = join(publicAssetDir, 'desk-brief.js')
  await build({
    entryPoints: [spec.entry],
    outfile,
    bundle: true,
    minify: true,
    sourcemap: true,
    format: 'esm',
    target: ['es2020'],
    legalComments: 'none',
    logLevel: 'silent',
  })

  let scriptBytes = await readFile(outfile)
  const mapPath = join(publicAssetDir, 'desk-brief.js.map')
  let mapBytes = await readFile(mapPath)
  // esbuild 在脚本末尾追加的 sourceMappingURL 注释属于公开文件泄漏映射引用，移除。
  let scriptText = scriptBytes.toString('utf8')
  scriptText = scriptText.replace(/\n?\/\/# sourceMappingURL=desk-brief\.js\.map\s*$/u, '\n')
  scriptBytes = Buffer.from(scriptText, 'utf8')
  await writeFile(outfile, scriptBytes)
  await rm(mapPath, { force: true })

  const map = JSON.parse(mapBytes.toString('utf8'))
  map.sources = map.sources.map(spec.mapSourcesRewrite)
  map.file = 'desk-brief.js'
  mapBytes = Buffer.from(JSON.stringify(map), 'utf8')
  await writeFile(join(diagAssetDir, 'desk-brief.js.map'), mapBytes)

  const inventory = {
    release: spec.release,
    files: [
      { name: 'assets/desk-brief.js', bytes: scriptBytes.length, sha256: sha256(scriptBytes), audience: 'public' },
      { name: 'assets/desk-brief.js.map', bytes: mapBytes.length, sha256: sha256(mapBytes), audience: 'diagnostics' },
    ],
  }
  await writeFile(join(releaseDir, 'diagnostics/inventory.json'), JSON.stringify(inventory, null, 2) + '\n')

  const lines = splitGeneratedLines(scriptText)
  const lineLength = lines[0].length
  const sourceMap = new SourceMap(map)

  // 扫描映射，找到真正落到指定故障源码行的生成列（1 基）。
  let faultColumn = null
  for (let col = 1; col <= lineLength; col += 1) {
    const entry = sourceMap.findEntry(0, col - 1)
    if (entry && entry.originalSource?.endsWith(spec.faultSourceSuffix) && entry.originalLine + 1 === spec.faultOriginalLine) {
      faultColumn = col
      break
    }
  }

  return {
    ...spec,
    asset: 'assets/desk-brief.js',
    lineCount: lines.length,
    lineLength,
    scriptSha256: inventory.files[0].sha256,
    mapSha256: inventory.files[1].sha256,
    faultColumn,
    faultProbe: faultColumn
      ? sourceMap.findEntry(0, faultColumn - 1)
      : null,
  }
}

const summaries = []
for (const spec of SCENARIOS) {
  summaries.push(await buildRelease(spec))
}

const oldInfo = summaries[0]
const newInfo = summaries[1]
// C2：第二个首报坐标——旧班脚本在该列前结束，新班脚本仍覆盖该列。
const c2 = oldInfo.lineLength + 24
// C1：第一条首报坐标——取旧班故障判断所在生成列（旧班可直接核实第一条故障）。
const c1 = oldInfo.faultColumn ?? 120

async function probe(release, coordinate) {
  try {
    const result = await diagnosePosition({
      release,
      asset: 'assets/desk-brief.js',
      line: 1,
      column: coordinate,
      root: releaseRoot,
    })
    return { ok: true, result }
  } catch (error) {
    return { ok: false, error: error.message }
  }
}

const matrix = {
  C1: c1,
  C2: c2,
  checks: {},
}
for (const info of summaries) {
  matrix.checks[info.release] = {
    C1: await probe(info.release, c1),
    C2: await probe(info.release, c2),
    faultAtOwnColumn: info.faultColumn ? await probe(info.release, info.faultColumn) : null,
  }
}

const manifest = {
  generatedAt: new Date().toISOString(),
  reports: {
    RPT_BR_01: { id: 'RPT-BR-01', line: 1, column: c1, note: '列号仍有效的首报（坐标取旧班故障判断列）' },
    RPT_BR_02: { id: 'RPT-BR-02', line: 1, column: c2, note: '越界首报（相对旧班真实行尾越界；新班仍有效）' },
  },
  releases: summaries.map(({ entry, mapSourcesRewrite, ...rest }) => rest),
  matrix,
}
await writeFile(join(here, 'scenario-fixtures.summary.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(JSON.stringify(manifest, null, 2))
if (c2 <= oldInfo.lineLength || c2 > newInfo.lineLength) {
  throw new Error('C2 坐标没有满足「旧越界、新有效」，请调整生成参数。')
}
if (!oldInfo.faultColumn || !newInfo.faultColumn) {
  console.warn('警告：未扫描到某个版本的故障行映射列，请检查源码行号。')
}
if (!existsSync(join(releaseRoot, oldInfo.release))) throw new Error('fixture 生成失败')
