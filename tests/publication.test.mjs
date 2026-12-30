import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { validateReceipt } from '../scripts/check-publication.mjs';

test('only the workbench key can bind exact publication bytes, path and audit URL', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const raw = Buffer.from('fixture\n');
  const file = 'src/content/facts/fixture.md';
  const proof = {
    version: 2, origin: 'https://work.settledrecord.com', taskId: 'fixture', entry: file,
    contentDigest: createHash('sha256').update(raw).digest('hex'), taskDigest: 'a'.repeat(64),
    decision: 'double-reviewed-and-signed', issuedAt: new Date().toISOString(),
    recordUrl: 'https://work.settledrecord.com/?task=fixture&view=history'
  };
  const seal = data => ({...data, signature: sign(null, Buffer.from(JSON.stringify(data)), privateKey).toString('base64')});
  const receipt = seal(proof);
  assert.doesNotThrow(() => validateReceipt(receipt, file, raw, publicKey));
  assert.throws(() => validateReceipt(receipt, file, raw), /签名/);
  assert.throws(() => validateReceipt({...receipt, taskDigest: 'b'.repeat(64)}, file, raw, publicKey), /签名/);
  assert.throws(() => validateReceipt(proof, file, raw, publicKey), /签名/);
  assert.throws(() => validateReceipt(receipt, file, 'fixture', publicKey), /不一致/);
  assert.throws(() => validateReceipt(receipt, file + 'x', raw, publicKey), /不一致/);
  for (const change of [{origin: 'https://old.example.org'}, {version: 1}, {taskId:'different'}, {decision:'draft'}])
    assert.throws(() => validateReceipt(seal({...proof,...change}), file, raw, publicKey), /不一致/);
});
