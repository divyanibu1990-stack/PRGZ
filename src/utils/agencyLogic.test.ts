import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsvDocument,
  buildWhatsAppLink,
  calculateOrderTotals,
  canCustomerPayOrder,
  evaluateGuestOrderClaim,
  formatCurrency,
  getAutomationEventsForStatusChange,
  isValidHttpUrl,
  normalizeOrderNumber,
  normalizePhoneForWhatsApp,
  normalizeUsername,
  renderTemplateMessage,
  resolveOrderPrice,
  formatPackagePrice,
  isValidActionTokenFormat,
  isValidSenderEmail,
  sanitizeCsvCell,
  validateUsername,
} from './agencyLogic';
import {
  ActionRateLimiter,
  generateActionToken,
  generateStrongTemporaryPassword,
  hashActionToken,
} from '../../server/auth';

test('resolveOrderPrice honors custom price overrides and defaults to fixed INR total', () => {
  assert.deepEqual(resolveOrderPrice(95000, [12000], undefined), {
    subtotal: 107000,
    discount: 0,
    totalAmount: 107000,
    pricingMode: 'fixed',
  });
  assert.deepEqual(resolveOrderPrice(95000, [12000], 55000), {
    subtotal: 55000,
    discount: 0,
    totalAmount: 55000,
    pricingMode: 'custom',
  });
  assert.equal(formatPackagePrice(0), 'Custom Price');
  assert.equal(formatPackagePrice(150000), '₹1,50,000');
  assert.equal(formatCurrency(95000), '₹95,000');
});

test('canCustomerPayOrder enforces owner approval before payment', () => {
  assert.equal(
    canCustomerPayOrder({ ownerApproved: false, status: 'awaiting_approval', paymentStatus: 'pending' }),
    false
  );
  assert.equal(
    canCustomerPayOrder({ ownerApproved: true, status: 'awaiting_approval', paymentStatus: 'pending' }),
    false
  );
  assert.equal(
    canCustomerPayOrder({ ownerApproved: true, status: 'cancelled', paymentStatus: 'pending' }),
    false
  );
  assert.equal(
    canCustomerPayOrder({ ownerApproved: true, status: 'approved', paymentStatus: 'succeeded' }),
    false
  );
  assert.equal(
    canCustomerPayOrder({ ownerApproved: true, status: 'approved', paymentStatus: 'pending' }),
    true
  );
});

test('calculateOrderTotals computes subtotal, capped discount, and total', () => {
  assert.deepEqual(calculateOrderTotals(45000, [12000, 9500], 5000), {
    subtotal: 66500,
    discount: 5000,
    totalAmount: 61500,
  });
  assert.deepEqual(calculateOrderTotals(5000, [], 9999), {
    subtotal: 5000,
    discount: 5000,
    totalAmount: 0,
  });
});

test('normalizePhoneForWhatsApp strips formatting and rejects short strings', () => {
  assert.equal(normalizePhoneForWhatsApp('+91 (98765) 43210'), '919876543210');
  assert.equal(normalizePhoneForWhatsApp('12345'), '');
});

test('buildWhatsAppLink encodes message safely', () => {
  const link = buildWhatsAppLink('+91 98765 43210', 'Order #PS-1042 confirmed!');
  assert.equal(
    link,
    'https://wa.me/919876543210?text=Order%20%23PS-1042%20confirmed!'
  );
  assert.equal(buildWhatsAppLink('12', 'Hello'), '');
});

test('renderTemplateMessage replaces variables cleanly', () => {
  const output = renderTemplateMessage(
    'Hi {{customerName}}, order {{orderNumber}} for {{amount}} is ready.',
    { customerName: 'Aarav', orderNumber: 'PS-2041', amount: '₹95,000' }
  );
  assert.equal(output, 'Hi Aarav, order PS-2041 for ₹95,000 is ready.');
});

