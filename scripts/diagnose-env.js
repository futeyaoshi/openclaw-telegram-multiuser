#!/usr/bin/env node

/**
 * 环境诊断脚本
 * 检查 PM2 环境下的 PATH 和 openclaw 命令可用性
 */

const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);

async function diagnose() {
  console.log('=== 环境诊断 ===\n');

  // 1. 当前进程环境
  console.log('1. 当前进程环境:');
  console.log('   HOME:', process.env.HOME);
  console.log('   PATH:', process.env.PATH);
  console.log('   OPENCLAW_BIN:', process.env.OPENCLAW_BIN || '(未设置)');
  console.log('');

  // 2. 测试 which openclaw
  console.log('2. 查找 openclaw 命令:');
  try {
    const { stdout } = await execFileAsync('which', ['openclaw']);
    console.log('   ✓ 找到:', stdout.trim());
  } catch (err) {
    console.log('   ✗ 未找到 openclaw 命令');
    console.log('   错误:', err.message);
  }
  console.log('');

  // 3. 测试 openclaw 执行
  console.log('3. 测试 openclaw 命令执行:');
  const openclawBin = process.env.OPENCLAW_BIN || 'openclaw';
  try {
    const { stdout } = await execFileAsync(openclawBin, ['--version'], { timeout: 5000 });
    console.log('   ✓ 版本:', stdout.trim());
  } catch (err) {
    console.log('   ✗ 执行失败');
    console.log('   命令:', openclawBin);
    console.log('   错误:', err.message);
  }
  console.log('');

  // 4. 测试 openclaw agents list
  console.log('4. 测试 openclaw agents list:');
  try {
    const { stdout } = await execFileAsync(openclawBin, ['agents', 'list'], { timeout: 10000 });
    console.log('   ✓ 成功');
    console.log('   输出:', stdout.trim() || '(无 agent)');
  } catch (err) {
    console.log('   ✗ 失败');
    console.log('   错误:', err.message);
    if (err.stderr) console.log('   stderr:', err.stderr);
  }
  console.log('');

  // 5. 检查常见路径
  console.log('5. 检查常见 openclaw 安装路径:');
  const commonPaths = [
    '/opt/homebrew/bin/openclaw',
    '/usr/local/bin/openclaw',
    '/usr/bin/openclaw',
  ];

  const fs = require('fs');
  for (const p of commonPaths) {
    const exists = fs.existsSync(p);
    console.log(`   ${exists ? '✓' : '✗'} ${p}`);
  }
}

diagnose().catch(console.error);
