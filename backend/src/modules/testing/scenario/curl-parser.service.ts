import { BadRequestException, Injectable } from '@nestjs/common';
import { ParsedRequest } from '../types/testing.types';

@Injectable()
export class CurlParserService {
  parse(curlRaw: string): ParsedRequest {
    const tokens = this.tokenize(curlRaw.trim());
    if (tokens.length === 0) {
      throw new BadRequestException('Request input is empty');
    }

    if (tokens[0].toLowerCase() === 'postman' && tokens[1]?.toLowerCase() === 'request') {
      return this.parsePostmanRequest(tokens);
    }

    if (tokens[0].toLowerCase() !== 'curl') {
      throw new BadRequestException('Input must start with curl or postman request');
    }

    let method = 'GET';
    let url = '';
    const headers: Record<string, string> = {};
    let body: unknown;

    for (let index = 1; index < tokens.length; index += 1) {
      const token = tokens[index];
      const next = tokens[index + 1];

      if ((token === '-X' || token === '--request') && next) {
        method = next.toUpperCase();
        index += 1;
        continue;
      }

      if ((token === '-H' || token === '--header') && next) {
        this.assignHeader(headers, next);
        index += 1;
        continue;
      }

      if (['-d', '--data', '--data-raw', '--data-binary'].includes(token) && next) {
        body = this.parseBody(next);
        if (method === 'GET' && body !== undefined) {
          method = 'POST';
        }
        index += 1;
        continue;
      }

      if (!token.startsWith('-') && !url) {
        url = token;
      }
    }

    if (!url) {
      throw new BadRequestException('cURL request is missing a URL');
    }

    const parsedUrl = new URL(url);
    return {
      method,
      url,
      headers,
      queryParams: Object.fromEntries(parsedUrl.searchParams.entries()),
      body,
    };
  }

  private parsePostmanRequest(tokens: string[]): ParsedRequest {
    let method = 'GET';
    let url = '';
    const headers: Record<string, string> = {};
    let body: unknown;

    for (let index = 2; index < tokens.length; index += 1) {
      const token = tokens[index];
      const next = tokens[index + 1];

      if (this.isHttpMethod(token) && !url) {
        method = token.toUpperCase();
        continue;
      }

      if (!token.startsWith('-') && !url) {
        url = token;
        continue;
      }

      if ((token === '--method' || token === '-X') && next) {
        method = next.toUpperCase();
        index += 1;
        continue;
      }

      if ((token === '--header' || token === '-H') && next) {
        this.assignHeader(headers, next);
        index += 1;
        continue;
      }

      if (token === '--body' && next !== undefined) {
        body = this.parseBody(next);
        index += 1;
        continue;
      }

      if (token === '--auth-bearer-token' && next) {
        headers.Authorization = headers.Authorization ?? `Bearer ${next}`;
        index += 1;
      }
    }

    if (!url) {
      throw new BadRequestException('Postman request is missing a URL');
    }

    const parsedUrl = new URL(url);
    return {
      method,
      url,
      headers,
      queryParams: Object.fromEntries(parsedUrl.searchParams.entries()),
      body,
    };
  }

  private parseBody(raw: string): unknown {
    if (raw.trim() === '') return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  private assignHeader(headers: Record<string, string>, raw: string) {
    const separator = raw.indexOf(':');
    if (separator > 0) {
      headers[raw.slice(0, separator).trim()] = raw.slice(separator + 1).trim();
    }
  }

  private tokenize(input: string): string[] {
    const tokens: string[] = [];
    let current = '';
    let quote: '"' | "'" | null = null;
    let tokenStarted = false;

    for (let index = 0; index < input.length; index += 1) {
      const char = input[index];
      const next = input[index + 1];

      if (char === '\\' && !quote && (next === '\n' || next === '\r')) {
        if (next === '\r' && input[index + 2] === '\n') {
          index += 2;
        } else {
          index += 1;
        }
        continue;
      }

      if ((char === '"' || char === "'") && !quote) {
        quote = char;
        tokenStarted = true;
        continue;
      }
      if (char === quote) {
        quote = null;
        continue;
      }
      if (/\s/.test(char) && !quote) {
        if (tokenStarted) {
          tokens.push(current);
          current = '';
          tokenStarted = false;
        }
        continue;
      }
      if (char === '\\' && input[index + 1]) {
        index += 1;
        current += input[index];
        tokenStarted = true;
        continue;
      }
      current += char;
      tokenStarted = true;
    }

    if (quote) {
      throw new BadRequestException('cURL request has an unclosed quote');
    }
    if (tokenStarted) {
      tokens.push(current);
    }
    return tokens;
  }

  private isHttpMethod(value: string): boolean {
    return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(value.toUpperCase());
  }
}
