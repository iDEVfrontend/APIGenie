import { ScenarioBuilderService } from '../../src/modules/testing/scenario/scenario-builder.service';
import { ParameterClassifierService } from '../../src/modules/testing/scenario/parameter-classifier.service';

describe('ScenarioBuilderService', () => {
  const service = new ScenarioBuilderService(new ParameterClassifierService());

  it.each(['/users/login', '/users/register', '/users/registration', '/signup', '/forgot-password', '/verify-otp'])(
    'marks public auth-flow endpoint %s as not requiring bearer auth',
    (path) => {
      const scenario = service.build({
        method: 'POST',
        url: `https://api.example.com${path}`,
        headers: { Authorization: 'Bearer pasted-token', apikey: 'key' },
        queryParams: {},
        body: { email: 'user@example.com' },
      });

      expect(scenario.endpointType).toBe('authentication');
      expect(scenario.endpointProfile).toBe('public_auth_flow');
      expect(scenario.authRequired).toBe(false);
    },
  );

  it('does not mark normal protected endpoints as public auth flow', () => {
    const scenario = service.build({
      method: 'GET',
      url: 'https://api.example.com/orders',
      headers: { Authorization: 'Bearer token' },
      queryParams: {},
    });

    expect(scenario.endpointType).toBe('read');
    expect(scenario.endpointProfile).toBe('protected_read');
    expect(scenario.authRequired).toBe(true);
  });

  it('classifies financial mutation endpoints as financial operations', () => {
    const scenario = service.build({
      method: 'POST',
      url: 'https://api.example.com/wallet/transfer',
      headers: { Authorization: 'Bearer token' },
      queryParams: {},
      body: { amount: 100, walletId: 'wallet-1' },
    });

    expect(scenario.endpointType).toBe('financial');
    expect(scenario.endpointProfile).toBe('financial_operation');
    expect(scenario.riskCategory).toBe('high');
  });
});
