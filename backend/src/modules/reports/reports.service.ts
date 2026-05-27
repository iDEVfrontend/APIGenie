import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateReportDto } from './dto/create-report.dto';

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
  ) {}

  async create(userId: string, dto: CreateReportDto) {
    await this.projectsService.findOwned(dto.projectId, userId);
    const testRun = dto.testRunId
      ? await this.prisma.testRun.findUnique({ where: { id: dto.testRunId }, include: { results: true, findings: true } })
      : null;
    const content = this.render(dto.format, testRun);
    return this.prisma.report.create({
      data: {
        projectId: dto.projectId,
        testRunId: dto.testRunId,
        format: dto.format,
        content,
      },
    });
  }

  findByProject(userId: string, projectId: string) {
    return this.projectsService.findOwned(projectId, userId).then(() =>
      this.prisma.report.findMany({
        where: { projectId },
        orderBy: { generatedAt: 'desc' },
      }),
    );
  }

  private render(
    format: string,
    testRun: {
      status: string;
      totalTests: number;
      passedTests: number;
      failedTests: number;
      aiSuggestions?: unknown;
      findings: unknown[];
      results: unknown[];
    } | null,
  ): string {
    const payload = {
      summary: {
        status: testRun?.status,
        totalTests: testRun?.totalTests,
        passedTests: testRun?.passedTests,
        failedTests: testRun?.failedTests,
      },
      findings: testRun?.findings ?? [],
      results: testRun?.results ?? [],
      coverage: this.coverage(testRun?.aiSuggestions),
    };

    if (format === 'json') return JSON.stringify(payload, null, 2);
    if (format === 'html') {
      return `
<article>
  <h1>APIGenie Test Report</h1>
  <section>
    <h2>Summary</h2>
    <ul>
      <li>Status: ${payload.summary.status ?? 'N/A'}</li>
      <li>Total tests: ${payload.summary.totalTests ?? 0}</li>
      <li>Passed: ${payload.summary.passedTests ?? 0}</li>
      <li>Failed: ${payload.summary.failedTests ?? 0}</li>
    </ul>
  </section>
  <section>
    <h2>Coverage</h2>
    <ul>
      ${payload.coverage.items
        .map((item) => `<li>${this.escape(item.area)}: ${this.escape(item.status)} - ${this.escape(item.reason)}</li>`)
        .join('')}
    </ul>
  </section>
  <section>
    <h2>Findings</h2>
    ${payload.findings
      .map(
        (finding) => `<div>
          <h3>${this.escape(String((finding as { issue?: string }).issue ?? 'Finding'))}</h3>
          <p><strong>Severity:</strong> ${this.escape(String((finding as { severity?: string }).severity ?? 'N/A'))}</p>
          <p><strong>Evidence:</strong> ${this.escape(String((finding as { evidence?: string }).evidence ?? ''))}</p>
          <p><strong>Recommendation:</strong> ${this.escape(String((finding as { recommendation?: string }).recommendation ?? ''))}</p>
        </div>`,
      )
      .join('')}
  </section>
</article>`.trim();
    }
    const findings = payload.findings
      .map((finding) => {
        const item = finding as { issue?: string; severity?: string; evidence?: string; recommendation?: string };
        return `## ${item.issue ?? 'Finding'}\n\n- Severity: ${item.severity ?? 'N/A'}\n- Evidence: ${item.evidence ?? ''}\n- Recommendation: ${item.recommendation ?? ''}`;
      })
      .join('\n\n');
    return `# APIGenie Test Report

## Summary

- Status: ${payload.summary.status ?? 'N/A'}
- Total tests: ${payload.summary.totalTests ?? 0}
- Passed: ${payload.summary.passedTests ?? 0}
- Failed: ${payload.summary.failedTests ?? 0}

## Coverage

${payload.coverage.items.map((item) => `- ${item.area}: ${item.status} - ${item.reason}`).join('\n') || '- N/A'}

${findings || 'No findings.'}
`;
  }

  private coverage(value: unknown): { items: Array<{ area: string; status: string; reason: string }> } {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { items: [] };
    const coverage = (value as { coverage?: unknown }).coverage;
    if (!coverage || typeof coverage !== 'object' || Array.isArray(coverage)) return { items: [] };
    const items = (coverage as { items?: unknown }).items;
    if (!Array.isArray(items)) return { items: [] };
    return {
      items: items
        .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
        .map((item) => {
          const record = item as Record<string, unknown>;
          return {
            area: String(record.area ?? 'Unknown'),
            status: String(record.status ?? 'unknown'),
            reason: String(record.reason ?? ''),
          };
        }),
    };
  }

  private escape(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
