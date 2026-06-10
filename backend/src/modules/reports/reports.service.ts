import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { CreateReportDto } from './dto/create-report.dto';

type ReportEndpoint = {
  id: string;
  name: string | null;
  method: string;
  url: string;
  testRuns: Array<{
    id: string;
    status: string;
    totalTests: number;
    passedTests: number;
    failedTests: number;
    durationMs: number | null;
    executedAt: Date | null;
    createdAt: Date;
    aiSuggestions: unknown;
    findings: Array<{
      id: string;
      issue: string;
      severity: string;
      evidence: string | null;
      impact: string | null;
      recommendation: string | null;
      scenario: string | null;
      affectedEndpoint: string | null;
      details: unknown;
    }>;
    results: Array<{
      id: string;
      testType: string;
      scenario: string;
      status: string;
      responseCode: number | null;
      responseTime: number | null;
      evidence: string | null;
    }>;
  }>;
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projectsService: ProjectsService,
  ) {}

  async create(userId: string, dto: CreateReportDto) {
    const project = await this.projectsService.findOwned(dto.projectId, userId);
    const excluded = new Set(dto.excludedEndpointIds ?? []);
    const endpoints = await this.prisma.endpoint.findMany({
      where: {
        projectId: dto.projectId,
        id: { notIn: [...excluded] },
      },
      orderBy: [{ createdAt: 'asc' }],
      include: {
        testRuns: {
          orderBy: [{ executedAt: 'desc' }, { createdAt: 'desc' }],
          take: 1,
          include: {
            findings: { orderBy: [{ severity: 'asc' }, { createdAt: 'asc' }] },
            results: { orderBy: { createdAt: 'asc' } },
          },
        },
      },
    });
    const report = this.buildProjectReport(project.name, endpoints as ReportEndpoint[], excluded.size);
    const content = dto.format === 'pdf' ? this.renderPdf(report) : this.renderHtml(report);
    return {
      id: randomUUID(),
      projectId: dto.projectId,
      testRunId: null,
      format: dto.format,
      content,
      generatedAt: new Date(),
    };
  }

  findByProject(userId: string, projectId: string) {
    return this.projectsService.findOwned(projectId, userId).then(() => []);
  }

  private buildProjectReport(projectName: string, endpoints: ReportEndpoint[], excludedCount: number) {
    const included = endpoints.map((endpoint) => ({ endpoint, run: endpoint.testRuns[0] })).filter((entry) => entry.run);
    const allFindings = included.flatMap(({ endpoint, run }) =>
      run.findings.map((finding) => ({
        ...finding,
        endpointName: endpoint.name || endpoint.url,
        method: endpoint.method,
        url: endpoint.url,
      })),
    );
    const allResults = included.flatMap(({ run }) => run.results);
    const severityCounts = this.countBySeverity(allFindings);
    const categoryCounts = this.countByCategory(allFindings);
    const testGroups = this.testGroups(included.flatMap(({ run }) => run.results));
    const score = this.auditScore(severityCounts, allResults.length);
    return {
      projectName,
      generatedAt: new Date(),
      excludedCount,
      totalEndpoints: endpoints.length,
      endpointsWithRuns: included.length,
      totals: {
        tests: included.reduce((sum, item) => sum + item.run.totalTests, 0),
        passed: included.reduce((sum, item) => sum + item.run.passedTests, 0),
        failed: included.reduce((sum, item) => sum + item.run.failedTests, 0),
        findings: allFindings.length,
      },
      score,
      severityCounts,
      categoryCounts,
      testGroups,
      endpoints: included.map(({ endpoint, run }) => ({
        id: endpoint.id,
        name: endpoint.name || endpoint.url,
        method: endpoint.method,
        url: endpoint.url,
        status: run.status,
        totalTests: run.totalTests,
        passedTests: run.passedTests,
        failedTests: run.failedTests,
        durationMs: run.durationMs ?? 0,
        findingCount: run.findings.length,
        executedAt: run.executedAt ?? run.createdAt,
      })),
      topFindings: this.topFindings(allFindings, 150),
    };
  }

  private countBySeverity(findings: Array<{ severity: string }>) {
    const counts = { Critical: 0, High: 0, Major: 0, Medium: 0, Minor: 0, Low: 0, Info: 0 };
    for (const finding of findings) {
      const key = this.normalizedSeverity(finding.severity);
      counts[key] += 1;
    }
    return counts;
  }

  private countByCategory(findings: Array<{ details: unknown; issue: string }>) {
    const counts = new Map<string, number>();
    for (const finding of findings) {
      const category = this.findingCategory(finding);
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }));
  }

  private testGroups(results: Array<{ testType: string; status: string }>) {
    const groups = new Map<
      string,
      { title: string; total: number; passed: number; failed: number; blocked: number; error: number; types: Map<string, number> }
    >();
    for (const result of results) {
      const title = this.testGroupTitle(result.testType);
      const group = groups.get(title) ?? {
        title,
        total: 0,
        passed: 0,
        failed: 0,
        blocked: 0,
        error: 0,
        types: new Map<string, number>(),
      };
      group.total += 1;
      if (result.status === 'passed') group.passed += 1;
      else if (result.status === 'blocked') group.blocked += 1;
      else if (result.status === 'error') group.error += 1;
      else group.failed += 1;
      const label = this.testTypeLabel(result.testType);
      group.types.set(label, (group.types.get(label) ?? 0) + 1);
      groups.set(title, group);
    }
    return ['Functional Checks', 'Security Checks', 'Business Requirement Checks', 'Performance Checks']
      .map((title) => groups.get(title))
      .filter((group): group is NonNullable<typeof group> => Boolean(group))
      .map((group) => ({
        title: group.title,
        total: group.total,
        passed: group.passed,
        failed: group.failed,
        blocked: group.blocked,
        error: group.error,
        types: [...group.types.entries()].map(([name, count]) => ({ name, count })),
      }));
  }

  private testGroupTitle(testType: string) {
    if (['baseline', 'input_validation', 'method_validation', 'required_fields', 'content_negotiation'].includes(testType)) {
      return 'Functional Checks';
    }
    if (['business_rule'].includes(testType)) return 'Business Requirement Checks';
    if (['rate_limit', 'performance_stability', 'performance_concurrency', 'resource_consumption'].includes(testType)) return 'Performance Checks';
    return 'Security Checks';
  }

  private testTypeLabel(testType: string) {
    return testType
      .split('_')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  private topFindings(
    findings: Array<{
      issue: string;
      severity: string;
      evidence: string | null;
      impact: string | null;
      recommendation: string | null;
      scenario: string | null;
      endpointName: string;
      method: string;
      url: string;
      details: unknown;
    }>,
    limit: number,
  ) {
    const rank = { Critical: 0, High: 1, Major: 2, Medium: 3, Minor: 4, Low: 5, Info: 6 };
    return findings
      .sort((a, b) => rank[this.normalizedSeverity(a.severity)] - rank[this.normalizedSeverity(b.severity)])
      .slice(0, limit)
      .map((finding) => ({
        title: this.findingTitle(finding),
        severity: this.normalizedSeverity(finding.severity),
        category: this.findingCategory(finding),
        endpoint: finding.endpointName,
        method: finding.method,
        scenario: finding.scenario ?? '',
        evidence: finding.evidence ?? '',
        impact: finding.impact ?? '',
        recommendation: finding.recommendation ?? '',
      }));
  }

  private auditScore(severityCounts: Record<string, number>, totalTests: number) {
    const penalty =
      severityCounts.Critical * 18 +
      severityCounts.High * 12 +
      severityCounts.Major * 9 +
      severityCounts.Medium * 6 +
      severityCounts.Minor * 3 +
      severityCounts.Low;
    const coverageBonus = Math.min(8, Math.floor(totalTests / 25));
    return Math.max(0, Math.min(100, 100 - penalty + coverageBonus));
  }

  private renderHtml(report: ReturnType<ReportsService['buildProjectReport']>) {
    const maxSeverity = Math.max(1, ...Object.values(report.severityCounts));
    const rows = report.topFindings
      .map(
        (finding) => `<tr>
          <td><span class="pill ${finding.severity.toLowerCase()}">${this.escape(finding.severity)}</span></td>
          <td><strong>${this.escape(finding.title)}</strong><small>${this.escape(finding.category)}</small></td>
          <td>${this.escape(finding.endpoint)}<small>${this.escape(finding.method)} - ${this.escape(finding.scenario)}</small></td>
          <td>${this.escape(this.compact(finding.recommendation || finding.evidence, 180))}</td>
        </tr>`,
      )
      .join('');
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>APIGenie Project Audit Report</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#eef2f5;color:#17202a;font:13px/1.45 Arial,Helvetica,sans-serif}.page{max-width:1180px;margin:0 auto;padding:22px}.hero{display:grid;grid-template-columns:minmax(320px,360px) 1fr;gap:18px;align-items:start}.card{background:#fff;border:1px solid #d9dee5;border-radius:8px;box-shadow:0 1px 3px rgba(16,24,40,.08);overflow:hidden}.card h2,.card h1{margin:0;padding:16px 18px;border-bottom:1px solid #e5e8ed}.card h2 span{font-size:16px}.muted{color:#64748b}.score{display:grid;grid-template-columns:minmax(0,1fr) 132px;gap:14px;align-items:center;padding:18px}.score p{margin:0}.donut{width:118px;height:118px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(#4caf50 calc(var(--score)*1%),#e5e7eb 0)}.donut span{display:flex;flex-direction:column;align-items:center;justify-content:center;width:82px;height:82px;border-radius:50%;background:#fff;font-size:30px;font-weight:700;line-height:1}.donut small{margin-top:4px;font-size:11px;font-weight:700;line-height:1.1;text-align:center}.tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 18px 16px}.tab{border:1px solid #d7dce3;border-radius:7px;padding:9px;text-align:center;font-weight:700}.tab.active{background:#ececec}.metric{padding:16px 18px;border-top:1px solid #edf0f4}.metric-head{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:20px;font-weight:700}.bar{height:11px;border-radius:999px;background:#edf0f4;overflow:hidden;margin:10px 0}.bar b{display:block;height:100%;background:#352356}.checks{display:grid;gap:8px}.check{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px}.check span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.summary{display:flex;gap:6px;align-items:center}.summary b{min-width:22px;text-align:center;border-radius:6px;padding:2px 5px;background:#e8eef5}.badges{display:flex;gap:5px}.mini{min-width:23px;text-align:center;border-radius:6px;padding:2px 5px;font-weight:700}.critical,.high{background:#e33f68;color:white}.major,.medium{background:#ff914d;color:#171717}.minor,.low{background:#ffeb5b;color:#171717}.info{background:#d7dce3;color:#111827}.overview{padding:16px 28px 8px}.chart{display:grid;gap:12px;margin:20px 0}.chart-row{display:grid;grid-template-columns:84px minmax(0,1fr) 34px;align-items:center;gap:10px}.chart-bar-wrap{height:30px;background:#f3f5f8;border:1px solid #e5e7eb;border-radius:3px;overflow:hidden}.chart-bar{height:100%;border-radius:2px}.topline{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:14px 18px;border-bottom:1px solid #edf0f4}.stat{border:1px solid #e2e8f0;border-radius:7px;padding:10px}.stat strong{display:block;font-size:22px}.table{width:100%;border-collapse:collapse}.table th,.table td{border-top:1px solid #e5e7eb;padding:11px;text-align:left;vertical-align:top}.table th{font-size:11px;text-transform:uppercase;color:#64748b;background:#f8fafc}.pill{display:inline-block;border-radius:999px;padding:4px 10px;font-weight:700}.table small{display:block;color:#64748b;margin-top:4px}.endpoints{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px;padding:16px}.endpoint{border:1px solid #e2e8f0;border-radius:7px;padding:10px}.footer{margin-top:14px;color:#64748b;font-size:12px}@media print{body{background:#fff}.page{padding:0}.card{box-shadow:none;break-inside:avoid}.hero{grid-template-columns:320px 1fr}.no-print{display:none}}
</style>
</head>
<body>
<main class="page">
  <section class="hero">
    <aside class="card">
      <h1>APIGenie Security Audit</h1>
      <div class="score">
        <p>This is the audit score for <strong>${this.escape(report.projectName)}</strong>, calculated from latest validation runs across included project requests.</p>
        <div class="donut" style="--score:${report.score}"><span>${report.score}<small>out of 100</small></span></div>
      </div>
      <div class="tabs"><div class="tab active">Priority Issues</div><div class="tab">All Issues</div></div>
      ${report.testGroups.map((group) => this.renderScoreBlock(group)).join('') || this.renderScoreBlock({ title: 'Validation Checks', passed: 0, total: 0, failed: 0, blocked: 0, error: 0, types: [] })}
    </aside>
    <section class="card">
      <h2>Vulnerabilities Overview<br><span class="muted">Overview of all project validation findings</span></h2>
      <div class="topline">
        <div class="stat"><span class="muted">Requests</span><strong>${report.endpointsWithRuns}/${report.totalEndpoints}</strong></div>
        <div class="stat"><span class="muted">Tests</span><strong>${report.totals.tests}</strong></div>
        <div class="stat"><span class="muted">Passed</span><strong>${report.totals.passed}</strong></div>
        <div class="stat"><span class="muted">Findings</span><strong>${report.totals.findings}</strong></div>
      </div>
      <div class="overview">
        <div class="chart">
          ${Object.entries(report.severityCounts)
            .filter(([, count]) => count > 0)
            .map(([severity, count]) => `<div class="chart-row"><b>${severity}</b><div class="chart-bar-wrap"><div class="chart-bar ${severity.toLowerCase()}" style="width:${Math.max(4, (count / maxSeverity) * 100)}%"></div></div><span>${count}</span></div>`)
            .join('') || '<p class="muted">No findings detected.</p>'}
        </div>
      </div>
    </section>
  </section>
  <section class="card" style="margin-top:18px">
    <h2>Top vulnerabilities in each severity</h2>
    <table class="table"><thead><tr><th>Severity</th><th>Issue</th><th>Request</th><th>Recommendation</th></tr></thead><tbody>${rows || '<tr><td colspan="4">No findings.</td></tr>'}</tbody></table>
  </section>
  <section class="card" style="margin-top:18px">
    <h2>Request Coverage</h2>
    <div class="endpoints">${report.endpoints
      .map((endpoint) => `<div class="endpoint"><strong>${this.escape(endpoint.name)}</strong><small>${this.escape(endpoint.method)} ${this.escape(endpoint.url)}</small><p>${endpoint.passedTests}/${endpoint.totalTests} passed - ${endpoint.findingCount} findings</p></div>`)
      .join('') || '<p class="muted">No validation runs found for included requests.</p>'}</div>
  </section>
  <p class="footer">Generated ${report.generatedAt.toISOString()} - ${report.excludedCount} request(s) excluded. Report intentionally excludes raw request/response bodies to keep file size lightweight.</p>
</main>
</body>
</html>`;
  }

  private renderScoreBlock(group: {
    title: string;
    total: number;
    passed: number;
    failed: number;
    blocked: number;
    error: number;
    types: Array<{ name: string; count: number }>;
  }) {
    const pct = group.total > 0 ? Math.round((group.passed / group.total) * 100) : 0;
    const rows = group.types
      .slice(0, 5)
      .map((type) => `<div class="check"><span>${this.escape(type.name)}</span><span class="summary"><b>${type.count}</b></span></div>`)
      .join('');
    return `<div class="metric"><div class="metric-head"><span>${this.escape(group.title)}</span><span>${group.passed}/${group.total}</span></div><div class="bar"><b style="width:${pct}%"></b></div><div class="checks">
      <div class="check"><span>Passed</span><span class="summary"><b>${group.passed}</b></span></div>
      <div class="check"><span>Failed</span><span class="summary"><b>${group.failed}</b></span></div>
      ${group.blocked > 0 ? `<div class="check"><span>Skipped</span><span class="summary"><b>${group.blocked}</b></span></div>` : ''}
      ${group.error > 0 ? `<div class="check"><span>Errors</span><span class="summary"><b>${group.error}</b></span></div>` : ''}
      ${rows}
    </div></div>`;
  }

  private renderPdf(report: ReturnType<ReportsService['buildProjectReport']>) {
    const width = 595;
    const height = 842;
    const margin = 36;
    const pages: string[][] = [];
    let ops: string[] = [];
    let y = height - margin;

    const addPage = () => {
      if (ops.length) pages.push(ops);
      ops = [];
      y = height - margin;
      rect(0, 0, width, height, '0.98 0.99 1');
      text('APIGenie Project Audit Report', margin, height - 24, 9, 'F2', '0.39 0.45 0.55');
      text(`Generated ${report.generatedAt.toISOString()}`, width - 218, height - 24, 8, 'F1', '0.39 0.45 0.55');
    };
    const ensure = (space: number) => {
      if (y - space < margin) addPage();
    };
    const rect = (x: number, rectY: number, w: number, h: number, color: string) => {
      ops.push(`q ${color} rg ${x} ${rectY} ${w} ${h} re f Q`);
    };
    const strokeRect = (x: number, rectY: number, w: number, h: number, color = '0.82 0.86 0.91') => {
      ops.push(`q ${color} RG ${x} ${rectY} ${w} ${h} re S Q`);
    };
    const text = (value: string, x: number, textY: number, size = 10, font = 'F1', color = '0.09 0.13 0.18') => {
      ops.push(`BT ${color} rg /${font} ${size} Tf ${x} ${textY} Td (${this.escapePdf(value)}) Tj ET`);
    };
    const wrapped = (value: string, x: number, startY: number, maxChars: number, size = 9, font = 'F1', color = '0.09 0.13 0.18') => {
      const lines = this.wrapText(value, maxChars).slice(0, 5);
      lines.forEach((line, index) => text(line, x, startY - index * (size + 3), size, font, color));
      return lines.length * (size + 3);
    };
    const card = (x: number, cardY: number, w: number, h: number) => {
      rect(x, cardY, w, h, '1 1 1');
      strokeRect(x, cardY, w, h);
    };
    const metric = (x: number, label: string, value: string) => {
      card(x, y - 54, 122, 46);
      text(label, x + 10, y - 25, 8, 'F1', '0.39 0.45 0.55');
      text(value, x + 10, y - 43, 17, 'F2');
    };

    addPage();
    rect(margin, y - 86, width - margin * 2, 78, '0.18 0.13 0.31');
    text('APIGenie Security Audit', margin + 18, y - 34, 22, 'F2', '1 1 1');
    wrapped(`Project: ${report.projectName}`, margin + 18, y - 55, 78, 10, 'F1', '0.90 0.93 0.97');
    text(`${report.score}/100`, width - 146, y - 35, 26, 'F2', '1 1 1');
    text('Audit score', width - 146, y - 54, 9, 'F1', '0.90 0.93 0.97');
    y -= 108;

    metric(margin, 'Requests', `${report.endpointsWithRuns}/${report.totalEndpoints}`);
    metric(margin + 132, 'Tests', String(report.totals.tests));
    metric(margin + 264, 'Passed', String(report.totals.passed));
    metric(margin + 396, 'Findings', String(report.totals.findings));
    y -= 74;

    ensure(170);
    text('Validation Test Groups', margin, y, 15, 'F2');
    y -= 16;
    for (const group of report.testGroups) {
      ensure(42);
      card(margin, y - 34, width - margin * 2, 30);
      text(group.title, margin + 10, y - 23, 10, 'F2');
      text(`${group.passed}/${group.total} passed`, margin + 230, y - 23, 9);
      text(`${group.failed} failed`, margin + 330, y - 23, 9);
      text(`${group.blocked} skipped`, margin + 410, y - 23, 9);
      text(`${group.error} errors`, margin + 490, y - 23, 9);
      y -= 38;
    }

    ensure(170);
    text('Vulnerability Severity Overview', margin, y, 15, 'F2');
    y -= 18;
    const maxSeverity = Math.max(1, ...Object.values(report.severityCounts));
    for (const [severity, count] of Object.entries(report.severityCounts).filter(([, count]) => count > 0)) {
      ensure(26);
      text(severity, margin, y - 10, 9, 'F2');
      rect(margin + 82, y - 16, 340, 13, '0.93 0.95 0.97');
      rect(margin + 82, y - 16, Math.max(6, (count / maxSeverity) * 340), 13, this.pdfSeverityColor(severity));
      text(String(count), margin + 438, y - 11, 9, 'F2');
      y -= 24;
    }

    ensure(130);
    text('Request Coverage', margin, y, 15, 'F2');
    y -= 18;
    for (const endpoint of report.endpoints.slice(0, 24)) {
      ensure(38);
      card(margin, y - 30, width - margin * 2, 26);
      wrapped(`${endpoint.method} ${endpoint.name}`, margin + 10, y - 15, 48, 8, 'F2');
      text(`${endpoint.passedTests}/${endpoint.totalTests} passed`, margin + 320, y - 15, 8);
      text(`${endpoint.findingCount} findings`, margin + 430, y - 15, 8);
      y -= 32;
    }

    addPage();
    text('Priority Findings', margin, y, 15, 'F2');
    y -= 18;
    const findings = report.topFindings.slice(0, 60);
    if (!findings.length) {
      text('No findings were generated for the included requests.', margin, y, 10);
    }
    findings.forEach((finding, index) => {
      const rowHeight = 78;
      ensure(rowHeight + 6);
      card(margin, y - rowHeight, width - margin * 2, rowHeight - 4);
      rect(margin, y - rowHeight, 6, rowHeight - 4, this.pdfSeverityColor(finding.severity));
      text(`${index + 1}. ${finding.severity}`, margin + 14, y - 18, 9, 'F2');
      wrapped(finding.title, margin + 96, y - 18, 68, 9, 'F2');
      text(finding.category, margin + 96, y - 42, 8, 'F1', '0.39 0.45 0.55');
      wrapped(`${finding.method} ${finding.endpoint}`, margin + 96, y - 56, 76, 8, 'F1', '0.39 0.45 0.55');
      wrapped(`Fix: ${finding.recommendation || finding.evidence || 'Review the evidence and update the API behavior.'}`, margin + 312, y - 18, 43, 8);
      y -= rowHeight + 6;
    });

    text(`Generated by APIGenie. ${report.excludedCount} request(s) excluded. Raw bodies omitted to keep the PDF lightweight.`, margin, 22, 8, 'F1', '0.39 0.45 0.55');
    pages.push(ops);
    return this.writePdf(pages);
  }

  private writePdf(pages: string[][]) {
    const objects: string[] = ['<< /Type /Catalog /Pages 2 0 R >>', ''];
    const pageRefs: number[] = [];
    for (const pageOps of pages) {
      const content = pageOps.join('\n');
      const contentObject = objects.length + 1;
      objects.push(`<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}\nendstream`);
      const pageObject = objects.length + 1;
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${objects.length + 1} 0 R /F2 ${objects.length + 2} 0 R >> >> /Contents ${contentObject} 0 R >>`);
      pageRefs.push(pageObject);
      objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
      objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
    }
    objects[1] = `<< /Type /Pages /Kids [${pageRefs.map((ref) => `${ref} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`;
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xref = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, '0')} 00000 n `)
      .join('\n')}\ntrailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(pdf, 'utf8').toString('base64');
  }

  private pdfSeverityColor(severity: string) {
    const normalized = this.normalizedSeverity(severity);
    if (normalized === 'Critical' || normalized === 'High') return '0.89 0.25 0.41';
    if (normalized === 'Major' || normalized === 'Medium') return '1.00 0.55 0.30';
    if (normalized === 'Minor' || normalized === 'Low') return '1.00 0.91 0.36';
    return '0.74 0.78 0.84';
  }

  private escapePdf(value: string) {
    return this.compact(value, 120).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  private wrapText(value: string, maxChars: number): string[] {
    const words = this.compact(value, maxChars * 5).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
        continue;
      }
      if (`${current} ${word}`.length > maxChars) {
        lines.push(current);
        current = word;
        continue;
      }
      current = `${current} ${word}`;
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  }

  private normalizedSeverity(value: string): 'Critical' | 'High' | 'Major' | 'Medium' | 'Minor' | 'Low' | 'Info' {
    const severity = value.toLowerCase();
    if (severity === 'critical') return 'Critical';
    if (severity === 'high') return 'High';
    if (severity === 'major') return 'Major';
    if (severity === 'medium') return 'Medium';
    if (severity === 'minor') return 'Minor';
    if (severity === 'low') return 'Low';
    return 'Info';
  }

  private findingTitle(finding: { issue: string; details: unknown }) {
    const details = this.record(finding.details);
    return String(details?.title ?? finding.issue);
  }

  private findingCategory(finding: { details: unknown; issue: string }) {
    const details = this.record(finding.details);
    return String(details?.category ?? this.categoryFromIssue(finding.issue));
  }

  private categoryFromIssue(issue: string) {
    if (/auth/i.test(issue)) return 'Authentication / Authorization';
    if (/cors|header|transport|cache|hsts/i.test(issue)) return 'Security Headers';
    if (/schema|contract|response|field/i.test(issue)) return 'Functional / Contract';
    if (/rate|latency|timeout|performance/i.test(issue)) return 'Performance';
    return 'General Validation';
  }

  private record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  }

  private compact(value: string, max: number) {
    const normalized = value.replace(/\s+/g, ' ').trim();
    return normalized.length > max ? `${normalized.slice(0, max - 1)}...` : normalized;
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
