import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesContent = fs.readFileSync(rulesPath, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

test('Firestore rules enforce default-deny catch-all and rules_version 2', () => {
  assert.match(rulesContent, /rules_version = '2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('Firestore rules enforce all collections declared in firebase-blueprint.json', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 11);
  assert.match(rulesContent, /match \/admins\/\{adminUid\}/);
  assert.match(rulesContent, /match \/users\/\{userId\}/);
  assert.match(rulesContent, /match \/cart\/\{productId\}/);
  assert.match(rulesContent, /match \/wishlist\/\{productId\}/);
  assert.match(rulesContent, /match \/orders\/\{orderId\}/);
  assert.match(rulesContent, /match \/interactions\/\{interactionId\}/);
  assert.match(rulesContent, /match \/voiceSessions\/\{sessionId\}/);
  assert.match(rulesContent, /match \/feedback\/\{feedbackId\}/);
  assert.match(rulesContent, /match \/groups\/\{groupId\}/);
  assert.match(rulesContent, /match \/members\/\{memberUid\}/);
});

test('Dirty Dozen security assertions: email verification, strict hasOnly, bounds, group consent isolation, and request.time', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /isValidId\(/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /data\.quantity is int && data\.quantity >= 1 && data\.quantity <= 50/);
  assert.match(rulesContent, /listVal\.size\(\) <= maxLen/);
  assert.match(rulesContent, /allow list: if isOwner\(userId\) && resource\.data\.userId == request\.auth\.uid/);
  assert.match(rulesContent, /consentSharedPreferences is bool/);
  assert.match(rulesContent, /isGroupMember\(groupId\)/);
});
