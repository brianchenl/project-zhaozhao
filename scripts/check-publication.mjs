import { createHash, verify } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { readEntries } from './content-files.mjs';

const origin = 'https://work.settledrecord.com';
const hash = raw => createHash('sha256').update(raw).digest('hex');
const trustedKey = await readFile(new URL('../collaboration/workbench-public.pem', import.meta.url));

export function validateReceipt(receipt, file, raw, key = trustedKey) {
  const { signature, ...proof } = receipt;
  const { taskId, entry, recordUrl } = proof;
  if (proof.version !== 2 || proof.origin !== origin || proof.decision !== 'double-reviewed-and-signed' ||
      !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(taskId ?? '') ||
      recordUrl !== origin + '/?task=' + taskId + '&view=history' ||
      file !== entry || !/^[0-9a-f]{64}$/.test(proof.taskDigest) ||
      proof.contentDigest !== hash(raw) || !Number.isFinite(Date.parse(proof.issuedAt)))
    throw new Error('发布证明与工作台、任务或条目版本不一致：' + file);
  if (typeof signature !== 'string' ||
      !verify(null, Buffer.from(JSON.stringify(proof)), key, Buffer.from(signature, 'base64')))
    throw new Error('工作台签名校验失败：' + file);
}

// Offline drafts and rosters are not inputs to the production publication decision.
export async function checkPublication() {
  const frozenFile = await readFile('collaboration/public-baseline.json');
  if (hash(frozenFile) !== '004783b2a32da4c215e5f4996424a538c625c3ab9e16374010c29dfe5f424645')
    throw new Error('存量基线必须保持与 316dfbb 一致');
  const baseline = JSON.parse(frozenFile);
  const dir = 'collaboration/online';
  const names = await readdir(dir).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const receipts = new Map();
  for (const name of names.filter(n => n.endsWith('.json'))) {
    const receipt = JSON.parse(await readFile(dir + '/' + name, 'utf8'));
    if (!receipt.contentDigest && name === receipt.taskId + '-withdrawal.json') continue;
    if (name !== receipt.taskId + '.json' || !receipt.entry || receipts.has(receipt.entry))
      throw new Error('重复或无效的发布证明：' + name);
    receipts.set(receipt.entry, receipt);
  }
  let signed = 0, frozen = 0;
  for (const { file, data } of await readEntries()) {
    if (data.status !== 'published') continue;
    const raw = await readFile(file);
    if (receipts.has(file)) {
      validateReceipt(receipts.get(file), file, raw);
      signed++;
    } else if (baseline.entries[file] === hash(raw)) {
      frozen++;
    } else {
      throw new Error('新增或改动的公开条目缺少工作台签发证明：' + file);
    }
  }
  console.log(`发布校验通过：${frozen} 项冻结存量，${signed} 项工作台签发。`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await checkPublication();
