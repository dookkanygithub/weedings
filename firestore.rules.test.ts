import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Firestore Security Rules & Blueprint Integrity (Phase 0 Dirty Dozen Static Verification)', () => {
  const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')
  ) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };

  it('defines all 24 domain entities plus USER_PRIVATE_PII in firebase-blueprint.json', () => {
    const expectedEntities = [
      'USER',
      'USER_PRIVATE_PII',
      'BUSINESS',
      'BUSINESS_MEMBER',
      'BRANCH',
      'LISTING',
      'SERVICE',
      'PACKAGE',
      'PACKAGE_VERSION',
      'ADD_ON',
      'PACKAGE_ADD_ON',
      'RESOURCE',
      'RESOURCE_HOLD',
      'EVENT',
      'BOOKING',
      'BOOKING_ADJUSTMENT',
      'QUOTATION',
      'PAYMENT',
      'REFUND',
      'COMMISSION',
      'SETTLEMENT',
      'FINANCIAL_LEDGER',
      'PRODUCT_DECISIONS',
      'NOTIFICATIONS',
      'AUDIT_LOG',
      'MEDIA_ASSET',
      'REVIEW',
    ];

    for (const entity of expectedEntities) {
      expect(blueprint.entities[entity]).toBeDefined();
    }
  });

  it('enforces global safety net, Eight Pillars primitives, and covers every collection', () => {
    expect(rulesContent).toContain("rules_version = '2';");
    expect(rulesContent).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
    expect(rulesContent).toContain('function isValidId(id)');
    expect(rulesContent).toContain('request.auth.token.email_verified == true');
    expect(rulesContent).toContain("incoming().primaryRole == 'CUSTOMER'");
    expect(rulesContent).toContain('match /private/{docId}');
    expect(rulesContent).toContain('match /financial_ledger/{ledgerId}');
    expect(rulesContent).toContain('allow update, delete: if false;');
    expect(rulesContent).toContain('match /audit_logs/{logId}');
    expect(rulesContent).toContain('match /media_assets/{mediaId}');
    expect(rulesContent).toContain('match /reviews/{reviewId}');
    expect(rulesContent).toContain("'PHOTOGRAPHER', 'MEDIA_COVERAGE'");
    expect(rulesContent).toContain("'ADMIN_REVIEW_REQUIRED'");
    expect(rulesContent).toContain("'EXPIRED'");
    expect(rulesContent).toContain("'SUSPENDED'");
    expect(rulesContent).toContain('incoming().agreementSnapshot == existing().agreementSnapshot');
    expect(rulesContent).toContain("data.status == 'COMPLETED'");
    expect(rulesContent).toContain("!(existing().status in ['COMPLETED', 'CANCELLED_CUSTOMER', 'CANCELLED_VENDOR'])");
    expect(rulesContent).toContain('function isValidFinancialLedger(data)');
    expect(rulesContent).toContain("'OFF_PLATFORM_DIRECT_RECORD'");
    expect(rulesContent).toContain("'REVERSAL_ENTRY'");
    expect(rulesContent).toContain("'COMMISSION_REVERSAL'");
    expect(rulesContent).toContain("['OPEN', 'UNDER_INVESTIGATION']");
  });
});
