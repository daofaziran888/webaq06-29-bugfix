import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const label = process.argv[2]
if (!label || label.length > 80 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(label)) {
  throw new Error('提供一个由字母、数字、点、下划线或短横线组成的发布编号。')
}
const releases = join(root, '.release')
await mkdir(releases, { recursive: true })
const stage = await mkdtemp(join(releases, '.staging-'))
const dist = join(stage, 'build')
const privateDir = join(stage, 'diagnostics')
const publicDir = join(stage, 'public')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

async function listFiles(directory, within = directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  let files = []
  for (const item of entries) {
    const path = join(directory, item.name)
    if (item.isDirectory()) files = files.concat(await listFiles(path, within))
    else if (item.isFile()) files.push(relative(within, path))
    else throw new Error(`构建输出含无法发布的条目 ${relative(within, path)}`)
  }
  return files.sort()
}

try {
  const result = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', dist], {
    cwd: root, env: { ...process.env, INTERNAL_DEBUG: '1' }, stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`构建未完成，退出码 ${result.status}`)
  const inventory = []
  for (const name of await listFiles(dist)) {
    if (isAbsolute(name) || name.split(/[\\/]/).includes('..')) throw new Error('构建输出路径越界。')
    // 诊断映射只进 diagnostics/；生产简报诊断维修台是内部页面（briefing.html 及其入口产物），
    // 同样保留在 diagnostics/ 内部区，不进入部署上传的 public/。
    const isMap = name.endsWith('.map')
    const isBriefingConsole =
      name === 'briefing.html' ||
      /^assets\/briefing-[^/]*\.(js|css)$/.test(name) ||
      /^assets\/BriefingConsole-[^/]*\.(js|css)$/.test(name)
    const audience = isMap ? 'diagnostics' : isBriefingConsole ? 'internal' : 'public'
    const content = await readFile(join(dist, name))
    if (audience === 'public' && /\.(html|m?js|css)$/.test(name) && /sourceMappingURL\s*=/u.test(content.toString('utf8'))) {
      throw new Error(`公开文件含映射引用 ${name}`)
    }
    await cp(join(dist, name), join(audience === 'public' ? publicDir : privateDir, name))
    inventory.push({ name, bytes: content.length, sha256: sha(content), audience })
  }
  if (!inventory.some(item => item.audience === 'diagnostics')) throw new Error('本次构建没有生成诊断映射。')
  await writeFile(join(privateDir, 'inventory.json'), JSON.stringify({ release: label, files: inventory }, null, 2) + '\n')
  await rm(dist, { recursive: true })
  const target = join(releases, label)
  // 同一发布编号允许重复出件：先清掉旧目录再原子改名，避免 rename 覆盖非空目录失败。
  await rm(target, { recursive: true, force: true })
  await rename(stage, target)
  const publicCount = inventory.filter(item => item.audience === 'public').length
  const mapCount = inventory.filter(item => item.audience === 'diagnostics').length
  const internalCount = inventory.filter(item => item.audience === 'internal').length
  console.log(`完成 ${label}，公开文件 ${publicCount} 个，诊断映射 ${mapCount} 个，内部处置台文件 ${internalCount} 个（保留 diagnostics/）。`)
} finally {
  await rm(stage, { recursive: true, force: true })
}
