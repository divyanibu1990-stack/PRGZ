import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsvDocument,
  buildWhatsAppLink,
  calculateOrderTotals,
  canCustomerPayOrder,
  formatCurrency,
  getAutomationEventsForStatusChange,
  isValidHttpUrl,
  normalizePhoneForWhatsApp,
  normalizeUsername,
  renderTemplateMessage,
  resolveOrderPrice,
  formatPackagePrice,
  sanitizeCsvCell,
  validateUsername,
} from './agencyLogic';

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