test('getAutomationEventsForStatusChange fires correct events including order_approved', () => {
  assert.deepEqual(getAutomationEventsForStatusChange(null, 'awaiting_approval', false), [
    'order_confirmed',
  ]);
  assert.deepEqual(getAutomationEventsForStatusChange('awaiting_approval', 'approved', false), [
    'order_approved',
  ]);
  assert.deepEqual(getAutomationEventsForStatusChange('approved', 'paid', true), [
    'payment_successful',
  ]);
  assert.deepEqual(getAutomationEventsForStatusChange('review', 'ready', false), [
    'order_ready',
  ]);
  assert.deepEqual(getAutomationEventsForStatusChange('ready', 'ready', false), []);
});

test('isValidHttpUrl allows only http/https or empty string', () => {
  assert.equal(isValidHttpUrl(''), true);
  assert.equal(isValidHttpUrl('https://prgzsolvey.agency/delivery/104'), true);
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpUrl('data:text/html,test'), false);
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(sanitizeCsvCell('+1234'), `"'+1234"`);
  assert.equal(sanitizeCsvCell('Acme "Corp"'), `"Acme ""Corp"""`);
  const doc = buildCsvDocument(['Name', 'Notes'], [['Nora', '=cmd()']]);
  assert.equal(doc, `"Name","Notes"\n"Nora","'=cmd()"`);
});

test('validateUsername enforces lowercase unique format and blocks reserved names', () => {
  assert.equal(normalizeUsername('  Aarav_Patel.1  '), 'aarav_patel.1');
  assert.deepEqual(validateUsername('  Aarav_Patel.1  '), {
    ok: true,
    username: 'aarav_patel.1',
  });
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('_invalid').ok, false);
  assert.equal(validateUsername('invalid_').ok, false);
  assert.equal(validateUsername('bad..name').ok, false);
  assert.equal(validateUsername('bad name').ok, false);
  assert.equal(validateUsername('Admin').ok, false);
  assert.equal(validateUsername('owner').ok, false);
  assert.equal(validateUsername('prgzsolvey').ok, false);
});

test('evaluateGuestOrderClaim verifies exact order+email, links all unclaimed orders, and prevents duplicate claims', () => {
  assert.equal(normalizeOrderNumber('  ps-1041 '), 'PS-1041');

  const customers = [
    { id: 'cust-101', email: 'rohan@veltraxlabs.in', hasAccount: false },
    { id: 'cust-106', email: 'priya@auroracraft.in', hasAccount: true },
  ];
  const orders = [
    { id: 'ord-1', orderNumber: 'PS-1041', customerId: 'cust-101', customerEmail: 'rohan@veltraxlabs.in' },
    { id: 'ord-2', orderNumber: 'PS-1042', customerId: 'cust-101', customerEmail: 'ROHAN@veltraxlabs.in' },
    { id: 'ord-3', orderNumber: 'PS-1047', customerId: 'cust-106', customerEmail: 'priya@auroracraft.in' },
  ];

  // Brand-new customer without order number registers normally
  assert.deepEqual(
    evaluateGuestOrderClaim({
      email: 'newclient@example.in',
      customers,
      orders,
    }),
    { kind: 'new_account' }
  );

  // Existing guest email without order number is rejected prompting verification
  const missingOrderNum = evaluateGuestOrderClaim({
    email: 'rohan@veltraxlabs.in',
    customers,
    orders,
  });
  assert.equal(missingOrderNum.kind, 'reject');
  assert.equal(missingOrderNum.status, 409);

  // Valid order number + exact normalized email links ALL unclaimed orders for that email
  assert.deepEqual(
    evaluateGuestOrderClaim({
      email: '  ROHAN@veltraxlabs.in ',
      existingOrderNumber: 'ps-1041',
      customers,
      orders,
    }),
    {
      kind: 'claim_guest',
      primaryCustomerId: 'cust-101',
      orderIdsToLink: ['ord-1', 'ord-2'],
    }
  );

  // Wrong order number for email fails generically (no order data leaked)
  const wrongOrder = evaluateGuestOrderClaim({
    email: 'rohan@veltraxlabs.in',
    existingOrderNumber: 'PS-9999',
    customers,
    orders,
  });
  assert.equal(wrongOrder.kind, 'reject');
  assert.equal(wrongOrder.status, 403);
  assert.ok(!wrongOrder.error.includes('PS-1041'));

  // Using another customer's order number fails generically
  const crossOrder = evaluateGuestOrderClaim({
    email: 'newclient@example.in',
    existingOrderNumber: 'PS-1041',
    customers,
    orders,
  });
  assert.equal(crossOrder.kind, 'reject');
  assert.equal(crossOrder.status, 403);
  assert.ok(!crossOrder.error.includes('rohan'));

  // Already-claimed account/order cannot be claimed again
  const alreadyClaimed = evaluateGuestOrderClaim({
    email: 'priya@auroracraft.in',
    existingOrderNumber: 'PS-1047',
    customers,
    orders,
  });
  assert.equal(alreadyClaimed.kind, 'reject');
  assert.equal(alreadyClaimed.status, 409);
});

