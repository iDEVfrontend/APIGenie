import { ParameterClassifierService } from '../../src/modules/testing/scenario/parameter-classifier.service';

describe('ParameterClassifierService', () => {
  const service = new ParameterClassifierService();

  it('classifies tenant, owner, auth, financial, and sensitive fields', () => {
    const result = service.classify({
      headers: { Authorization: 'Bearer x' },
      queryParams: { tenantCode: 'TENANT_A' },
      body: { accountId: 'acc_1', amount: 50, password: 'secret' },
    });

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Authorization', category: 'sensitive' }),
        expect.objectContaining({ name: 'tenantCode', category: 'tenant_identifier' }),
        expect.objectContaining({ name: 'accountId', category: 'resource_owner_identifier' }),
        expect.objectContaining({ name: 'amount', category: 'financial' }),
        expect.objectContaining({ name: 'password', category: 'sensitive' }),
      ]),
    );
  });
});
