import { Injectable } from '@nestjs/common';
import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';
import { Validator } from './validator.interface';

@Injectable()
export class DataProtectionValidator implements Validator {
  name = 'data_protection';

  generate(_context: ValidationContext): TestCase[] {
    return [];
  }

  validate(result: TestExecutionResult): FindingDraft[] {
    const snapshot = JSON.stringify(result.responseSnapshot ?? '').toLowerCase();
    const exposed = [
      'password',
      'secret',
      'api_key',
      'apikey',
      'bearer ',
      'stack trace',
      'exception',
      'java.lang.',
      'org.springframework',
      'traceid',
      'select ',
      'syntax error',
      'jdbc',
      'hibernate',
      'file:',
      'c:\\',
      '/var/',
      'accesskeyid',
      'private_key',
    ].some((pattern) => snapshot.includes(pattern));
    if (!exposed) return [];
    return [
      {
        issue: 'Sensitive data or internal error exposure',
        severity: 'Critical',
        category: 'Data Protection / Error Handling',
        summary: 'Response contains sensitive-data or internal-error indicators.',
        evidence: 'Response contains sensitive-data or internal-error indicators.',
        impact: 'Sensitive values or internal implementation details may be exposed.',
        recommendation: 'Redact secrets, minimize response fields, and return generic production errors.',
        expectedBehaviour: 'The API should not expose secrets, stack traces, framework errors, or internal implementation details.',
        retestCriteria: 'Repeat the request and confirm that sensitive values and internal errors are not present in the response.',
        scenario: result.testCase.scenario,
      },
    ];
  }
}
