import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  DiagnoseError,
  assertCoordinateInLine,
  diagnosePosition,
  splitGeneratedLines,
} from './diagnose.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const releaseRoot = join(here, '..', '.release')

test('splitGeneratedLines 处理 LF / CRLF 与末尾换行', () => {
  assert.deepEqual(splitGeneratedLines('a\nb\n'), ['a', 'b'])
  assert.deepEqual(splitGeneratedLines('a\r\nb\r\n'), ['a', 'b'])
  assert.deepEqual(splitGeneratedLines('one-line'), ['one-line'])
  assert.deepEqual(splitGeneratedLines('a\n\nb'), ['a', '', 'b'])
})

test('assertCoordinateInLine 以 UTF-16 码元为列坐标，精确拦截行尾之外', () => {
  const lines = splitGeneratedLines('const x = "北岭步道开放";')
  // 中文 6 字各占 1 个 UTF-16 码元；整行长度即 JS string length。
  const last = lines[0].length
  assert.doesNotThrow(() => assertCoordinateInLine(lines, 1, 1))
  assert.doesNotThrow(() => assertCoordinateInLine(lines, 1, last))
  assert.throws(
    () => assertCoordinateInLine(lines, 1, last + 1),
    /超出真实脚本行尾/,
  )
  assert.throws(() => assertCoordinateInLine(lines, 2, 1), /超出压缩脚本实际行数/)
  assert.throws(() => assertCoordinateInLine(lines, 0, 1), /从 1 开始/)
  assert.throws(() => assertCoordinateInLine(lines, 1, 0), /从 1 开始/)
})

test('越界列在旧班夹具上必须报错，而不是被 SourceMap 回退成源码位置', { skip: !existsSync(join(releaseRoot, 'BRIEF-OLD-0910', 'diagnostics', 'inventory.json')) }, async () => {
  await assert.rejects(
    diagnosePosition({ release: 'BRIEF-OLD-0910', asset: 'assets/desk-brief.js', line: 1, column: 734, root: releaseRoot }),
    (error) => error instanceof DiagnoseError && /超出真实脚本行尾（该行列号止于 710）/.test(error.message),
  )
})

test('旧班有效坐标 C1=142 返回真实故障源码位置', { skip: !existsSync(join(releaseRoot, 'BRIEF-OLD-0910')) }, async () => {
  const result = await diagnosePosition({
    release: 'BRIEF-OLD-0910',
    asset: 'assets/desk-brief.js',
    line: 1,
    column: 142,
    root: releaseRoot,
  })
  assert.equal(result.source.endsWith('brief-render.js'), true)
  assert.equal(result.line, 13)
  assert.equal(result.column, 9)
})

test('新班脚本更长：C2=734 在新班是有效候选', { skip: !existsSync(join(releaseRoot, 'BRIEF-NEW-0911')) }, async () => {
  const result = await diagnosePosition({
    release: 'BRIEF-NEW-0911',
    asset: 'assets/desk-brief.js',
    line: 1,
    column: 734,
    root: releaseRoot,
  })
  assert.equal(result.source.endsWith('desk-brief.js'), true)
  assert.equal(result.line, 19)
})

test('参数与发布号校验保持原有契约', async () => {
  await assert.rejects(
    diagnosePosition({ release: 'bad/release', asset: 'assets/x.js', line: 1, column: 1, root: releaseRoot }),
    /提供发布编号/,
  )
  await assert.rejects(
    diagnosePosition({ release: 'BRIEF-OLD-0910', asset: '../evil.js', line: 1, column: 1, root: releaseRoot }),
    /提供发布编号/,
  )
  await assert.rejects(
    diagnosePosition({ release: 'BRIEF-OLD-0910', asset: 'assets/desk-brief.js', line: 1.5, column: 1, root: releaseRoot }),
    /从 1 开始/,
  )
})
