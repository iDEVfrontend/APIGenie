import { Injectable } from '@nestjs/common';
import { ApiScenario, ParsedRequest } from '../types/testing.types';
import { ParameterClassifierService } from './parameter-classifier.service';

@Injectable()
export class ScenarioBuilderService {
  constructor(private readonly classifier: ParameterClassifierService) {}

  build(request: ParsedRequest): ApiScenario {
    const parsedUrl = new URL(request.url);
    const parameters = this.classifier.classify(request);
    const authHeader = Object.keys(request.headers).find((key) => key.toLowerCase() === 'authorization');
    const contentTypeHeader = Object.entries(request.headers).find(([key]) => key.toLowerCase() === 'content-type');
    const highRiskCategories = ['tenant_identifier', 'resource_owner_identifier', 'financial', 'authorization'];

    const endpointType = this.endpointTypeFor(request.method, parsedUrl.pathname);
    return {
      endpointType,
      endpointProfile: this.profileFor(endpointType, request.method, parsedUrl.pathname),
      authRequired: !this.isPublicAuthFlow(parsedUrl.pathname),
      authType: authHeader ? this.authTypeFor(request.headers[authHeader]) : undefined,
      method: request.method.toUpperCase(),
      url: request.url,
      path: parsedUrl.pathname,
      contentType: contentTypeHeader?.[1],
      parameters,
      riskCategory: parameters.some((parameter) => highRiskCategories.includes(parameter.category)) ? 'high' : 'medium',
    };
  }

  private endpointTypeFor(method: string, path: string): string {
    const lowerPath = path.toLowerCase();
    if (this.isPublicAuthFlow(path) || lowerPath.includes('auth')) return 'authentication';
    if (lowerPath.includes('transfer') || lowerPath.includes('payment') || lowerPath.includes('wallet')) return 'financial';
    if (lowerPath.includes('profile') || lowerPath.includes('account')) return 'profile';
    if (method.toUpperCase() === 'GET') return 'read';
    return 'mutation';
  }

  private profileFor(endpointType: string, method: string, path: string): string {
    if (endpointType === 'authentication') return 'public_auth_flow';
    if (endpointType === 'financial') return 'financial_operation';
    if (endpointType === 'profile') return method.toUpperCase() === 'GET' ? 'protected_read' : 'profile_update';
    if (method.toUpperCase() === 'GET') return 'protected_read';
    if (['POST', 'PUT', 'PATCH'].includes(method.toUpperCase())) return 'protected_mutation';
    if (method.toUpperCase() === 'DELETE') return 'destructive_operation';
    return path ? 'generic_api' : 'generic_api';
  }

  private isPublicAuthFlow(path: string): boolean {
    const normalized = path.toLowerCase().replace(/[_\s]+/g, '-');
    return [
      'login',
      'register',
      'registration',
      'signup',
      'sign-up',
      'create-account',
      'forgot-password',
      'reset-password',
      'verify-otp',
      'resend-otp',
      'otp',
      'password-reset',
      'password/forgot',
      'password/reset',
    ].some((segment) => normalized.includes(segment));
  }

  private authTypeFor(value: string): string {
    if (value.toLowerCase().startsWith('bearer ')) return 'bearer';
    if (value.toLowerCase().startsWith('basic ')) return 'basic';
    return 'custom';
  }
}
