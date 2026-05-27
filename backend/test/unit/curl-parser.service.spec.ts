import { BadRequestException } from '@nestjs/common';
import { CurlParserService } from '../../src/modules/testing/scenario/curl-parser.service';

describe('CurlParserService', () => {
  const service = new CurlParserService();

  it('parses method, url, headers, query params, and json body', () => {
    const result = service.parse(
      `curl -X POST "https://api.example.com/users?tenantCode=A" -H "Authorization: Bearer token" -H "Content-Type: application/json" --data-raw '{"userId":"123"}'`,
    );

    expect(result.method).toBe('POST');
    expect(result.url).toBe('https://api.example.com/users?tenantCode=A');
    expect(result.headers.Authorization).toBe('Bearer token');
    expect(result.queryParams.tenantCode).toBe('A');
    expect(result.body).toEqual({ userId: '123' });
  });

  it('rejects non-curl input', () => {
    expect(() => service.parse('wget https://api.example.com')).toThrow(BadRequestException);
  });

  it('parses postman request export format', () => {
    const result = service.parse(
      `postman request 'https://api.example.com/plans?region=NG' --header 'apikey: secret' --header 'tenantCode: tenant1db' --auth-bearer-token 'token-value' --body ''`,
    );

    expect(result.method).toBe('GET');
    expect(result.url).toBe('https://api.example.com/plans?region=NG');
    expect(result.headers.apikey).toBe('secret');
    expect(result.headers.tenantCode).toBe('tenant1db');
    expect(result.headers.Authorization).toBe('Bearer token-value');
    expect(result.queryParams.region).toBe('NG');
    expect(result.body).toBeUndefined();
  });

  it('parses multiline postman requests without turning line continuations into body content', () => {
    const result = service.parse(
      `postman request 'https://api.example.com/plans?region=NG' \\
  --header 'apikey: secret' \\
  --header 'tenantCode: tenant1db' \\
  --header 'Authorization: Bearer header-token' \\
  --body '' \\
  --auth-bearer-token 'token-value'`,
    );

    expect(result.method).toBe('GET');
    expect(result.url).toBe('https://api.example.com/plans?region=NG');
    expect(result.headers.apikey).toBe('secret');
    expect(result.headers.tenantCode).toBe('tenant1db');
    expect(result.headers.Authorization).toBe('Bearer header-token');
    expect(result.queryParams.region).toBe('NG');
    expect(result.body).toBeUndefined();
  });

  it('keeps postman cli exports as GET when no method is provided and the body is empty', () => {
    const result = service.parse(
      `postman request 'https://hero-mvne-be.mobiliseconnect.com:7960/api/travelsuite/plans/zones/initial/countries' \\
--header 'apikey: secret' \\
--header 'companyCode: Backend-Ozi' \\
--header 'mvnoId: 1' \\
--header 'mvneId: 1' \\
--header 'tenantCode: tenant1db' \\
--header 'Authorization: Bearer token' \\
--body '' \\
--auth-bearer-token 'token'`,
    );

    expect(result.method).toBe('GET');
    expect(result.url).toBe('https://hero-mvne-be.mobiliseconnect.com:7960/api/travelsuite/plans/zones/initial/countries');
    expect(result.headers.companyCode).toBe('Backend-Ozi');
    expect(result.body).toBeUndefined();
  });

  it('keeps postman cli exports as GET when no method is provided even if a body is present', () => {
    const result = service.parse(
      `postman request 'https://api.example.com/users' \\
--header 'apikey: secret' \\
--header 'companycode: Postman' \\
--body '{"msisdn":"883240012106759"}'`,
    );

    expect(result.method).toBe('GET');
    expect(result.url).toBe('https://api.example.com/users');
    expect(result.body).toEqual({ msisdn: '883240012106759' });
  });

  it('parses postman requests with method before the url', () => {
    const result = service.parse(`postman request POST 'https://api.example.com/plans' --body ''`);

    expect(result.method).toBe('POST');
    expect(result.url).toBe('https://api.example.com/plans');
    expect(result.body).toBeUndefined();
  });
});
