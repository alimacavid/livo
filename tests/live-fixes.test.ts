import test from 'node:test';
import assert from 'node:assert/strict';
import {serviceArea as lookupArea} from '../src/lib/service-area.ts';
import {plural} from '../src/lib/admin/plural.ts';
import {passwordError, recoveryTokens, recoveryError} from '../src/lib/admin/password-rules.ts';
import {adminReturnPath} from '../src/lib/admin/auth-routing.ts';

const serviceArea = (city: string) => lookupArea(city, ['Coquitlam','Port Coquitlam'], ['Vancouver','North Vancouver'], 35);

test('final city determines service eligibility and travel, including manual edits', () => {
  assert.deepEqual(serviceArea('Toronto'), {city:'Toronto', supported:false, travel:0});
  assert.equal(serviceArea('').supported, false);
  assert.equal(serviceArea(' Vancouver ').travel,35);
  assert.equal(serviceArea(' coQuItLam ').travel,0);
  assert.equal(serviceArea('North  Vancouver').supported,true);
  assert.equal(serviceArea('North  Vancouver').travel,35);
  assert.equal(serviceArea('Port Coquitlam, Toronto').supported,false);
});
test('shared admin count wording handles zero, singular and plural', () => {
  for(const noun of ['customer','request','result','quote request','address suggestion']) {
    assert.equal(plural(0,noun),`0 ${noun}s`);
    assert.equal(plural(1,noun),`1 ${noun}`);
    assert.equal(plural(2,noun),`2 ${noun}s`);
  }
  assert.equal(plural(2,'person','people'),'2 people');
});
test('password recovery rejects missing, expired, wrong-type links and auth return loops', () => {
  for(const hash of ['', '#error=access_denied&error_code=otp_expired', '#type=signup&access_token=a&refresh_token=b', '#type=recovery&access_token=a']) assert.equal(recoveryTokens(hash),null);
  assert.deepEqual(recoveryTokens('#type=recovery&access_token=a&refresh_token=b'),{access_token:'a',refresh_token:'b'});
  assert.equal(adminReturnPath('/admin/reset'),'\/admin');
});
test('reset passwords require 12 characters and confirmation, with friendly rate limiting', () => {
  assert.match(passwordError('short','short'),/12 characters/);
  assert.match(passwordError('long-enough-password','different-password'),/do not match/);
  assert.equal(passwordError('unique long passphrase','unique long passphrase'),'');
  assert.match(recoveryError({status:429}),/wait a few minutes/);
  assert.match(recoveryError({code:'over_email_send_rate_limit'}),/wait a few minutes/);
});
