const test = require('node:test');
const assert = require('node:assert/strict');
const security = require('../lib/security.js');

test('competitive result payload requires bounded stable identifiers', () => {
  assert.equal(security.validateCompetitiveResultRequest({
    requestId: 'abcdefghijklmnop', matchId: 'match_12345678', result: { winner: 'client' }
  }), null);
  assert.equal(security.validateCompetitiveResultRequest({ requestId: 'bad', matchId: 'match_12345678', result: {} }), 'invalid-request-id');
  assert.equal(security.validateCompetitiveResultRequest({ requestId: 'abcdefghijklmnop', matchId: 'bad', result: {} }), 'invalid-match-id');
});

test('competitive execution cannot be enabled by client input or build configuration', () => {
  assert.equal(security.competitiveExecutionEnabled, false);
});
