import { FindingDraft, TestCase, TestExecutionResult, ValidationContext } from '../types/testing.types';

export interface Validator {
  name: string;
  generate(context: ValidationContext): TestCase[];
  validate(result: TestExecutionResult): FindingDraft[];
}
