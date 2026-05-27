import 'dotenv/config';
import { AiService } from '../src/modules/ai/ai.service';

async function main() {
  const ai = new AiService();
  if (!ai.isConfigured()) {
    throw new Error('OpenAI is not configured. Check OPENAI_API_KEY in backend/.env');
  }

  const result = await ai.suggestScenarioDefaults({
    method: 'POST',
    url: 'https://api.example.com/accounts',
    scenario: {
      parameters: [
        { name: 'tenantCode', location: 'body', category: 'tenant_identifier', valueShape: 'string' },
        { name: 'accountId', location: 'body', category: 'resource_owner_identifier', valueShape: 'string' },
      ],
    },
    policy: {
      destructiveMethodsAllowed: false,
      maxRequestsPerRun: 10,
    },
  });

  if (!result) {
    throw new Error('OpenAI service returned no result');
  }

  console.log(JSON.stringify(result, null, 2));
}

void main();