test('generateStrongTemporaryPassword returns unique strong random passwords with all character classes', () => {
  const sample = new Set<string>();
  for (let i = 0; i < 20; i += 1) {
    const pw = generateStrongTemporaryPassword(16);
    assert.equal(pw.length, 16);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[2-9]/);
    assert.match(pw, /[!@#$%&*\-_]/);
    sample.add(pw);
  }
  assert.equal(sample.size, 20);
  assert.equal(generateStrongTemporaryPassword(8).length, 12);
});

test('generateActionToken and hashActionToken create unique SHA-256 hashed 64-hex tokens', () => {
  const a = generateActionToken();
  const b = generateActionToken();
  assert.notEqual(a.rawToken, b.rawToken);
  assert.notEqual(a.tokenHash, b.tokenHash);
  assert.notEqual(a.rawToken, a.tokenHash);
  assert.equal(isValidActionTokenFormat(a.rawToken), true);
  assert.equal(isValidActionTokenFormat('short'), false);
  assert.equal(hashActionToken(a.rawToken), a.tokenHash);
});

test('ActionRateLimiter enforces cooldown, window caps, expiry, and per-key isolation', () => {
  const limiter = new ActionRateLimiter({
    cooldownMs: 60_000,
    maxPerWindow: 2,
    windowMs: 600_000,
  });
  const t0 = 1_000_000;
  assert.equal(limiter.checkAndConsume('a@example.com', t0).allowed, true);
  // Cooldown blocks immediate retry
  assert.equal(limiter.checkAndConsume('a@example.com', t0 + 10_000).allowed, false);
  // Different key is isolated
  assert.equal(limiter.checkAndConsume('b@example.com', t0 + 10_000).allowed, true);
  // After cooldown, 2nd send allowed
  assert.equal(limiter.checkAndConsume('a@example.com', t0 + 61_000).allowed, true);
  // After cooldown again, window cap (2 per 10min) still blocks
  assert.equal(limiter.checkAndConsume('a@example.com', t0 + 130_000).allowed, false);
  // Once window expires, allowed again
  assert.equal(limiter.checkAndConsume('a@example.com', t0 + 601_000).allowed, true);
});

test('isValidSenderEmail accepts plain and display-name sender formats and rejects invalid values', () => {
  assert.equal(isValidSenderEmail('noreply@prgzsolvey.in'), true);
  assert.equal(isValidSenderEmail('PRGZ SOLVEY <noreply@prgzsolvey.in>'), true);
  assert.equal(isValidSenderEmail(''), false);
  assert.equal(isValidSenderEmail('not-an-email'), false);
  assert.equal(isValidSenderEmail('PRGZ <>'), false);
});


