import { Injectable } from '@nestjs/common';

@Injectable()
export class RedactionService {
  redact(value: unknown): unknown {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map((entry) => this.redact(entry));
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
        const isSensitive = ['authorization', 'token', 'password', 'secret', 'cookie', 'apikey', 'api_key'].some((pattern) =>
          key.toLowerCase().includes(pattern),
        );
        return [key, isSensitive ? '[REDACTED]' : this.redact(entry)];
      }),
    );
  }
}
