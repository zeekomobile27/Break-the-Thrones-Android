const test = require('node:test');
const assert = require('node:assert/strict');
const { applyVerifiedReward, validServerOperation } = require('../lib/domain/reward.js');

test('verified rewards apply bounded resources without trusting the client', () => {
  assert.deepEqual(applyVerifiedReward({ gold: 10, iron: 2, wheat: 0 }, { gold: 5, wheat: 3 }), { gold: 15, iron: 2, wheat: 3 });
  assert.throws(() => applyVerifiedReward({ gold: 1_000_000_000, iron: 0, wheat: 0 }, { gold: 1 }));
  assert.throws(() => applyVerifiedReward({ gold: 1, iron: 0, wheat: 0 }, { gold: -1 }));
  assert.equal(validServerOperation({ status: 'verified', trust: 'server_verified', reward: { gold: 1 } }), true);
  assert.equal(validServerOperation({ status: 'verified', trust: 'client_noncompetitive', reward: { gold: 1 } }), false);
  assert.equal(validServerOperation({ status: 'verified', trust: 'server_verified', reward: { premiumCurrency: 1 } }), false);
});
