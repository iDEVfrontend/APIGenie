import { Injectable } from '@nestjs/common';

@Injectable()
export class PayloadLibraryService {
  injectionPayloads(): string[] {
    return ["' OR '1'='1", '<script>alert(1)</script>', '&& whoami', '../etc/passwd'];
  }

  invalidValuesForShape(shape: string): unknown[] {
    const values: Record<string, unknown[]> = {
      string: ['', null, 'x'.repeat(300), '<invalid>'],
      number: [null, -1, 'not-a-number', Number.MAX_SAFE_INTEGER],
      boolean: [null, 'not-a-boolean'],
      array: [null, 'not-an-array'],
      object: [null, 'not-an-object'],
    };
    return values[shape] ?? [null, '', 'invalid'];
  }
}
