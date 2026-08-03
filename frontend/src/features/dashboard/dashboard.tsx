'use client';

import { Fragment, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, Edit3, FileText, LogOut, MoreVertical, Play, Plus, RefreshCw, Shield, Trash2, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { clearSession } from '@/lib/storage';
import { CoverageSummary, Endpoint, Finding, Project, Report, TestRun, User } from '@/lib/types';
import { createEndpoint, deleteEndpoint, listEndpoints, updateEndpoint } from '@/services/endpoints.service';
import { logout } from '@/services/auth.service';
import { createProject, deleteProject, listProjects, updateProject } from '@/services/projects.service';
import { createReport, listReports } from '@/services/reports.service';
import {
  clearValidationResults,
  getBusinessRuleAiStatus,
  getLatestValidationRun,
  runValidation,
  translateApiContract,
  translateBusinessRequirements,
} from '@/services/testing.service';
import { getRequestReadiness, listValidationPolicies, upsertValidationPolicy } from '@/services/validation-policies.service';

export function Dashboard({
  user,
  startOnCreateProject = false,
  onLogout,
}: {
  user: User;
  startOnCreateProject?: boolean;
  onLogout: () => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedEndpointId, setSelectedEndpointId] = useState('');
  const [expandedProjectId, setExpandedProjectId] = useState('');
  const [testRun, setTestRun] = useState<TestRun | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationProgress, setValidationProgress] = useState(0);
  const [validationStage, setValidationStage] = useState('');
  const [showCreateProjectScreen, setShowCreateProjectScreen] = useState(startOnCreateProject);
  const [addRequestProjectId, setAddRequestProjectId] = useState<string | null>(null);
  const [endpointPendingEdit, setEndpointPendingEdit] = useState<Endpoint | null>(null);
  const [endpointPendingDelete, setEndpointPendingDelete] = useState<Endpoint | null>(null);
  const [projectPendingDelete, setProjectPendingDelete] = useState<Project | null>(null);
  const [authSetupProject, setAuthSetupProject] = useState<Project | null>(null);
  const [policyEditorOpen, setPolicyEditorOpen] = useState(false);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );
  const selectedEndpoint = useMemo(
    () => endpoints.find((endpoint) => endpoint.id === selectedEndpointId) ?? null,
    [endpoints, selectedEndpointId],
  );

  useEffect(() => {
    void loadProjects();
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      void loadEndpoints(selectedProjectId);
      void loadReports(selectedProjectId);
    } else {
      setEndpoints([]);
      setReports([]);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    if (!selectedEndpointId) {
      setTestRun(null);
      return;
    }
    let cancelled = false;
    async function loadLatestRun() {
      try {
        const latest = await getLatestValidationRun(selectedEndpointId);
        if (!cancelled) setTestRun(latest);
      } catch (caught) {
        if (!cancelled) showError(caught);
      }
    }
    void loadLatestRun();
    return () => {
      cancelled = true;
    };
  }, [selectedEndpointId]);

  useEffect(() => {
    if (!validating) return;
    const stages = [
      { progress: 10, label: 'Preparing request' },
      { progress: 24, label: 'Checking target safety' },
      { progress: 38, label: 'Running baseline' },
      { progress: 56, label: 'Running functional checks' },
      { progress: 72, label: 'Running security checks' },
      { progress: 86, label: 'Running performance probes' },
      { progress: 94, label: 'Generating findings' },
    ];
    let index = 0;
    setValidationProgress(6);
    setValidationStage(stages[0].label);
    const timer = window.setInterval(() => {
      index = Math.min(index + 1, stages.length - 1);
      setValidationProgress((current) => Math.max(current, stages[index].progress));
      setValidationStage(stages[index].label);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [validating]);

  async function loadProjects() {
    setLoading(true);
    try {
      const data = await listProjects();
      setProjects(data);
      if (!selectedProjectId && data[0]) {
        setSelectedProjectId(data[0].id);
        setExpandedProjectId(data[0].id);
      }
    } catch (caught) {
      showError(caught);
    } finally {
      setLoading(false);
    }
  }

  async function loadEndpoints(projectId: string) {
    try {
      const data = await listEndpoints(projectId);
      setEndpoints(data);
      setSelectedEndpointId(data[0]?.id ?? '');
    } catch (caught) {
      showError(caught);
    }
  }

  async function loadReports(projectId: string) {
    try {
      setReports(await listReports(projectId));
    } catch (caught) {
      showError(caught);
    }
  }

  async function signOut() {
    try {
      await logout();
    } catch {
      // Local session cleanup should still proceed.
    }
    clearSession();
    onLogout();
  }

  function showError(caught: unknown) {
    setMessage(caught instanceof Error ? caught.message : 'Request failed');
  }

  function handleProjectCreated(project: Project, messageText = 'Project created successfully.') {
    setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)]);
    setSelectedProjectId(project.id);
    setExpandedProjectId(project.id);
    setSelectedEndpointId('');
    setTestRun(null);
    setMessage(messageText);
  }

  if (showCreateProjectScreen) {
    return (
      <main className="min-h-screen bg-surface">
        <DashboardHeader user={user} onLogout={signOut} />
        <div className="mx-auto flex max-w-3xl items-center px-5 py-10">
          <div className="w-full">
            {message && (
              <div className="mb-4 flex items-center justify-between rounded-md border border-border bg-white px-4 py-3 text-sm shadow-soft">
                <span>{message}</span>
                <Button variant="ghost" onClick={() => setMessage('')}>
                  Dismiss
                </Button>
              </div>
            )}
            <ProjectForm
              title="Create your first project"
              submitLabel="Create project and continue"
              onCancel={projects.length > 0 ? () => setShowCreateProjectScreen(false) : undefined}
              onCreated={(project) => {
                handleProjectCreated(project, 'Project created successfully.');
                setShowCreateProjectScreen(false);
              }}
              onError={showError}
            />
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-surface">
      <DashboardHeader user={user} onLogout={signOut} />

      <div className="mx-auto grid max-w-7xl gap-3 px-3 py-3 lg:grid-cols-[260px_minmax(0,1fr)] lg:px-4">
        <aside>
          <ProjectSidebar
            projects={projects}
            endpoints={endpoints}
            selectedProjectId={selectedProjectId}
            expandedProjectId={expandedProjectId}
            selectedEndpointId={selectedEndpointId}
            loading={loading}
            onRefreshProjects={loadProjects}
            onCreateProject={() => setShowCreateProjectScreen(true)}
            onAddRequest={(projectId) => {
              setExpandedProjectId(projectId);
              if (selectedProjectId !== projectId) {
                setSelectedProjectId(projectId);
              }
              setSelectedEndpointId('');
              setAddRequestProjectId(projectId);
            }}
            onConfigureAuth={(project) => setAuthSetupProject(project)}
            onRenameProject={async (project) => {
              const nextName = window.prompt('Rename project', project.name);
              if (!nextName || nextName.trim() === project.name) return;
              try {
                const updated = await updateProject(project.id, { name: nextName.trim() });
                setProjects((current) => current.map((item) => (item.id === updated.id ? updated : item)));
                setMessage('Project renamed successfully.');
              } catch (caught) {
                showError(caught);
              }
            }}
            onDeleteProject={async (project) => {
              setProjectPendingDelete(project);
            }}
            onEditEndpoint={(endpoint) => setEndpointPendingEdit(endpoint)}
            onDeleteEndpoint={(endpoint) => setEndpointPendingDelete(endpoint)}
            onSelectProject={(projectId) => {
              if (expandedProjectId === projectId) {
                setExpandedProjectId('');
                return;
              }
              setExpandedProjectId(projectId);
              if (selectedProjectId !== projectId) {
                setSelectedProjectId(projectId);
                setSelectedEndpointId('');
              }
            }}
            onSelectEndpoint={setSelectedEndpointId}
          />
        </aside>

        <section className="min-w-0 space-y-5">
          {message && (
            <div className="flex items-center justify-between rounded-md border border-border bg-white px-4 py-3 text-sm shadow-soft">
              <span>{message}</span>
              <Button variant="ghost" onClick={() => setMessage('')}>
                Dismiss
              </Button>
            </div>
          )}

          <EndpointWorkspace
            project={selectedProject}
            selectedEndpoint={selectedEndpoint}
            hasValidationResults={Boolean(testRun)}
            onConfigurePolicy={() => setPolicyEditorOpen(true)}
            onClearResults={async () => {
              if (!selectedEndpointId) return;
              try {
                await clearValidationResults(selectedEndpointId);
                setTestRun(null);
                setMessage('Current validation results cleared.');
              } catch (caught) {
                showError(caught);
              }
            }}
            onRun={async () => {
              if (!selectedEndpointId) return;
              setLoading(true);
              setValidating(true);
              setValidationProgress(4);
              setValidationStage('Starting validation');
              setMessage('Running validation...');
              try {
                const result = await runValidation(selectedEndpointId);
                setValidationProgress(100);
                setValidationStage('Validation complete');
                setTestRun(result);
                setMessage(`Validation completed: ${result.passedTests} passed, ${result.failedTests} failed.`);
              } catch (caught) {
                setValidationProgress(100);
                setValidationStage('Validation failed');
                showError(caught);
              } finally {
                setLoading(false);
                window.setTimeout(() => {
                  setValidating(false);
                  setValidationProgress(0);
                  setValidationStage('');
                }, 900);
              }
            }}
            loading={loading}
            validating={validating}
            validationProgress={validationProgress}
            validationStage={validationStage}
          />
          <ResultsPanel testRun={testRun} />
          <ReportsPanel
            project={selectedProject}
            endpoints={endpoints}
            reports={reports}
            onCreated={(report) => setReports((current) => [report, ...current])}
            onError={showError}
          />
        </section>
      </div>

      {addRequestProjectId && (
        <AddRequestModal
          project={projects.find((project) => project.id === addRequestProjectId) ?? null}
          onClose={() => setAddRequestProjectId(null)}
          onCreated={(endpoint) => {
            if (endpoint.projectId === selectedProjectId) {
              setEndpoints((current) => [endpoint, ...current]);
            }
            setSelectedProjectId(endpoint.projectId);
            setExpandedProjectId(endpoint.projectId);
            setSelectedEndpointId(endpoint.id);
            setAddRequestProjectId(null);
            setMessage('Request added successfully.');
          }}
          onError={showError}
        />
      )}

      {projectPendingDelete && (
        <DeleteProjectModal
          project={projectPendingDelete}
          onCancel={() => setProjectPendingDelete(null)}
          onConfirm={async () => {
            const project = projectPendingDelete;
            if (!project) return;
            try {
              await deleteProject(project.id);
              const remainingProjects = projects.filter((item) => item.id !== project.id);
              setProjects(remainingProjects);
              if (selectedProjectId === project.id) {
                const nextProject = remainingProjects[0];
                setSelectedProjectId(nextProject?.id ?? '');
                setExpandedProjectId(nextProject?.id ?? '');
                setSelectedEndpointId('');
                setEndpoints([]);
                setReports([]);
                setTestRun(null);
              }
              setProjectPendingDelete(null);
              setMessage('Project deleted successfully.');
            } catch (caught) {
              showError(caught);
            }
          }}
        />
      )}

      {authSetupProject && (
        <ProjectAuthSetupModal
          project={authSetupProject}
          onClose={() => setAuthSetupProject(null)}
          onSaved={() => {
            setAuthSetupProject(null);
            setMessage('Project auth setup saved.');
          }}
          onError={showError}
        />
      )}

      {endpointPendingEdit && (
        <EditRequestModal
          endpoint={endpointPendingEdit}
          onClose={() => setEndpointPendingEdit(null)}
          onUpdated={(endpoint) => {
            setEndpoints((current) => current.map((item) => (item.id === endpoint.id ? endpoint : item)));
            setSelectedEndpointId(endpoint.id);
            setEndpointPendingEdit(null);
            setMessage('Request updated successfully.');
          }}
          onError={showError}
        />
      )}

      {endpointPendingDelete && (
        <DeleteRequestModal
          endpoint={endpointPendingDelete}
          onCancel={() => setEndpointPendingDelete(null)}
          onConfirm={async () => {
            const endpoint = endpointPendingDelete;
            if (!endpoint) return;
            try {
              await deleteEndpoint(endpoint.id);
              const remainingEndpoints = endpoints.filter((item) => item.id !== endpoint.id);
              setEndpoints(remainingEndpoints);
              if (selectedEndpointId === endpoint.id) {
                setSelectedEndpointId(remainingEndpoints[0]?.id ?? '');
                setTestRun(null);
              }
              setEndpointPendingDelete(null);
              setMessage('Request deleted successfully.');
            } catch (caught) {
              showError(caught);
            }
          }}
        />
      )}

      {policyEditorOpen && selectedProject && (
        <PolicyEditorModal
          project={selectedProject}
          endpoint={selectedEndpoint}
          onClose={() => setPolicyEditorOpen(false)}
          onSaved={() => {
            setPolicyEditorOpen(false);
            setMessage('Validation policy saved.');
          }}
          onError={showError}
        />
      )}
    </main>
  );
}

function DashboardHeader({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <header className="border-b border-border bg-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-teal-50 text-accent">
            <Shield size={22} />
          </div>
          <div>
            <h1 className="text-lg font-semibold">APIGenie</h1>
            <p className="text-sm text-muted">{user.email}</p>
          </div>
        </div>
        <Button variant="secondary" onClick={onLogout}>
          <LogOut size={16} />
          Logout
        </Button>
      </div>
    </header>
  );
}

function ProjectSidebar({
  projects,
  endpoints,
  selectedProjectId,
  expandedProjectId,
  selectedEndpointId,
  loading,
  onRefreshProjects,
  onCreateProject,
  onAddRequest,
  onConfigureAuth,
  onRenameProject,
  onDeleteProject,
  onEditEndpoint,
  onDeleteEndpoint,
  onSelectProject,
  onSelectEndpoint,
}: {
  projects: Project[];
  endpoints: Endpoint[];
  selectedProjectId: string;
  expandedProjectId: string;
  selectedEndpointId: string;
  loading: boolean;
  onRefreshProjects: () => void;
  onCreateProject: () => void;
  onAddRequest: (projectId: string) => void;
  onConfigureAuth: (project: Project) => void;
  onRenameProject: (project: Project) => void;
  onDeleteProject: (project: Project) => void;
  onEditEndpoint: (endpoint: Endpoint) => void;
  onDeleteEndpoint: (endpoint: Endpoint) => void;
  onSelectProject: (id: string) => void;
  onSelectEndpoint: (id: string) => void;
}) {
  const [openMenuProjectId, setOpenMenuProjectId] = useState<string | null>(null);
  const [openMenuEndpointId, setOpenMenuEndpointId] = useState<string | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    function closeMenusOnOutsideClick(event: PointerEvent) {
      if (!sidebarRef.current || sidebarRef.current.contains(event.target as Node)) return;
      setOpenMenuProjectId(null);
      setOpenMenuEndpointId(null);
    }

    function closeMenusOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpenMenuProjectId(null);
      setOpenMenuEndpointId(null);
    }

    document.addEventListener('pointerdown', closeMenusOnOutsideClick);
    document.addEventListener('keydown', closeMenusOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeMenusOnOutsideClick);
      document.removeEventListener('keydown', closeMenusOnEscape);
    };
  }, []);

  return (
    <nav ref={sidebarRef} className="sticky top-3 rounded-lg border border-border bg-white p-3 shadow-soft">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Projects</h2>
        <div className="flex gap-1">
          <Button variant="ghost" onClick={onRefreshProjects} disabled={loading} title="Refresh projects">
            <RefreshCw size={16} />
          </Button>
          <Button variant="ghost" onClick={onCreateProject} title="Create project">
            <Plus size={16} />
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {projects.map((project) => {
          const isSelected = project.id === selectedProjectId;
          const isExpanded = project.id === expandedProjectId;
          return (
            <div key={project.id} className="rounded-md border border-border bg-white">
              <div
                className={`relative flex items-center gap-1 rounded-md ${
                  isSelected ? 'bg-teal-50 text-teal-950' : 'hover:bg-surface'
                }`}
              >
                <button
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-xs"
                  onClick={() => onSelectProject(project.id)}
                >
                  <ChevronDown
                    size={14}
                    className={`shrink-0 transition ${isExpanded ? 'rotate-0' : '-rotate-90'}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{project.name}</span>
                    <span className="text-[10px] text-muted">{project.environment}</span>
                  </span>
                </button>
                <button
                  className="mr-0.5 rounded p-1 hover:bg-white"
                  onClick={(event) => {
                    event.stopPropagation();
                    setOpenMenuProjectId(openMenuProjectId === project.id ? null : project.id);
                  }}
                  title="Project actions"
                >
                  <MoreVertical size={14} />
                </button>

                {openMenuProjectId === project.id && (
                  <div className="absolute right-2 top-10 z-20 w-52 rounded-md border border-border bg-white py-1 text-sm shadow-soft">
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onAddRequest(project.id);
                      }}
                    >
                      <Plus size={15} />
                      Add request
                    </button>
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onConfigureAuth(project);
                      }}
                    >
                      <Shield size={15} />
                      Auth setup
                    </button>
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onRenameProject(project);
                      }}
                    >
                      <Edit3 size={15} />
                      Rename project
                    </button>
                    <button
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-danger hover:bg-red-50"
                      onClick={() => {
                        setOpenMenuProjectId(null);
                        onDeleteProject(project);
                      }}
                    >
                      <Trash2 size={15} />
                      Delete project
                    </button>
                  </div>
                )}
              </div>

              {isExpanded && (
                <div className="border-t border-border bg-surface/60 px-1.5 py-1.5">
                  <div className="ml-2.5 border-l border-border pl-2.5">
                    {endpoints.map((endpoint) => {
                      const isActiveEndpoint = endpoint.id === selectedEndpointId;
                      return (
                      <div
                        key={endpoint.id}
                        className={`group relative flex w-full items-center gap-1 rounded-md border text-xs transition ${
                          isActiveEndpoint
                            ? 'border-teal-600 bg-teal-50 text-teal-950 shadow-sm'
                            : 'border-transparent hover:border-border hover:bg-white'
                        }`}
                      >
                        <span
                          className={`absolute -left-3 top-1/2 h-px w-3 ${isActiveEndpoint ? 'bg-teal-600' : 'bg-border'}`}
                          aria-hidden="true"
                        />
                        {isActiveEndpoint && <span className="absolute left-0 top-1.5 h-[calc(100%-12px)] w-1 rounded-r bg-teal-600" aria-hidden="true" />}
                        <button
                          className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 py-1.5 pl-2.5 text-left"
                          onClick={() => onSelectEndpoint(endpoint.id)}
                        >
                          <span
                            className={`shrink-0 rounded border px-1 py-0.5 font-semibold text-[9px] ${
                              isActiveEndpoint ? 'border-teal-600 bg-white text-teal-800' : 'border-border bg-white'
                            }`}
                          >
                            {endpoint.method}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{endpoint.name || 'Untitled request'}</span>
                            <span className="block truncate text-[9px] text-muted">{endpoint.url}</span>
                          </span>
                        </button>
                        <button
                          className="mr-0.5 rounded p-1 opacity-80 hover:bg-surface"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenMenuEndpointId(openMenuEndpointId === endpoint.id ? null : endpoint.id);
                          }}
                          title="Request actions"
                        >
                          <MoreVertical size={14} />
                        </button>
                        {openMenuEndpointId === endpoint.id && (
                          <div className="absolute right-1 top-9 z-20 w-44 rounded-md border border-border bg-white py-1 text-sm shadow-soft">
                            <button
                              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface"
                              onClick={() => {
                                setOpenMenuEndpointId(null);
                                onEditEndpoint(endpoint);
                              }}
                            >
                              <Edit3 size={15} />
                              Edit request
                            </button>
                            <button
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-danger hover:bg-red-50"
                              onClick={() => {
                                setOpenMenuEndpointId(null);
                                onDeleteEndpoint(endpoint);
                              }}
                            >
                              <Trash2 size={15} />
                              Delete request
                            </button>
                          </div>
                        )}
                      </div>
                      );
                    })}
                    {endpoints.length === 0 && <p className="text-xs text-muted">No endpoints yet.</p>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {projects.length === 0 && <p className="text-sm text-muted">No projects yet.</p>}
      </div>
    </nav>
  );
}

function ProjectForm({
  title = 'Create project',
  submitLabel = 'Create project',
  onCancel,
  onCreated,
  onError,
}: {
  title?: string;
  submitLabel?: string;
  onCancel?: () => void;
  onCreated: (project: Project) => void;
  onError: (caught: unknown) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [environment, setEnvironment] = useState('qa');
  const [baseUrl, setBaseUrl] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      const project = await createProject({ name, description, environment, baseUrl });
      setName('');
      setDescription('');
      setBaseUrl('');
      onCreated(project);
    } catch (caught) {
      onError(caught);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="min-w-0 max-w-full rounded-lg border border-border bg-white p-4 shadow-soft">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Back to dashboard
          </Button>
        )}
      </div>
      <form className="space-y-3" onSubmit={submit}>
        <Input placeholder="Project name" value={name} onChange={(event) => setName(event.target.value)} required />
        <Input
          placeholder="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <Select value={environment} onChange={(event) => setEnvironment(event.target.value)}>
          <option value="qa">QA</option>
          <option value="staging">Staging</option>
          <option value="production">Production</option>
          <option value="development">Development</option>
        </Select>
        <Input
          placeholder="https://api.example.com"
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          required
        />
        <Button className="w-full" disabled={loading}>
          <Plus size={16} />
          {submitLabel}
        </Button>
      </form>
    </section>
  );
}

function EndpointWorkspace({
  project,
  selectedEndpoint,
  hasValidationResults,
  onConfigurePolicy,
  onClearResults,
  onRun,
  loading,
  validating,
  validationProgress,
  validationStage,
}: {
  project: Project | null;
  selectedEndpoint: Endpoint | null;
  hasValidationResults: boolean;
  onConfigurePolicy: () => void;
  onClearResults: () => void;
  onRun: () => Promise<void>;
  loading: boolean;
  validating: boolean;
  validationProgress: number;
  validationStage: string;
}) {
  return (
    <section className="rounded-lg border border-border bg-white p-4 shadow-soft">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Request workspace</h2>
          <p className="text-sm text-muted">
            {selectedEndpoint ? selectedEndpoint.name || selectedEndpoint.url : project ? 'Select or add a request' : 'Create or select a project'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={onConfigurePolicy} disabled={!project}>
            <Shield size={16} />
            Policy
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onClearResults}
            disabled={!selectedEndpoint || !hasValidationResults || validating}
          >
            <RefreshCw size={16} />
            Clear results
          </Button>
          <Button onClick={onRun} disabled={!selectedEndpoint || loading}>
            <Play size={16} />
            {validating ? 'Running...' : 'Run validation'}
          </Button>
        </div>
      </div>

      {validating && (
        <ValidationProgressBar progress={validationProgress} stage={validationStage} />
      )}

      {selectedEndpoint ? (
        <section className="mb-5 overflow-hidden rounded-md border border-border">
          <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2">
            <span className="rounded border border-border bg-white px-2 py-1 text-xs font-semibold">
              {selectedEndpoint.method}
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold">{selectedEndpoint.name || 'Untitled request'}</h3>
              <p className="truncate text-xs text-muted">{selectedEndpoint.url}</p>
            </div>
          </div>
          <dl className="grid gap-0 text-sm sm:grid-cols-2">
            <RequestDetail label="Project" value={project?.name ?? 'N/A'} />
            <RequestDetail label="Auth" value={selectedEndpoint.authType ?? 'none'} />
            <RequestDetail label="Content type" value={selectedEndpoint.contentType ?? 'N/A'} />
            <RequestDetail label="Created" value={new Date(selectedEndpoint.createdAt).toLocaleString()} />
          </dl>
        </section>
      ) : (
        <div className="mb-5 rounded-md border border-dashed border-border bg-surface px-4 py-8 text-center text-sm text-muted">
          Select a request from the project collection or use the project actions menu to add a request.
        </div>
      )}
    </section>
  );
}

function ValidationProgressBar({ progress, stage }: { progress: number; stage: string }) {
  const boundedProgress = Math.min(100, Math.max(0, progress));
  return (
    <div className="mb-4 rounded-md border border-border bg-surface px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium">{stage || 'Running validation'}</span>
        <span className="text-xs text-muted">{boundedProgress}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white">
        <div
          className="h-full rounded-full bg-accent transition-all duration-700 ease-out"
          style={{ width: `${boundedProgress}%` }}
        />
      </div>
    </div>
  );
}

function RequestDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-border px-3 py-2 sm:border-r">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 truncate font-medium">{value}</dd>
    </div>
  );
}

function AddRequestModal({
  project,
  onClose,
  onCreated,
  onError,
}: {
  project: Project | null;
  onClose: () => void;
  onCreated: (endpoint: Endpoint) => void;
  onError: (caught: unknown) => void;
}) {
  const [name, setName] = useState('');
  const [curlRaw, setCurlRaw] = useState('');
  const [saving, setSaving] = useState(false);
  const [localMessage, setLocalMessage] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!project) return;
    setSaving(true);
    setLocalMessage('');
    try {
      const endpoint = await createEndpoint({ projectId: project.id, name, curlRaw });
      onCreated(endpoint);
    } catch (caught) {
      setLocalMessage(caught instanceof Error ? caught.message : 'Could not save request.');
      onError(caught);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title="Add request" onClose={onClose}>
      <p className="mb-4 text-sm text-muted">{project ? project.name : 'No project selected'}</p>
      <form className="space-y-3" onSubmit={submit}>
        <Input
          placeholder="Request name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={!project || saving}
        />
        <Textarea
          placeholder={`curl -X POST "https://api.example.com/accounts" -H "Authorization: Bearer ..." -H "Content-Type: application/json" --data-raw '{"tenantCode":"TENANT_A"}'`}
          value={curlRaw}
          onChange={(event) => setCurlRaw(event.target.value)}
          disabled={!project || saving}
          required
        />
        {localMessage && (
          <p className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-muted">{localMessage}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button disabled={!project || saving}>
            <Wand2 size={16} />
            {saving ? 'Saving...' : 'Parse and save request'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

function EditRequestModal({
  endpoint,
  onClose,
  onUpdated,
  onError,
}: {
  endpoint: Endpoint;
  onClose: () => void;
  onUpdated: (endpoint: Endpoint) => void;
  onError: (caught: unknown) => void;
}) {
  const [name, setName] = useState(endpoint.name ?? '');
  const [curlRaw, setCurlRaw] = useState(endpoint.curlRaw ?? '');
  const [saving, setSaving] = useState(false);
  const [localMessage, setLocalMessage] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setLocalMessage('');
    try {
      const updated = await updateEndpoint(endpoint.id, {
        name,
        ...(curlRaw.trim() ? { curlRaw } : {}),
      });
      onUpdated(updated);
    } catch (caught) {
      setLocalMessage(caught instanceof Error ? caught.message : 'Could not update request.');
      onError(caught);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title="Edit request" onClose={onClose}>
      <p className="mb-4 truncate text-sm text-muted">{endpoint.url}</p>
      <form className="space-y-3" onSubmit={submit}>
        <Input
          placeholder="Request name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={saving}
        />
        <Textarea
          placeholder="Paste updated Postman or cURL request"
          value={curlRaw}
          onChange={(event) => setCurlRaw(event.target.value)}
          disabled={saving}
        />
        {localMessage && (
          <p className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-muted">{localMessage}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button disabled={saving}>
            <Edit3 size={16} />
            {saving ? 'Saving...' : 'Save request'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

function DeleteRequestModal({
  endpoint,
  onCancel,
  onConfirm,
}: {
  endpoint: Endpoint;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);

  async function confirm() {
    setDeleting(true);
    try {
      await onConfirm();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <ModalShell title="Delete request" onClose={onCancel}>
      <p className="text-sm text-muted">
        This will permanently delete{' '}
        <span className="font-semibold text-ink">{endpoint.name || endpoint.url}</span> and its validation runs and
        findings.
      </p>
      <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">
        This action cannot be undone.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={deleting}>
          Cancel
        </Button>
        <Button type="button" variant="danger" onClick={confirm} disabled={deleting}>
          <Trash2 size={16} />
          {deleting ? 'Deleting...' : 'Delete request'}
        </Button>
      </div>
    </ModalShell>
  );
}

function ProjectAuthSetupModal({
  project,
  onClose,
  onSaved,
  onError,
}: {
  project: Project;
  onClose: () => void;
  onSaved: () => void;
  onError: (caught: unknown) => void;
}) {
  const [policyId, setPolicyId] = useState<string | undefined>();
  const [existingRules, setExistingRules] = useState<Record<string, unknown>>({});
  const [enabled, setEnabled] = useState(false);
  const [method, setMethod] = useState('POST');
  const [loginUrl, setLoginUrl] = useState('');
  const [headersJson, setHeadersJson] = useState(JSON.stringify({}, null, 2));
  const [payloadJson, setPayloadJson] = useState(JSON.stringify({}, null, 2));
  const [tokenJsonPath, setTokenJsonPath] = useState('data.accessToken');
  const [targetHeader, setTargetHeader] = useState('Authorization');
  const [prefix, setPrefix] = useState('Bearer ');
  const [tokenTtlSeconds, setTokenTtlSeconds] = useState(900);
  const [refreshSkewSeconds, setRefreshSkewSeconds] = useState(120);
  const [rawRequest, setRawRequest] = useState('');
  const [localMessage, setLocalMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadAuthSetup() {
      try {
        const policies = await listValidationPolicies(project.id);
        const target = policies.find((policy) => policy.scope === 'project' && !policy.endpointId);
        if (cancelled) return;
        const rules = (target?.rules ?? {}) as Record<string, any>;
        const authSetup = (rules.authSetup ?? {}) as Record<string, any>;
        setPolicyId(target?.id);
        setExistingRules(rules);
        setEnabled(Boolean(authSetup.enabled));
        setTokenJsonPath(String(authSetup.tokenJsonPath ?? 'data.accessToken'));
        setTargetHeader(String(authSetup.targetHeader ?? 'Authorization'));
        setPrefix(String(authSetup.prefix ?? 'Bearer '));
        setTokenTtlSeconds(Number(authSetup.tokenTtlSeconds ?? 900));
        setRefreshSkewSeconds(Number(authSetup.refreshSkewSeconds ?? 120));
        const savedCurl = String(authSetup.curlRaw ?? '');
        setRawRequest(savedCurl);
        if (savedCurl) {
          const extracted = parseAuthSetupRequest(savedCurl);
          setMethod(extracted.method);
          setLoginUrl(extracted.url);
          setHeadersJson(JSON.stringify(extracted.headers, null, 2));
          setPayloadJson(formatPayloadForEditor(extracted.body));
        }
      } catch (caught) {
        onError(caught);
      }
    }
    void loadAuthSetup();
    return () => {
      cancelled = true;
    };
  }, [project.id, onError]);

  function extractRequest() {
    try {
      const extracted = parseAuthSetupRequest(rawRequest);
      if (!extracted.url) {
        setLocalMessage('No login URL was found in the pasted request.');
        return;
      }
      setMethod(extracted.method);
      setLoginUrl(extracted.url);
      setHeadersJson(JSON.stringify(extracted.headers, null, 2));
      setPayloadJson(formatPayloadForEditor(extracted.body));
      setEnabled(true);
      setLocalMessage('Login request extracted.');
    } catch (caught) {
      setLocalMessage(caught instanceof Error ? caught.message : 'Could not extract the login request.');
      onError(caught);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setLocalMessage('');
    try {
      const headers = JSON.parse(headersJson || '{}') as Record<string, unknown>;
      const payload = payloadJson.trim() ? JSON.parse(payloadJson) : undefined;
      const curlRaw = buildAuthSetupCurl(method, loginUrl, headers, payload);
      await upsertValidationPolicy({
        id: policyId,
        projectId: project.id,
        name: `${project.name} policy`,
        scope: 'project',
        isActive: true,
        rules: {
          ...existingRules,
          authSetup: {
            enabled,
            curlRaw: enabled ? curlRaw : undefined,
            tokenJsonPath,
            targetHeader,
            prefix,
            tokenTtlSeconds,
            refreshSkewSeconds,
          },
          authSetupSource: {
            configuredAt: new Date().toISOString(),
            configuredFrom: rawRequest.trim() ? 'postman_or_curl' : 'manual_fields',
          },
        },
      });
      onSaved();
    } catch (caught) {
      setLocalMessage(caught instanceof Error ? caught.message : 'Could not save project auth setup.');
      onError(caught);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title="Project auth setup" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <label className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          Use this login/session setup for protected requests in this project
        </label>

        <section className="rounded-md border border-border bg-surface p-3">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Extract from Postman or cURL</h3>
            <Button type="button" variant="secondary" onClick={extractRequest} disabled={!rawRequest.trim()}>
              <Wand2 size={16} />
              Extract
            </Button>
          </div>
          <Textarea
            value={rawRequest}
            onChange={(event) => setRawRequest(event.target.value)}
            placeholder="Paste the Postman request or cURL for the project login endpoint"
          />
        </section>

        <section className="rounded-md border border-border bg-surface p-3">
          <h3 className="mb-3 text-sm font-semibold">Login request</h3>
          <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
            <Select value={method} onChange={(event) => setMethod(event.target.value)}>
              <option value="POST">POST</option>
              <option value="GET">GET</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
            </Select>
            <Input value={loginUrl} onChange={(event) => setLoginUrl(event.target.value)} placeholder="Login endpoint URL" required={enabled} />
          </div>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block text-xs text-muted">Headers JSON</span>
            <Textarea value={headersJson} onChange={(event) => setHeadersJson(event.target.value)} />
          </label>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block text-xs text-muted">Payload JSON</span>
            <Textarea value={payloadJson} onChange={(event) => setPayloadJson(event.target.value)} />
          </label>
        </section>

        <section className="rounded-md border border-border bg-surface p-3">
          <h3 className="mb-3 text-sm font-semibold">Token storage</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block text-xs text-muted">Token JSON path</span>
              <Input value={tokenJsonPath} onChange={(event) => setTokenJsonPath(event.target.value)} placeholder="data.accessToken" />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs text-muted">Target header</span>
              <Input value={targetHeader} onChange={(event) => setTargetHeader(event.target.value)} placeholder="Authorization" />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs text-muted">Header prefix</span>
              <Input value={prefix} onChange={(event) => setPrefix(event.target.value)} placeholder="Bearer " />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs text-muted">Opaque token TTL seconds</span>
              <Input
                type="number"
                value={tokenTtlSeconds}
                onChange={(event) => setTokenTtlSeconds(Number(event.target.value))}
                placeholder="900"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs text-muted">Refresh before expiry seconds</span>
              <Input
                type="number"
                value={refreshSkewSeconds}
                onChange={(event) => setRefreshSkewSeconds(Number(event.target.value))}
                placeholder="120"
              />
            </label>
          </div>
        </section>

        {localMessage && <p className="rounded-md border border-border bg-white px-3 py-2 text-sm">{localMessage}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving || (enabled && !loginUrl.trim())}>
            <Shield size={16} />
            {saving ? 'Saving...' : 'Save auth setup'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

function PolicyEditorModal({
  project,
  endpoint,
  onClose,
  onSaved,
  onError,
}: {
  project: Project;
  endpoint: Endpoint | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (caught: unknown) => void;
}) {
  const [scope, setScope] = useState<'project' | 'endpoint'>(endpoint ? 'endpoint' : 'project');
  const [policyId, setPolicyId] = useState<string | undefined>();
  const [existingPolicyRules, setExistingPolicyRules] = useState<Record<string, unknown>>({});
  const [successStatuses, setSuccessStatuses] = useState('200,201,202,204');
  const [authStatuses, setAuthStatuses] = useState('401');
  const [authorizationStatuses, setAuthorizationStatuses] = useState('403,404');
  const [validationStatuses, setValidationStatuses] = useState('400,422');
  const [timeoutMs, setTimeoutMs] = useState(5000);
  const [maxRequests, setMaxRequests] = useState(24);
  const [responseTimeThresholdMs, setResponseTimeThresholdMs] = useState(3000);
  const [performanceP95Ms, setPerformanceP95Ms] = useState(4000);
  const [maxResponseKb, setMaxResponseKb] = useState(512);
  const [maxVarianceMs, setMaxVarianceMs] = useState(1500);
  const [rateLimitBurstSize, setRateLimitBurstSize] = useState(3);
  const [warmProbeCount, setWarmProbeCount] = useState(2);
  const [concurrencyProbeCount, setConcurrencyProbeCount] = useState(2);
  const [allowDisruptivePerformance, setAllowDisruptivePerformance] = useState(false);
  const [allowedDomains, setAllowedDomains] = useState('');
  const [destructiveAllowed, setDestructiveAllowed] = useState(false);
  const [headerRecoveryHints, setHeaderRecoveryHints] = useState(
    JSON.stringify(
      [
        {
          messagePattern: 'operating\\s*system.*invalid|invalid.*operating\\s*system',
          headerName: 'operatingsystem',
          headerValue: 'web',
        },
      ],
      null,
      2,
    ),
  );
  const [alternateTestData, setAlternateTestData] = useState(JSON.stringify({}, null, 2));
  const [businessRequirements, setBusinessRequirements] = useState('');
  const [businessRules, setBusinessRules] = useState(JSON.stringify([], null, 2));
  const [businessWarnings, setBusinessWarnings] = useState<string[]>([]);
  const [businessAiStatus, setBusinessAiStatus] = useState<string>('');
  const [translatingBusinessRules, setTranslatingBusinessRules] = useState(false);
  const [apiContractText, setApiContractText] = useState('');
  const [apiContractWarnings, setApiContractWarnings] = useState<string[]>([]);
  const [apiContractStatus, setApiContractStatus] = useState('');
  const [apiContractSummary, setApiContractSummary] = useState<{
    parsedAt?: string;
    requiredHeaders: number;
    requiredQueryParams: number;
    requiredBodyFields: number;
    businessRules: number;
    nullableFields: number;
    nonNullableFields: number;
  } | null>(null);
  const [translatingApiContract, setTranslatingApiContract] = useState(false);
  const [requiredRequestHeaders, setRequiredRequestHeaders] = useState('');
  const [requiredQueryParams, setRequiredQueryParams] = useState('');
  const [requiredBodyFields, setRequiredBodyFields] = useState('');
  const [requestBodyContract, setRequestBodyContract] = useState(JSON.stringify({ required: [], properties: {} }, null, 2));
  const [nullableFields, setNullableFields] = useState(
    'profileUrl,imageUrl,avatarUrl,phoneNumber,registeredPhoneNumber,middleName,description,notes,customZoneId,startDate,endDate,dataStart,dataEnd',
  );
  const [nonNullableFields, setNonNullableFields] = useState('');
  const [responseContract, setResponseContract] = useState(JSON.stringify({ required: [], properties: {} }, null, 2));
  const [conditionalRules, setConditionalRules] = useState(
    JSON.stringify(
      [
        {
          field: '*.dataStart',
          allowedWhenAny: [
            { field: '*.activated', equals: false },
            { field: '*.status', in: ['Pending', 'Inactive', 'Not Installed', 'Not Activated'] },
          ],
        },
        {
          field: '*.dataEnd',
          allowedWhenAny: [
            { field: '*.activated', equals: false },
            { field: '*.status', in: ['Pending', 'Inactive', 'Not Installed', 'Not Activated'] },
          ],
        },
      ],
      null,
      2,
    ),
  );
  const [readiness, setReadiness] = useState<Awaited<ReturnType<typeof getRequestReadiness>> | null>(null);
  const [saving, setSaving] = useState(false);
  const [localMessage, setLocalMessage] = useState('');

  useEffect(() => {
    async function loadPolicy() {
      try {
        const policies = await listValidationPolicies(project.id);
        const target = policies.find((policy) =>
          scope === 'endpoint' && endpoint ? policy.endpointId === endpoint.id : policy.scope === 'project' && !policy.endpointId,
        );
        if (!target) {
          setPolicyId(undefined);
          setExistingPolicyRules({});
          setApiContractText('');
          setApiContractWarnings([]);
          setApiContractStatus('');
          setApiContractSummary(null);
          return;
        }
        setPolicyId(target.id);
        const rules = target.rules as Record<string, any>;
        setExistingPolicyRules(rules);
        const apiContract = (rules.apiContract ?? {}) as Record<string, any>;
        const savedContractText = typeof apiContract.rawText === 'string' ? apiContract.rawText : '';
        setApiContractText(savedContractText);
        setApiContractWarnings(Array.isArray(apiContract.warnings) ? apiContract.warnings.filter((entry: unknown) => typeof entry === 'string') : []);
        const savedSummary = apiContract.summary && typeof apiContract.summary === 'object' ? (apiContract.summary as Record<string, any>) : null;
        setApiContractSummary(
          savedSummary
            ? {
                parsedAt: typeof savedSummary.parsedAt === 'string' ? savedSummary.parsedAt : undefined,
                requiredHeaders: Number(savedSummary.requiredHeaders ?? 0),
                requiredQueryParams: Number(savedSummary.requiredQueryParams ?? 0),
                requiredBodyFields: Number(savedSummary.requiredBodyFields ?? 0),
                businessRules: Number(savedSummary.businessRules ?? 0),
                nullableFields: Number(savedSummary.nullableFields ?? 0),
                nonNullableFields: Number(savedSummary.nonNullableFields ?? 0),
              }
            : null,
        );
        setApiContractStatus(savedContractText ? 'Contract saved in this policy.' : '');
        setSuccessStatuses((rules.expectedSuccessStatuses ?? [200, 201, 202, 204]).join(','));
        setAuthStatuses((rules.expectedAuthFailureStatuses ?? [401]).join(','));
        setAuthorizationStatuses((rules.expectedAuthorizationFailureStatuses ?? [403, 404]).join(','));
        setValidationStatuses((rules.expectedValidationFailureStatuses ?? [400, 422]).join(','));
        setTimeoutMs(Number(rules.requestTimeoutMs ?? 5000));
        setMaxRequests(Number(rules.maxRequestsPerRun ?? 24));
        setResponseTimeThresholdMs(Number(rules.responseTimeThresholdMs ?? 3000));
        const budget = (rules.performanceBudget ?? {}) as Record<string, any>;
        setPerformanceP95Ms(Number(budget.p95Ms ?? 4000));
        setMaxResponseKb(Number(budget.maxResponseKb ?? 512));
        setMaxVarianceMs(Number(budget.maxVarianceMs ?? 1500));
        setRateLimitBurstSize(Number(rules.rateLimitBurstSize ?? 3));
        const performanceChecks = (rules.performanceChecks ?? {}) as Record<string, any>;
        setWarmProbeCount(Number(performanceChecks.warmProbeCount ?? 2));
        setConcurrencyProbeCount(Number(performanceChecks.concurrencyProbeCount ?? 2));
        setAllowDisruptivePerformance(Boolean(performanceChecks.allowDisruptive));
        setAllowedDomains((rules.allowedDomains ?? []).join(','));
        setDestructiveAllowed(Boolean(rules.destructiveMethodsAllowed));
        setHeaderRecoveryHints(JSON.stringify(rules.headerRecoveryHints ?? [], null, 2));
        const testData = (rules.realisticTestData ?? {}) as Record<string, any>;
        setAlternateTestData(JSON.stringify(testData.alternateValues ?? {}, null, 2));
        setBusinessRules(JSON.stringify(rules.businessRules ?? [], null, 2));
        const requestSchema = (rules.requestSchema ?? {}) as Record<string, any>;
        const requestRequiredFields = Array.isArray(requestSchema.requiredFields) ? requestSchema.requiredFields : [];
        setRequiredRequestHeaders(
          requestRequiredFields
            .filter((field: Record<string, any>) => field.location === 'header')
            .map((field: Record<string, any>) => field.name)
            .join(','),
        );
        setRequiredQueryParams(
          requestRequiredFields
            .filter((field: Record<string, any>) => field.location === 'query')
            .map((field: Record<string, any>) => field.name)
            .join(','),
        );
        setRequiredBodyFields(
          requestRequiredFields
            .filter((field: Record<string, any>) => field.location === 'body')
            .map((field: Record<string, any>) => field.name)
            .join(','),
        );
        setRequestBodyContract(JSON.stringify(requestSchema.bodyContract ?? { required: [], properties: {} }, null, 2));
        const schema = (rules.responseSchema ?? {}) as Record<string, any>;
        setNullableFields((schema.nullableFields ?? []).join(','));
        setNonNullableFields((schema.nonNullableFields ?? []).join(','));
        setResponseContract(JSON.stringify(schema.contract ?? { required: [], properties: {} }, null, 2));
        setConditionalRules(JSON.stringify(schema.conditionalNullableFields ?? [], null, 2));
      } catch (caught) {
        onError(caught);
      }
    }
    void loadPolicy();
  }, [project.id, endpoint, scope, onError]);

  async function previewReadiness() {
    if (!endpoint) return;
    try {
      setReadiness(await getRequestReadiness(endpoint.id));
    } catch (caught) {
      onError(caught);
    }
  }

  async function translateRequirements() {
    if (!endpoint || !businessRequirements.trim()) return;
    setTranslatingBusinessRules(true);
    setBusinessWarnings([]);
    setBusinessAiStatus('');
    try {
      const status = await getBusinessRuleAiStatus();
      setBusinessAiStatus(
        status.configured
          ? `AI connected using ${status.model}${status.lastError ? `; last issue: ${status.lastError}` : ''}.`
          : 'AI is not configured on the running backend.',
      );
      const translated = await translateBusinessRequirements(endpoint.id, businessRequirements);
      setBusinessRules(JSON.stringify(translated.rules, null, 2));
      setBusinessWarnings(translated.warnings ?? []);
      if (translated.source || translated.ai) {
        const sourceLabel =
          translated.source === 'ai'
            ? 'AI translation completed'
            : translated.source === 'hybrid'
              ? 'AI translation completed with deterministic rule compiler'
              : translated.source === 'rule_engine'
                ? 'Rule compiler generated executable validations'
                : 'Business requirement translation unavailable';
        setBusinessAiStatus(
          `${sourceLabel}${translated.ai?.model ? ` using ${translated.ai.model}` : ''}${
            translated.ai?.lastError ? `; last issue: ${translated.ai.lastError}` : ''
          }.`,
        );
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not translate business requirements.';
      setLocalMessage(message);
      setBusinessWarnings([message]);
      setBusinessAiStatus('Business requirement translation did not complete.');
      onError(caught);
    } finally {
      setTranslatingBusinessRules(false);
    }
  }

  async function translateContract() {
    if (!endpoint || !apiContractText.trim()) return;
    setTranslatingApiContract(true);
    setApiContractWarnings([]);
    setApiContractStatus('');
    try {
      const translated = await translateApiContract(endpoint.id, apiContractText);
      const policy = translated.policy as Record<string, any>;
      if (Array.isArray(policy.expectedSuccessStatuses)) setSuccessStatuses(policy.expectedSuccessStatuses.join(','));
      if (Array.isArray(policy.expectedAuthFailureStatuses)) setAuthStatuses(policy.expectedAuthFailureStatuses.join(','));
      if (Array.isArray(policy.expectedAuthorizationFailureStatuses)) {
        setAuthorizationStatuses(policy.expectedAuthorizationFailureStatuses.join(','));
      }
      if (Array.isArray(policy.expectedValidationFailureStatuses)) setValidationStatuses(policy.expectedValidationFailureStatuses.join(','));
      if (Number.isInteger(policy.maxRequestsPerRun)) setMaxRequests(Number(policy.maxRequestsPerRun));

      const requestSchema = (policy.requestSchema ?? {}) as Record<string, any>;
      const requestRequiredFields = Array.isArray(requestSchema.requiredFields) ? requestSchema.requiredFields : [];
      setRequiredRequestHeaders(
        requestRequiredFields
          .filter((field: Record<string, any>) => field.location === 'header')
          .map((field: Record<string, any>) => field.name)
          .join(','),
      );
      setRequiredQueryParams(
        requestRequiredFields
          .filter((field: Record<string, any>) => field.location === 'query')
          .map((field: Record<string, any>) => field.name)
          .join(','),
      );
      setRequiredBodyFields(
        requestRequiredFields
          .filter((field: Record<string, any>) => field.location === 'body')
          .map((field: Record<string, any>) => field.name)
          .join(','),
      );
      if (requestSchema.bodyContract) setRequestBodyContract(JSON.stringify(requestSchema.bodyContract, null, 2));

      const responseSchema = (policy.responseSchema ?? {}) as Record<string, any>;
      if (Array.isArray(responseSchema.nullableFields)) setNullableFields(responseSchema.nullableFields.join(','));
      if (Array.isArray(responseSchema.nonNullableFields)) setNonNullableFields(responseSchema.nonNullableFields.join(','));
      if (responseSchema.contract) setResponseContract(JSON.stringify(responseSchema.contract, null, 2));

      if (Array.isArray(policy.businessRules)) {
        setBusinessRules(JSON.stringify(policy.businessRules, null, 2));
      }
      setApiContractWarnings(translated.warnings ?? []);
      const nextSummary = buildApiContractSummary(policy, translated.warnings ?? []);
      setApiContractSummary(nextSummary);
      const sourceLabel =
        translated.source === 'ai'
          ? 'AI parsed the API contract'
          : translated.source === 'hybrid'
            ? 'API contract parsed with AI and deterministic rules'
            : translated.source === 'rule_engine'
              ? 'API contract parsed with deterministic rules'
              : 'API contract translation unavailable';
      setApiContractStatus(
        `${sourceLabel}${translated.ai?.model ? ` using ${translated.ai.model}` : ''}${
          translated.ai?.lastError ? `; last issue: ${translated.ai.lastError}` : ''
        }. Review and save the policy before running validation.`,
      );
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not parse API contract.';
      setLocalMessage(message);
      setApiContractWarnings([message]);
      setApiContractStatus('API contract translation did not complete.');
      onError(caught);
    } finally {
      setTranslatingApiContract(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setLocalMessage('');
    try {
      const conditionalNullableFields = JSON.parse(conditionalRules || '[]') as unknown[];
      const parsedHeaderRecoveryHints = JSON.parse(headerRecoveryHints || '[]') as unknown[];
      const parsedAlternateTestData = JSON.parse(alternateTestData || '{}') as Record<string, unknown[]>;
      const parsedRequestBodyContract = JSON.parse(requestBodyContract || '{}') as Record<string, unknown>;
      const parsedResponseContract = JSON.parse(responseContract || '{}') as Record<string, unknown>;
      const parsedBusinessRules = JSON.parse(businessRules || '[]') as unknown[];
      const parsedNullableFields = splitList(nullableFields);
      const parsedNonNullableFields = splitList(nonNullableFields);
      const requiredFields = [
        ...splitList(requiredRequestHeaders).map((name) => ({ name, location: 'header' })),
        ...splitList(requiredQueryParams).map((name) => ({ name, location: 'query' })),
        ...splitList(requiredBodyFields).map((name) => ({ name, location: 'body' })),
      ];
      const contractSummary =
        apiContractText.trim().length > 0
          ? apiContractSummary ?? {
              parsedAt: new Date().toISOString(),
              requiredHeaders: requiredFields.filter((field) => field.location === 'header').length,
              requiredQueryParams: requiredFields.filter((field) => field.location === 'query').length,
              requiredBodyFields: requiredFields.filter((field) => field.location === 'body').length,
              businessRules: parsedBusinessRules.length,
              nullableFields: parsedNullableFields.length,
              nonNullableFields: parsedNonNullableFields.length,
            }
          : null;
      const preservedProjectAuth =
        scope === 'project'
          ? {
              ...(existingPolicyRules.authSetup ? { authSetup: existingPolicyRules.authSetup } : {}),
              ...(existingPolicyRules.authSetupSource ? { authSetupSource: existingPolicyRules.authSetupSource } : {}),
            }
          : {};
      const rules = {
        ...preservedProjectAuth,
        expectedSuccessStatuses: parseStatusList(successStatuses),
        expectedAuthFailureStatuses: parseStatusList(authStatuses),
        expectedAuthorizationFailureStatuses: parseStatusList(authorizationStatuses),
        expectedValidationFailureStatuses: parseStatusList(validationStatuses),
        requestTimeoutMs: timeoutMs,
        responseTimeThresholdMs,
        performanceBudget: {
          baselineMs: responseTimeThresholdMs,
          p95Ms: performanceP95Ms,
          maxResponseKb,
          maxVarianceMs,
          regressionMultiplier: 2,
        },
        performanceChecks: {
          warmProbeCount,
          concurrencyProbeCount,
          allowDisruptive: allowDisruptivePerformance,
        },
        maxRequestsPerRun: maxRequests,
        rateLimitBurstSize,
        allowedDomains: splitList(allowedDomains),
        destructiveMethodsAllowed: destructiveAllowed,
        realisticTestData: {
          alternateValues: parsedAlternateTestData,
        },
        headerRecoveryHints: parsedHeaderRecoveryHints,
        businessRules: parsedBusinessRules,
        apiContract: contractSummary
          ? {
              rawText: apiContractText,
              summary: contractSummary,
              warnings: apiContractWarnings,
            }
          : undefined,
        requestSchema: {
          enabled: true,
          mode: 'contractAware',
          requiredFields,
          bodyContract: parsedRequestBodyContract,
        },
        responseSchema: {
          enabled: true,
          mode: 'contractAware',
          flagNullOnlyWhen: 'fieldIsRequiredAndNonNullable',
          contract: parsedResponseContract,
          nullableFields: parsedNullableFields,
          nonNullableFields: parsedNonNullableFields,
          conditionalNullableFields,
          severity: {
            nullableAllowed: 'suppress',
            requiredFieldNull: 'major',
            unknownFieldNull: 'suppress',
          },
        },
      };
      await upsertValidationPolicy({
        id: policyId,
        projectId: project.id,
        endpointId: scope === 'endpoint' ? endpoint?.id : undefined,
        name: scope === 'endpoint' && endpoint ? `${endpoint.name || endpoint.url} policy` : `${project.name} policy`,
        scope,
        rules,
        isActive: true,
      });
      onSaved();
    } catch (caught) {
      setLocalMessage(caught instanceof Error ? caught.message : 'Could not save policy.');
      onError(caught);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalShell title="Validation policy" onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Scope</span>
            <Select value={scope} onChange={(event) => setScope(event.target.value as 'project' | 'endpoint')}>
              <option value="project">Project default</option>
              <option value="endpoint" disabled={!endpoint}>
                Current request
              </option>
            </Select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Timeout ms</span>
            <Input type="number" value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))} />
          </label>
          <Input value={successStatuses} onChange={(event) => setSuccessStatuses(event.target.value)} placeholder="Success statuses" />
          <Input value={authStatuses} onChange={(event) => setAuthStatuses(event.target.value)} placeholder="Auth failure statuses" />
          <Input value={authorizationStatuses} onChange={(event) => setAuthorizationStatuses(event.target.value)} placeholder="Forbidden statuses" />
          <Input value={validationStatuses} onChange={(event) => setValidationStatuses(event.target.value)} placeholder="Validation statuses" />
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Max requests per run</span>
            <Input type="number" value={maxRequests} onChange={(event) => setMaxRequests(Number(event.target.value))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Latency threshold ms</span>
            <Input
              type="number"
              value={responseTimeThresholdMs}
              onChange={(event) => setResponseTimeThresholdMs(Number(event.target.value))}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Repeated latency budget ms</span>
            <Input
              type="number"
              value={performanceP95Ms}
              onChange={(event) => setPerformanceP95Ms(Number(event.target.value))}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Max response KB</span>
            <Input type="number" value={maxResponseKb} onChange={(event) => setMaxResponseKb(Number(event.target.value))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Max latency variance ms</span>
            <Input type="number" value={maxVarianceMs} onChange={(event) => setMaxVarianceMs(Number(event.target.value))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Rate-limit probe count</span>
            <Input
              type="number"
              value={rateLimitBurstSize}
              onChange={(event) => setRateLimitBurstSize(Number(event.target.value))}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Warm latency probes</span>
            <Input type="number" value={warmProbeCount} onChange={(event) => setWarmProbeCount(Number(event.target.value))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">Concurrency probes</span>
            <Input
              type="number"
              value={concurrencyProbeCount}
              onChange={(event) => setConcurrencyProbeCount(Number(event.target.value))}
            />
          </label>
          <label className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={allowDisruptivePerformance}
              onChange={(event) => setAllowDisruptivePerformance(event.target.checked)}
            />
            Allow higher/disruptive performance probes
          </label>
          <label className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
            <input type="checkbox" checked={destructiveAllowed} onChange={(event) => setDestructiveAllowed(event.target.checked)} />
            Allow destructive methods
          </label>
        </div>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">Allowed domains</span>
          <Textarea
            value={allowedDomains}
            onChange={(event) => setAllowedDomains(event.target.value)}
            placeholder="api.example.com, staging.example.com"
          />
        </label>

        <section className="rounded-md border border-border bg-surface p-3">
          <h3 className="text-sm font-semibold">Test data and recovery</h3>
          <p className="mb-3 text-xs text-muted">Use policy data instead of hardcoded endpoint assumptions.</p>
          <label className="mb-3 block text-sm">
            <span className="mb-1 block text-xs text-muted">Realistic alternate values JSON</span>
            <Textarea value={alternateTestData} onChange={(event) => setAlternateTestData(event.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-muted">Header recovery hints JSON</span>
            <Textarea value={headerRecoveryHints} onChange={(event) => setHeaderRecoveryHints(event.target.value)} />
          </label>
        </section>

        <section className="rounded-md border border-border bg-surface p-3">
          <div className="mb-3">
            <h3 className="text-sm font-semibold">Business requirement validation</h3>
            <p className="text-xs text-muted">
              Optional request-level rules. AI translates plain English into structured rules, but only saved enabled rules are executed.
            </p>
          </div>
          <label className="mb-3 block text-sm">
            <span className="mb-1 block text-xs text-muted">Plain-English requirements</span>
            <Textarea
              value={businessRequirements}
              onChange={(event) => setBusinessRequirements(event.target.value)}
              placeholder="Example: A user must not register with an email that already exists. The firstName field is required."
              disabled={!endpoint || translatingBusinessRules}
            />
          </label>
          <div className="mb-3 flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={translateRequirements}
              disabled={!endpoint || !businessRequirements.trim() || translatingBusinessRules}
            >
              <Wand2 size={16} />
              {translatingBusinessRules ? 'Translating...' : 'Translate with AI'}
            </Button>
          </div>
          {businessWarnings.length > 0 && (
            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-medium">Review warnings</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {businessWarnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
          {businessAiStatus && (
            <p className="mb-3 rounded-md border border-border bg-white px-3 py-2 text-sm text-muted">
              {businessAiStatus}
            </p>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-muted">Approved business rules JSON</span>
            <Textarea value={businessRules} onChange={(event) => setBusinessRules(event.target.value)} />
          </label>
        </section>

        <section className="rounded-md border border-border bg-surface p-3">
          <div className="mb-3">
            <h3 className="text-sm font-semibold">Plain-text API contract</h3>
            <p className="text-xs text-muted">
              Paste endpoint documentation here. APIGenie converts documented statuses, required inputs, enum/bounds rules, and pagination expectations into policy fields.
            </p>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-muted">Contract text</span>
            <Textarea
              value={apiContractText}
              onChange={(event) => setApiContractText(event.target.value)}
              placeholder="Headers, query parameters, response statuses, and response body examples"
            />
          </label>
          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={translateContract}
              disabled={!endpoint || translatingApiContract || !apiContractText.trim()}
            >
              <Wand2 size={16} />
              {translatingApiContract ? 'Parsing...' : 'Parse contract'}
            </Button>
          </div>
          {apiContractWarnings.length > 0 && (
            <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-medium">Review warnings</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {apiContractWarnings.map((warning, index) => (
                  <li key={`${warning}-${index}`}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
          {apiContractStatus && (
            <p className="mt-3 rounded-md border border-border bg-white px-3 py-2 text-sm text-muted">{apiContractStatus}</p>
          )}
          {apiContractSummary && (
            <div className="mt-3 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-950">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">Contract saved</span>
                {apiContractSummary.parsedAt && (
                  <span className="text-xs text-teal-800">
                    Parsed {new Date(apiContractSummary.parsedAt).toLocaleString()}
                  </span>
                )}
              </div>
              <dl className="grid gap-2 sm:grid-cols-3">
                <DetailItem label="Required headers" value={apiContractSummary.requiredHeaders} />
                <DetailItem label="Required query params" value={apiContractSummary.requiredQueryParams} />
                <DetailItem label="Required body fields" value={apiContractSummary.requiredBodyFields} />
                <DetailItem label="Business rules" value={apiContractSummary.businessRules} />
                <DetailItem label="Nullable fields" value={apiContractSummary.nullableFields} />
                <DetailItem label="Non-null fields" value={apiContractSummary.nonNullableFields} />
              </dl>
            </div>
          )}
        </section>

        <section className="rounded-md border border-border bg-surface p-3">
          <div className="mb-3">
            <h3 className="text-sm font-semibold">Request contract</h3>
            <p className="text-xs text-muted">
              Required input checks use these contract fields first. Observed request fields are used only when no required request contract is configured.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted">Required headers</span>
              <Textarea
                value={requiredRequestHeaders}
                onChange={(event) => setRequiredRequestHeaders(event.target.value)}
                placeholder="companyCode, operatingsystem"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted">Required query params</span>
              <Textarea
                value={requiredQueryParams}
                onChange={(event) => setRequiredQueryParams(event.target.value)}
                placeholder="page, size"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs text-muted">Required body fields</span>
              <Textarea
                value={requiredBodyFields}
                onChange={(event) => setRequiredBodyFields(event.target.value)}
                placeholder="email, firstName, address.city"
              />
            </label>
          </div>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block text-xs text-muted">Request body contract JSON</span>
            <Textarea value={requestBodyContract} onChange={(event) => setRequestBodyContract(event.target.value)} />
          </label>
        </section>

        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">Nullable fields</span>
          <Textarea value={nullableFields} onChange={(event) => setNullableFields(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">Required non-null fields</span>
          <Textarea value={nonNullableFields} onChange={(event) => setNonNullableFields(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">Response contract JSON</span>
          <Textarea value={responseContract} onChange={(event) => setResponseContract(event.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs text-muted">Conditional nullable rules JSON</span>
          <Textarea value={conditionalRules} onChange={(event) => setConditionalRules(event.target.value)} />
        </label>
        {readiness && (
          <div className="rounded-md border border-border bg-surface p-3 text-sm">
            <p className="font-medium">{readiness.method} {readiness.url}</p>
            <p className="text-muted">{readiness.endpointProfile ?? readiness.endpointType}</p>
            <ul className="mt-2 space-y-1">
              {readiness.checks.map((check, index) => (
                <li key={`${check.name}-${check.status}-${index}`}>{check.name}: {check.status} - {check.message}</li>
              ))}
            </ul>
          </div>
        )}
        {localMessage && <p className="rounded-md border border-border bg-surface px-3 py-2 text-sm">{localMessage}</p>}
        <div className="flex justify-between gap-2">
          <Button type="button" variant="secondary" onClick={previewReadiness} disabled={!endpoint}>
            Preview readiness
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button disabled={saving}>{saving ? 'Saving...' : 'Save policy'}</Button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
}

function parseStatusList(value: string): number[] {
  return splitList(value)
    .map(Number)
    .filter((status) => Number.isInteger(status) && status >= 100 && status <= 599);
}

function buildApiContractSummary(policy: Record<string, any>, warnings: string[]) {
  const requestSchema = (policy.requestSchema ?? {}) as Record<string, any>;
  const requiredFields = Array.isArray(requestSchema.requiredFields) ? requestSchema.requiredFields : [];
  const responseSchema = (policy.responseSchema ?? {}) as Record<string, any>;
  return {
    parsedAt: new Date().toISOString(),
    requiredHeaders: requiredFields.filter((field: Record<string, any>) => field.location === 'header').length,
    requiredQueryParams: requiredFields.filter((field: Record<string, any>) => field.location === 'query').length,
    requiredBodyFields: requiredFields.filter((field: Record<string, any>) => field.location === 'body').length,
    businessRules: Array.isArray(policy.businessRules) ? policy.businessRules.length : 0,
    nullableFields: Array.isArray(responseSchema.nullableFields) ? responseSchema.nullableFields.length : 0,
    nonNullableFields: Array.isArray(responseSchema.nonNullableFields) ? responseSchema.nonNullableFields.length : 0,
    warnings: warnings.length,
  };
}

function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseAuthSetupRequest(raw: string): { method: string; url: string; headers: Record<string, string>; body?: unknown } {
  const text = raw.trim();
  const headers: Record<string, string> = {};
  for (const match of text.matchAll(/(?:--header|-H)\s+(["'])(.*?)\1/gi)) {
    const headerLine = match[2];
    const separatorIndex = headerLine.indexOf(':');
    if (separatorIndex < 1) continue;
    headers[headerLine.slice(0, separatorIndex).trim()] = headerLine.slice(separatorIndex + 1).trim();
  }

  const postmanMatch = text.match(/postman\s+request(?:\s+([A-Z]+))?\s+(["'])(https?:\/\/.*?)\2/i);
  const curlMethodMatch = text.match(/(?:^|\s)-X\s+(["']?)([A-Z]+)\1/i);
  const urlMatch = postmanMatch ?? text.match(/(["'])(https?:\/\/.*?)\1/i);
  const bodyMatch = text.match(/--(?:body|data|data-raw)\s+(["'])([\s\S]*?)\1/i);
  const bodyText = bodyMatch?.[2]?.trim();
  return {
    method: (postmanMatch?.[1] ?? curlMethodMatch?.[2] ?? (bodyText ? 'POST' : 'GET')).toUpperCase(),
    url: postmanMatch?.[3] ?? urlMatch?.[2] ?? '',
    headers,
    body: bodyText ? parseJsonLenient(bodyText) : undefined,
  };
}

function parseJsonLenient(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function formatPayloadForEditor(value: unknown): string {
  if (value === undefined) return JSON.stringify({}, null, 2);
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

function buildAuthSetupCurl(method: string, url: string, headers: Record<string, unknown>, payload: unknown): string {
  const headerParts = Object.entries(headers)
    .filter(([name]) => name.trim())
    .map(([name, value]) => `-H '${escapeSingleQuoted(`${name}: ${String(value ?? '')}`)}'`);
  const payloadText = payload === undefined ? '' : typeof payload === 'string' ? payload : JSON.stringify(payload);
  const bodyPart = payloadText ? ` --data-raw '${escapeSingleQuoted(payloadText)}'` : '';
  return `curl -X ${method.toUpperCase()} '${escapeSingleQuoted(url)}' ${headerParts.join(' ')}${bodyPart}`.trim();
}

function escapeSingleQuoted(value: string): string {
  return value.replace(/'/g, "'\\''");
}

function DeleteProjectModal({
  project,
  onCancel,
  onConfirm,
}: {
  project: Project;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);

  async function confirm() {
    setDeleting(true);
    try {
      await onConfirm();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <ModalShell title="Delete project" onClose={onCancel}>
      <p className="text-sm text-muted">
        This will permanently delete <span className="font-semibold text-ink">{project.name}</span> and all endpoints,
        validation runs, findings, and reports under it.
      </p>
      <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">
        This action cannot be undone.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={deleting}>
          Cancel
        </Button>
        <Button type="button" variant="danger" onClick={confirm} disabled={deleting}>
          <Trash2 size={16} />
          {deleting ? 'Deleting...' : 'Delete project'}
        </Button>
      </div>
    </ModalShell>
  );
}

function ModalShell({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/40 px-4 py-6 sm:items-center">
      <section className="flex max-h-[calc(100vh-3rem)] w-full max-w-2xl flex-col rounded-lg border border-border bg-white shadow-soft">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="font-semibold">{title}</h2>
          <Button type="button" variant="ghost" onClick={onClose}>
            Dismiss
          </Button>
        </div>
        <div className="min-h-0 overflow-y-auto p-5">{children}</div>
      </section>
    </div>
  );
}

function ReportsPanel({
  project,
  endpoints,
  reports,
  onCreated,
  onError,
}: {
  project: Project | null;
  endpoints: Endpoint[];
  reports: Report[];
  onCreated: (report: Report) => void;
  onError: (caught: unknown) => void;
}) {
  const [format, setFormat] = useState<'html' | 'pdf'>('html');
  const [excludedEndpointIds, setExcludedEndpointIds] = useState<string[]>([]);
  const [activeReport, setActiveReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveReport(null);
    setExcludedEndpointIds([]);
  }, [project?.id]);

  useEffect(() => {
    setExcludedEndpointIds((current) => current.filter((id) => endpoints.some((endpoint) => endpoint.id === id)));
  }, [endpoints]);

  async function generate() {
    if (!project) return;
    setLoading(true);
    try {
      const report = await createReport({ projectId: project.id, format, excludedEndpointIds });
      setActiveReport(report);
      onCreated(report);
    } catch (caught) {
      onError(caught);
    } finally {
      setLoading(false);
    }
  }

  function toggleEndpoint(endpointId: string) {
    setExcludedEndpointIds((current) =>
      current.includes(endpointId) ? current.filter((id) => id !== endpointId) : [...current, endpointId],
    );
  }

  function downloadReport(report: Report) {
    const isPdf = report.format === 'pdf';
    const extension = isPdf ? 'pdf' : 'html';
    const mime = isPdf ? 'application/pdf' : 'text/html';
    const blob = isPdf ? new Blob([base64ToArrayBuffer(report.content)], { type: mime }) : new Blob([report.content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `apigenie-report-${new Date(report.generatedAt).toISOString().slice(0, 10)}.${extension}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-lg border border-border bg-white p-4 shadow-soft">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Project report</h2>
          <p className="text-sm text-muted">Aggregates the latest validation result for each included request.</p>
        </div>
        <div className="flex gap-2">
        <Select value={format} onChange={(event) => setFormat(event.target.value as 'html' | 'pdf')}>
          <option value="html">HTML</option>
          <option value="pdf">PDF</option>
        </Select>
        <Button onClick={generate} disabled={!project || loading}>
          <FileText size={16} />
          Generate
        </Button>
        </div>
      </div>

      {endpoints.length > 0 && (
        <div className="mb-3 rounded-md border border-border bg-surface p-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Included requests</h3>
            <span className="text-xs text-muted">{endpoints.length - excludedEndpointIds.length}/{endpoints.length} included</span>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {endpoints.map((endpoint) => {
              const excluded = excludedEndpointIds.includes(endpoint.id);
              return (
                <label
                  key={endpoint.id}
                  className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${
                    excluded ? 'border-red-200 bg-red-50 text-muted' : 'border-border bg-white'
                  }`}
                >
                  <input type="checkbox" checked={!excluded} onChange={() => toggleEndpoint(endpoint.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{endpoint.name || endpoint.url}</span>
                    <span className="block truncate text-xs text-muted">{endpoint.method} {endpoint.url}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-3 max-h-36 space-y-2 overflow-auto">
        {reports.filter((report) => report.format === 'html' || report.format === 'pdf').map((report) => (
          <div
            key={report.id}
            className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-surface"
          >
            <button className="min-w-0 flex-1 text-left" onClick={() => setActiveReport(report)}>
              <span className="font-medium uppercase">{report.format}</span>
              <span className="ml-2 text-xs text-muted">{new Date(report.generatedAt).toLocaleString()}</span>
            </button>
            <Button variant="ghost" onClick={() => downloadReport(report)} title="Download report">
              <Download size={15} />
            </Button>
          </div>
        ))}
        {reports.length === 0 && <p className="text-sm text-muted">No reports yet.</p>}
      </div>
      {activeReport?.format === 'html' ? (
        <iframe title="APIGenie report preview" className="h-[520px] w-full rounded-md border border-border bg-white" srcDoc={activeReport.content} />
      ) : (
        <div className="rounded-md border border-border bg-surface p-4 text-sm text-muted">
          {activeReport ? 'PDF report selected. Use the download button to save it.' : 'Generate or select a report.'}
        </div>
      )}
    </section>
  );
}

function base64ToArrayBuffer(value: string): ArrayBuffer {
  const binary = window.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

function ResultsPanel({ testRun }: { testRun: TestRun | null }) {
  const blockedTests = testRun?.results.filter((result) => result.status === 'blocked').length ?? 0;
  return (
    <section className="rounded-lg border border-border bg-white p-4 shadow-soft">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Validation results</h2>
          <p className="text-sm text-muted">{testRun ? `${testRun.totalTests} tests executed` : 'Run validation to see results'}</p>
        </div>
        {testRun && <StatusBadge value={testRun.status} />}
      </div>

      {testRun && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <Metric label="Total" value={testRun.totalTests} />
          <Metric label="Passed" value={testRun.passedTests} />
          <Metric label="Failed" value={testRun.failedTests} />
          <Metric label="Skipped" value={blockedTests} />
          <Metric label="Duration" value={`${testRun.durationMs ?? 0}ms`} />
        </div>
      )}

      {testRun && <RunExplanationPanel testRun={testRun} />}

      <div className="space-y-5">
        <ResultsTable results={testRun?.results ?? []} findings={testRun?.findings ?? []} />
        <FindingsList findings={testRun?.findings ?? []} />
      </div>
      {testRun && <CoverageSummaryPanel coverage={coverageFromRun(testRun)} />}
    </section>
  );
}

function coverageFromRun(testRun: TestRun): CoverageSummary | null {
  const aiSuggestions = testRun.aiSuggestions;
  if (!aiSuggestions || typeof aiSuggestions !== 'object' || Array.isArray(aiSuggestions)) return null;
  const coverage = (aiSuggestions as { coverage?: unknown }).coverage;
  if (!coverage || typeof coverage !== 'object' || Array.isArray(coverage)) return null;
  return coverage as CoverageSummary;
}

function explainabilityFromRun(testRun: TestRun): Record<string, any> | null {
  const aiSuggestions = testRun.aiSuggestions;
  if (!aiSuggestions || typeof aiSuggestions !== 'object' || Array.isArray(aiSuggestions)) return null;
  const explainability = (aiSuggestions as { explainability?: unknown }).explainability;
  if (!explainability || typeof explainability !== 'object' || Array.isArray(explainability)) return null;
  return explainability as Record<string, any>;
}

function RunExplanationPanel({ testRun }: { testRun: TestRun }) {
  const explainability = explainabilityFromRun(testRun);
  if (!explainability) return null;
  const policy = explainability.policy ?? {};
  const auth = explainability.auth ?? {};
  const selection = explainability.testSelection ?? {};
  return (
    <section className="mb-5 rounded-md border border-border bg-surface p-3">
      <h3 className="mb-3 text-sm font-semibold">Run explanation</h3>
      <dl className="grid gap-2 md:grid-cols-3">
        <DetailItem label="Policy source" value={String(policy.source ?? 'N/A')} />
        <DetailItem label="Auth decision" value={String(auth.decision ?? 'N/A')} />
        <DetailItem label="Selected tests" value={String(selection.selectedTests ?? testRun.totalTests)} />
        {auth.tokenStatus && <DetailItem label="Token status" value={String(auth.tokenStatus)} />}
        {auth.tokenPathUsed && <DetailItem label="Token path used" value={String(auth.tokenPathUsed)} />}
        {selection.blockedTests !== undefined && <DetailItem label="Policy-blocked tests" value={String(selection.blockedTests)} />}
      </dl>
    </section>
  );
}

function CoverageSummaryPanel({ coverage }: { coverage: CoverageSummary | null }) {
  if (!coverage?.items?.length) return null;
  return (
    <section className="mt-5 rounded-md border border-border bg-surface p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Coverage summary</h3>
        <span className="text-xs text-muted">
          {coverage.selectedTests ?? 0}/{coverage.generatedTests ?? 0} generated checks selected
        </span>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {coverage.items.map((item) => (
          <div key={item.area} className="rounded-md border border-border bg-white px-3 py-2 text-sm">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="font-medium">{item.area}</span>
              <StatusBadge value={item.status} />
            </div>
            <p className="text-xs text-muted">{item.reason}</p>
          </div>
        ))}
      </div>
      {coverage.omittedTestTypes && coverage.omittedTestTypes.length > 0 && (
        <p className="mt-2 text-xs text-muted">Omitted by request limit: {coverage.omittedTestTypes.join(', ')}</p>
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <p className="text-xs uppercase text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

function FindingsList({ findings }: { findings: Finding[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const groupedFindings = groupFindings(findings);

  return (
    <div className="rounded-xl border border-[#d7e4d2] bg-[#f8fbf5] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-[#1b4332]">Findings</h3>
        <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#476254] shadow-sm">
          {groupedFindings.length}
        </span>
      </div>
      <div className="max-h-[420px] space-y-3 overflow-auto pr-1">
        {groupedFindings.map((finding) => {
          const details = finding.details ?? {};
          const isOpen = openId === finding.id;
          return (
            <article key={finding.id} className="overflow-hidden rounded-xl border border-[#d7e4d2] bg-white shadow-[0_8px_20px_rgba(27,67,50,0.05)]">
              <button
                className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-[#f4f8ef]"
                onClick={() => setOpenId(isOpen ? null : finding.id)}
              >
                <span className="min-w-0">
                  <span className="block font-medium text-[#163125]">{details.title ?? finding.issue}</span>
                  <span className="mt-1 line-clamp-2 block text-sm text-[#52665b]">
                    {details.summary ?? finding.evidence}
                  </span>
                  <span className="mt-2 block text-xs uppercase tracking-[0.14em] text-[#728676]">{details.category ?? finding.scenario}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <StatusBadge value={details.severity ?? finding.severity} />
                  <ChevronDown
                    size={16}
                    className={`transition ${isOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {isOpen && <FindingDetailsPanel finding={finding} />}
            </article>
          );
        })}
        {groupedFindings.length === 0 && <p className="text-sm text-[#6f7f74]">No findings yet.</p>}
      </div>
    </div>
  );
}

function groupFindings(findings: Finding[]): Finding[] {
  const groups = new Map<string, Finding & { relatedScenarios?: string[] }>();
  for (const finding of findings) {
    const key = `${finding.issue}|${finding.severity}`;
    const scenario = finding.details?.evidence?.testScenario ?? finding.scenario;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...finding, relatedScenarios: scenario ? [scenario] : [] });
      continue;
    }
    if (scenario && !existing.relatedScenarios?.includes(scenario)) {
      existing.relatedScenarios = [...(existing.relatedScenarios ?? []), scenario];
    }
  }
  return Array.from(groups.values());
}

function FindingDetailsPanel({ finding }: { finding: Finding }) {
  const grouped = finding as Finding & { relatedScenarios?: string[] };
  const details = finding.details ?? {};
  const evidence = details.evidence;

  return (
    <div className="space-y-4 border-t border-border px-3 py-3 text-sm">
      <DetailBlock title="Evidence">
        <dl className="grid gap-2 sm:grid-cols-2">
          <DetailItem label="Actual status" value={evidence?.actualStatus ?? 'N/A'} />
          <DetailItem label="Expected status" value={evidence?.expectedStatus?.join(', ') || 'N/A'} />
          <DetailItem label="Scenario" value={evidence?.testScenario ?? finding.scenario ?? 'N/A'} />
          <DetailItem label="Response time" value={evidence?.responseTime ? `${evidence.responseTime}ms` : 'N/A'} />
        </dl>
      </DetailBlock>

      {details.decisionTrace && (
        <DetailBlock title="Why APIGenie raised this">
          <dl className="grid gap-2 sm:grid-cols-2">
            <DetailItem label="Decision" value={details.decisionTrace.whyFindingWasRaised ?? 'N/A'} />
            <DetailItem label="Severity reason" value={details.decisionTrace.severityRationale ?? 'N/A'} />
            <DetailItem label="Rule source" value={details.decisionTrace.sourceRule ?? 'N/A'} />
            <DetailItem label="Expected status source" value={details.decisionTrace.expectedStatusSource ?? 'N/A'} />
          </dl>
        </DetailBlock>
      )}

      {grouped.relatedScenarios && grouped.relatedScenarios.length > 1 && (
        <DetailBlock title="Affected scenarios">
          <ul className="list-disc space-y-1 pl-5">
            {grouped.relatedScenarios.map((scenario) => (
              <li key={scenario}>{scenario}</li>
            ))}
          </ul>
        </DetailBlock>
      )}

      {details.reproductionRequest && (
        <DetailBlock title="Reproduction request">
          <dl className="grid gap-2 sm:grid-cols-2">
            <DetailItem label="Method" value={details.reproductionRequest.method ?? 'N/A'} />
            <DetailItem label="URL" value={details.reproductionRequest.url ?? 'N/A'} />
          </dl>
          {details.reproductionRequest.headers && Object.keys(details.reproductionRequest.headers).length > 0 && (
            <div className="mt-2">
              <p className="mb-1 text-xs text-muted">Headers</p>
              <pre className="overflow-x-auto rounded-md bg-slate-950 p-3 text-xs text-slate-50">
                {JSON.stringify(details.reproductionRequest.headers, null, 2)}
              </pre>
            </div>
          )}
          {details.reproductionRequest.body !== undefined &&
            details.reproductionRequest.body !== null &&
            details.reproductionRequest.body !== '' && (
              <div className="mt-2">
                <p className="mb-1 text-xs text-muted">Body</p>
                <pre className="overflow-x-auto rounded-md bg-slate-950 p-3 text-xs text-slate-50">
                  {typeof details.reproductionRequest.body === 'string'
                    ? details.reproductionRequest.body
                    : JSON.stringify(details.reproductionRequest.body, null, 2)}
                </pre>
              </div>
            )}
          {details.reproductionRequest.curl && (
            <div className="mt-2">
              <p className="mb-1 text-xs text-muted">Sanitized cURL</p>
              <pre className="overflow-x-auto rounded-md bg-slate-950 p-3 text-xs text-slate-50">
                {details.reproductionRequest.curl}
              </pre>
            </div>
          )}
        </DetailBlock>
      )}

      <DetailBlock title="Impact">
        <p>{details.impact ?? finding.impact ?? 'No impact provided.'}</p>
      </DetailBlock>

      {(details.aiReview || finding.aiSummary) && (
        <DetailBlock title="AI evidence review">
          <div className="space-y-2 rounded-md border border-border bg-surface p-3">
            {details.aiReview && (
              <dl className="grid gap-2 sm:grid-cols-3">
                <DetailItem label="Confidence" value={details.aiReview.confidence ?? 'N/A'} />
                <DetailItem label="False positive risk" value={details.aiReview.falsePositiveRisk ?? 'N/A'} />
                <DetailItem label="Suggested severity" value={details.aiReview.recommendedSeverity ?? 'N/A'} />
              </dl>
            )}
            <p>{details.aiReview?.reason ?? finding.aiSummary}</p>
            {details.aiReview?.recommendedNextStep && (
              <p className="text-muted">{details.aiReview.recommendedNextStep}</p>
            )}
          </div>
        </DetailBlock>
      )}

      <DetailBlock title="Steps to reproduce in Postman">
        <ol className="list-decimal space-y-1 pl-5">
          {(details.stepsToReproducePostman ?? []).map((step, index) => (
            <li key={`${step}-${index}`}>{step}</li>
          ))}
          {(!details.stepsToReproducePostman || details.stepsToReproducePostman.length === 0) && (
            <li>Repeat the scenario shown in the evidence section.</li>
          )}
        </ol>
      </DetailBlock>

      <DetailBlock title="Expected behaviour">
        <p>{details.expectedBehaviour ?? 'The endpoint should return the configured safe response.'}</p>
      </DetailBlock>

      <DetailBlock title="Recommended fix">
        <p>{details.recommendedFix ?? finding.recommendation ?? 'No recommendation provided.'}</p>
      </DetailBlock>
    </div>
  );
}

function DetailBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-1 text-xs font-semibold uppercase text-muted">{title}</h4>
      <div className="text-ink">{children}</div>
    </section>
  );
}

function DetailItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md bg-surface p-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

function ResultsTable({ results, findings }: { results: TestRun['results']; findings: Finding[] }) {
  const findingsByScenario = useMemo(() => groupFindingsByScenario(findings), [findings]);
  return (
    <div className="min-w-0 max-w-full rounded-xl border border-[#d7e4d2] bg-[#f6faf2] p-3 shadow-[0_12px_30px_rgba(27,67,50,0.06)] sm:p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#1b4332]">Test results</h3>
          <p className="text-[11px] text-[#728676]">Every validation’s expected and observed outcome is retained in the table. Scroll horizontally on smaller screens.</p>
        </div>
        <span className="rounded-full bg-white px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#476254] shadow-sm">
          {results.length} rows
        </span>
      </div>
      <div className="max-w-full overflow-x-auto rounded-xl border border-[#d7e4d2] bg-white" tabIndex={0} aria-label="Validation results table. Scroll horizontally to view all columns.">
        <table className="min-w-[1050px] w-full table-fixed text-left text-[9px] leading-tight text-[#21352a]">
          <colgroup>
            <col className="w-[13%]" />
            <col className="w-[10%]" />
            <col className="w-[5%]" />
            <col className="w-[5%]" />
            <col className="w-[8%]" />
            <col className="w-[10%]" />
            <col className="w-[12%]" />
            <col className="w-[4%]" />
            <col className="w-[4%]" />
            <col className="w-[5%]" />
            <col className="w-[4%]" />
            <col className="w-[6%]" />
            <col className="w-[7%]" />
            <col className="w-[7%]" />
          </colgroup>
          <thead className="bg-[#11233f] text-[7px] font-semibold uppercase tracking-[0.06em] text-white sm:text-[8px]">
            <tr>
              <th className="px-1.5 py-1.5">Test</th>
              <th className="px-1 py-1.5">Expected result</th>
              <th className="px-1 py-1.5">HTTP</th>
              <th className="px-1 py-1.5">Severity</th>
              <th className="px-1 py-1.5">Issue</th>
              <th className="px-1 py-1.5">Action</th>
              <th className="px-1 py-1.5">Explanation</th>
              <th className="px-1 py-1.5 text-center">Brand</th>
              <th className="px-1 py-1.5 text-center">Internal</th>
              <th className="px-1 py-1.5 text-center">Unexpected</th>
              <th className="px-1 py-1.5 text-center">Business</th>
              <th className="px-1 py-1.5">Keywords</th>
              <th className="px-1 py-1.5">Findings</th>
              <th className="px-1 py-1.5">Postman</th>
            </tr>
          </thead>
          <tbody>
            {results.map((result) => {
              const linkedFindings = uniqueFindings(findingsByScenario.get(normalizeScenario(result.scenario)) ?? []);
              const displayStatus = displayStatusForResult(result.status, linkedFindings);
              const rowTone = rowToneForResult(displayStatus);
              const rowLabels = resultLabels(result, displayStatus, linkedFindings);
              return (
                <tr key={result.id} className={`${rowTone.row} align-top`}>
                  <td className="border-b border-[#dce7d8] px-2 py-2 break-words">
                    <div className="font-semibold text-[#183427]">{result.scenario}</div>
                    <div className="mt-1 text-[8px] uppercase tracking-[0.08em] text-[#6f8474] sm:text-[9px]">{humanizeTestType(result.testType)}</div>
                  </td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 break-words font-medium text-[#284637]">{expectedResultFor(result)}</td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 font-semibold text-[#314d3a]">{result.responseCode ?? '-'}</td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2">
                    <div className={`font-extrabold uppercase ${rowTone.status}`}>{rowLabels.severity}</div>
                  </td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 break-words">
                    <div className={`font-semibold ${rowTone.issue}`}>{rowLabels.issue}</div>
                  </td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 break-words text-[#284637]">{rowLabels.action}</td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 break-words text-[#3f5648]">{rowLabels.explanation}</td>
                  <td className="border-b border-[#dce7d8] px-1 py-2 text-center">
                    <SignalFlag active={rowLabels.flags.mobilise} />
                  </td>
                  <td className="border-b border-[#dce7d8] px-1 py-2 text-center">
                    <SignalFlag active={rowLabels.flags.internal} />
                  </td>
                  <td className="border-b border-[#dce7d8] px-1 py-2 text-center">
                    <SignalFlag active={rowLabels.flags.unexpected} tone={rowLabels.flags.unexpected ? 'danger' : 'ok'} />
                  </td>
                  <td className="border-b border-[#dce7d8] px-1 py-2 text-center">
                    <SignalFlag active={rowLabels.flags.business} tone={rowLabels.flags.business ? 'danger' : 'ok'} />
                  </td>
                  <td className="border-b border-[#dce7d8] px-1 py-2 break-words text-[#3f5648]">{rowLabels.keywords}</td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 break-words text-[#294235]">{rowLabels.findings}</td>
                  <td className="border-b border-[#dce7d8] px-1.5 py-2 break-words text-[#294235]">{rowLabels.postman}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {results.length === 0 && (
          <div className="px-4 py-5 text-sm text-[#6f7f74]">
            No results yet.
          </div>
        )}
      </div>
    </div>
  );
}

function SignalFlag({ active, tone = 'ok' }: { active: boolean; tone?: 'ok' | 'danger' }) {
  if (active) {
    return <span className={`text-[8px] font-bold uppercase sm:text-[9px] ${tone === 'danger' ? 'text-[#9f3b32]' : 'text-[#0d8a47]'}`}>YES</span>;
  }
  return <span className="text-[8px] font-bold uppercase text-[#0d8a47] sm:text-[9px]">NO</span>;
}

function expectedResultFor(result: TestRun['results'][number]) {
  const request = result.requestSnapshot;
  const expectedStatuses =
    request && typeof request === 'object' && !Array.isArray(request)
      ? (request as { expectedStatuses?: unknown }).expectedStatuses
      : undefined;
  const validStatuses = Array.isArray(expectedStatuses)
    ? expectedStatuses.filter((status): status is number => typeof status === 'number' && Number.isInteger(status))
    : [];

  if (validStatuses.length > 0) return `HTTP ${validStatuses.join(' or ')}`;

  // Keeps existing saved runs readable while newer runs use the structured value above.
  const evidenceMatch = result.evidence?.match(/expected(?: one of)?\s+([0-9][0-9,\s]*(?:or\s+[0-9]+)?)/i);
  if (evidenceMatch?.[1]) return `HTTP ${evidenceMatch[1].replace(/\s+/g, ' ').trim()}`;

  return 'Configured policy outcome';
}

function rowToneForResult(displayStatus: string) {
  const normalized = displayStatus.toLowerCase();
  if (normalized.includes('fail') || normalized.includes('critical')) {
    return {
      row: 'bg-[#f8e3e2]',
      status: 'text-[#962d24]',
      issue: 'text-[#7e241d]',
    };
  }
  if (normalized.includes('finding') || normalized.includes('review') || normalized.includes('blocked')) {
    return {
      row: 'bg-[#f8ebd7]',
      status: 'text-[#a45b16]',
      issue: 'text-[#8d4f14]',
    };
  }
  return {
    row: 'bg-[#edf7ea]',
    status: 'text-[#15803d]',
    issue: 'text-[#1c6b34]',
  };
}

function resultLabels(result: TestRun['results'][number], displayStatus: string, linkedFindings: Finding[]) {
  const request = result.requestSnapshot as Record<string, unknown> | null | undefined;
  const response = result.responseSnapshot as Record<string, unknown> | null | undefined;
  const finding = linkedFindings[0];
  const findingDetails = finding?.details ?? {};
  const evidence = typeof result.evidence === 'string' ? result.evidence : '';
  const requestAction = summarizeRequestAction(request, result.scenario, result.testType);
  const explanation =
    findingDetails.summary ??
    finding?.evidence ??
    evidence ??
    'No issue found for this test. The response did not expose sensitive details or violate the expected behavior.';
  const findingsText =
    linkedFindings.length > 0
      ? linkedFindings
          .map((item) => item.details?.summary ?? item.issue ?? item.evidence ?? 'Finding recorded.')
          .join(' ')
      : responseFindingSummary(response, result.responseCode);
  const keywords = inferKeywordSummary(findingsText, explanation, response);
  const postman = buildPostmanGuide(request, result.scenario, result.testType, linkedFindings);
  return {
    severity: severityLabel(displayStatus),
    issue: issueLabel(displayStatus, linkedFindings),
    action: requestAction,
    explanation,
    flags: {
      mobilise: mentionsAny(`${findingsText} ${explanation}`, ['mobilise']),
      internal: mentionsAny(`${findingsText} ${explanation}`, ['internal', 'jwt', 'token']),
      unexpected: isUnexpectedStatus(result.responseCode, displayStatus),
      business: result.testType === 'business_rule' || mentionsAny(`${findingsText} ${explanation}`, ['business', 'unprocessable', 'validation']),
    },
    keywords,
    findings: findingsText,
    postman,
  };
}

function severityLabel(displayStatus: string) {
  const normalized = displayStatus.toLowerCase();
  if (normalized.includes('fail') || normalized.includes('critical')) return 'FAIL';
  if (normalized.includes('finding') || normalized.includes('review') || normalized.includes('blocked')) return 'REVIEW';
  return 'PASS';
}

function issueLabel(displayStatus: string, linkedFindings: Finding[]) {
  const finding = linkedFindings[0];
  if (finding?.issue) return finding.issue.replace(/_/g, '-');
  const normalized = displayStatus.toLowerCase();
  if (normalized.includes('fail') || normalized.includes('critical')) return 'server-error';
  if (normalized.includes('finding') || normalized.includes('review') || normalized.includes('blocked')) return 'needs-review';
  return 'clean';
}

function summarizeRequestAction(request: Record<string, unknown> | null | undefined, scenario: string, testType: string) {
  const headers = request?.headers && typeof request.headers === 'object' && !Array.isArray(request.headers)
    ? (request.headers as Record<string, unknown>)
    : null;
  const body = request?.body;
  if (headers) {
    const changedHeader = Object.entries(headers).find(([key, value]) => {
      const lower = key.toLowerCase();
      if (['authorization', 'apikey', 'api-key', 'x-api-key', 'companycode', 'company-code', 'accept-language'].includes(lower)) {
        return typeof value === 'string' && value.length > 0;
      }
      return false;
    });
    if (changedHeader) return `Changed header: ${changedHeader[0]} to ${String(changedHeader[1]).slice(0, 60)}`;
  }
  if (typeof body === 'string' && body.trim()) return `Sent body variant for ${scenario.toLowerCase()}.`;
  if (testType === 'baseline') return 'Sent the original pasted cURL exactly as provided.';
  return `Executed ${humanizeTestType(testType).toLowerCase()} scenario.`;
}

function responseFindingSummary(response: Record<string, unknown> | null | undefined, responseCode?: number | null) {
  const body = response?.body;
  const bodyText =
    typeof body === 'string'
      ? body
      : body && typeof body === 'object'
        ? JSON.stringify(body)
        : '';
  if (bodyText) {
    if (/jwt/i.test(bodyText)) return 'JWT or token-related detail present in the response.';
    if (/mobilise/i.test(bodyText) || /internal/i.test(bodyText)) return 'Potential internal or business detail observed in response.';
    if (/unprocessable entity/i.test(bodyText)) return 'Business or API behavior returned unprocessable entity.';
  }
  if (responseCode && responseCode >= 500) return `Server error returned: HTTP ${responseCode}.`;
  return 'None';
}

function inferKeywordSummary(findingsText: string, explanation: string, response: Record<string, unknown> | null | undefined) {
  const source = `${findingsText} ${explanation}`.toLowerCase();
  if (source.includes('unprocessable entity')) return 'unprocessable entity';
  if (source.includes('jwt')) return 'jwt payload';
  if (source.includes('internal')) return 'internal detail';
  const body = response?.body;
  if (typeof body === 'string' && body.toLowerCase().includes('business')) return 'business signal';
  return 'None';
}

function mentionsAny(source: string, values: string[]) {
  const normalized = source.toLowerCase();
  return values.some((value) => normalized.includes(value));
}

function isUnexpectedStatus(responseCode?: number | null, displayStatus?: string) {
  if (!responseCode) return false;
  if (responseCode >= 500) return true;
  return Boolean(displayStatus && displayStatus.toLowerCase().includes('finding'));
}

function humanizeTestType(value: string) {
  return value.replace(/_/g, ' ');
}

function buildPostmanGuide(
  request: Record<string, unknown> | null | undefined,
  scenario: string,
  testType: string,
  linkedFindings: Finding[],
) {
  const primaryFinding = linkedFindings[0];
  const detailSteps = primaryFinding?.details?.stepsToReproducePostman?.filter(Boolean) ?? [];
  if (detailSteps.length > 0) {
    return compressPostmanSteps(detailSteps);
  }

  const reproduction = primaryFinding?.details?.reproductionRequest;
  const method =
    typeof reproduction?.method === 'string'
      ? reproduction.method
      : typeof request?.method === 'string'
        ? request.method
        : 'Use the original method';
  const url =
    typeof reproduction?.url === 'string'
      ? reproduction.url
      : typeof request?.url === 'string'
        ? request.url
        : 'the endpoint URL';
  const headersSource =
    reproduction?.headers && typeof reproduction.headers === 'object'
      ? reproduction.headers
      : request?.headers && typeof request.headers === 'object' && !Array.isArray(request.headers)
        ? (request.headers as Record<string, unknown>)
        : null;
  const body = reproduction?.body ?? request?.body;
  const headerChange = headersSource
    ? Object.entries(headersSource).find(([key, value]) => {
        const lower = key.toLowerCase();
        return (
          ['authorization', 'apikey', 'api-key', 'x-api-key', 'companycode', 'company-code', 'accept-language'].includes(lower) &&
          typeof value === 'string' &&
          value.length > 0
        );
      })
    : null;

  const scenarioSpecificGuide = scenarioSpecificPostmanGuide({
    scenario,
    testType,
    method,
    url,
    headersSource,
    body,
  });
  if (scenarioSpecificGuide) return scenarioSpecificGuide;

  if (testType === 'baseline') {
    return `Replay ${method} ${url} in Postman exactly as captured.`;
  }
  if (headerChange) {
    return `Send ${method} ${url}, then set ${headerChange[0]} to ${String(headerChange[1]).slice(0, 36)} in Headers and resend.`;
  }
  if (typeof body === 'string' && body.trim()) {
    return `Send ${method} ${url}, then apply the scenario body change in Postman before resending.`;
  }
  return `Open ${method} ${url} in Postman and recreate the ${scenario.toLowerCase()} variation.`;
}

function compressPostmanSteps(steps: string[]) {
  const cleaned = steps
    .map((step) => step.replace(/^Step\s*\d+[:.)-]?\s*/i, '').trim())
    .filter(Boolean);
  if (cleaned.length === 0) return 'Recreate the same scenario in Postman and resend the request.';
  return cleaned.slice(0, 3).join(' ');
}

function scenarioSpecificPostmanGuide({
  scenario,
  testType,
  method,
  url,
  headersSource,
  body,
}: {
  scenario: string;
  testType: string;
  method: string;
  url: string;
  headersSource: Record<string, unknown> | null;
  body: unknown;
}) {
  const normalizedScenario = scenario.toLowerCase();
  const authHeaderName = findHeaderName(headersSource, 'authorization') ?? 'Authorization';
  const authHeaderValue = headerValue(headersSource, authHeaderName);
  const parsedUrl = safeUrl(url);

  if (normalizedScenario === 'missing auth header') {
    return `Send ${method} ${url} in Postman after removing the ${authHeaderName} header.`;
  }
  if (normalizedScenario === 'empty bearer token') {
    return `Send ${method} ${url} with ${authHeaderName}: Bearer and no token value.`;
  }
  if (normalizedScenario === 'wrong authorization scheme') {
    return `Send ${method} ${url} with ${authHeaderName} changed from Bearer to Basic using the same token value.`;
  }
  if (normalizedScenario === 'malformed bearer token') {
    return `Send ${method} ${url} with ${authHeaderName}: Bearer invalid-token.`;
  }
  if (normalizedScenario === 'expired jwt token') {
    return `Send ${method} ${url} with an expired JWT in ${authHeaderName} by setting its exp claim to a past value.`;
  }
  if (normalizedScenario === 'jwt invalid signature') {
    return `Send ${method} ${url} with the same JWT payload but a broken signature in ${authHeaderName}.`;
  }
  if (normalizedScenario === 'jwt alg none') {
    return `Send ${method} ${url} with a JWT whose header uses alg none and an empty signature.`;
  }
  if (normalizedScenario.startsWith('jwt claim mismatch ')) {
    const claim = scenario.replace(/^JWT claim mismatch\s+/i, '').trim();
    return `Send ${method} ${url} with ${authHeaderName} containing a JWT where ${claim} is changed to another tenant or owner value.`;
  }
  if (normalizedScenario.startsWith('tamper ')) {
    const field = scenario.replace(/^Tamper\s+/i, '').trim();
    if (parsedUrl?.searchParams.has(field)) {
      return `Send ${method} ${url} after changing the ${field} query value to a different tenant or owner identifier.`;
    }
    if (findHeaderName(headersSource, field)) {
      return `Send ${method} ${url} after changing the ${field} header to another tenant or owner value.`;
    }
    if (body && typeof body === 'object') {
      return `Send ${method} ${url} after editing the ${field} field in the request body to a different tenant or owner value.`;
    }
    return `Send ${method} ${url} after tampering with ${field} to another tenant or owner value.`;
  }
  if (normalizedScenario.startsWith('missing required ')) {
    const target = scenario.replace(/^Missing required\s+/i, '').trim();
    return `Send ${method} ${url} after removing ${target} from the request before resending in Postman.`;
  }
  if (normalizedScenario.startsWith('wrong method ')) {
    const altMethod = scenario.replace(/^Wrong method\s+/i, '').trim().toUpperCase();
    return `Resend ${url} in Postman using ${altMethod} instead of ${method}.`;
  }
  if (normalizedScenario.startsWith('invalid ')) {
    const field = scenario.replace(/^Invalid\s+/i, '').trim();
    return `Send ${method} ${url} after replacing ${field} with an invalid value in Postman.`;
  }
  if (normalizedScenario === 'unsupported accept header') {
    return `Send ${method} ${url} with Accept set to an unsupported media type in Postman.`;
  }
  if (normalizedScenario.startsWith('injection probe ')) {
    const field = scenario.replace(/^Injection probe\s+/i, '').trim();
    return `Send ${method} ${url} after inserting the injection payload into ${field} in Postman.`;
  }
  if (normalizedScenario.startsWith('prompt injection probe ')) {
    const field = scenario.replace(/^Prompt injection probe\s+/i, '').trim();
    return `Send ${method} ${url} after placing the prompt injection text in ${field} and resend in Postman.`;
  }
  if (normalizedScenario.startsWith('business rule:')) {
    return `Replay ${method} ${url} in Postman and apply the business-rule input change described by this scenario before resending.`;
  }
  if (testType === 'performance_concurrency') {
    return `Open ${method} ${url} in Postman Runner and execute the same request concurrently for this probe.`;
  }
  if (testType === 'rate_limit') {
    return `Open ${method} ${url} in Postman Runner and send the same request rapidly in sequence to reproduce the rate-limit probe.`;
  }
  if (testType === 'performance_stability') {
    return `Replay ${method} ${url} several times in Postman and compare latency across repeated sends.`;
  }
  if (authHeaderValue && normalizedScenario.includes('jwt')) {
    return `Send ${method} ${url} with the JWT in ${authHeaderName} modified to match this scenario, then resend in Postman.`;
  }
  return null;
}

function findHeaderName(headers: Record<string, unknown> | null, name: string) {
  if (!headers) return null;
  const match = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase());
  return match ?? null;
}

function headerValue(headers: Record<string, unknown> | null, name: string) {
  if (!headers) return null;
  const match = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return match ? String(match[1]) : null;
}

function safeUrl(value: string) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function groupFindingsByScenario(findings: Finding[]): Map<string, Finding[]> {
  const groups = new Map<string, Finding[]>();
  for (const finding of findings) {
    const scenarios = [
      finding.details?.evidence?.testScenario,
      finding.scenario,
      ...((finding as Finding & { relatedScenarios?: string[] }).relatedScenarios ?? []),
    ].filter((scenario): scenario is string => Boolean(scenario));
    for (const scenario of scenarios) {
      const key = normalizeScenario(scenario);
      groups.set(key, [...(groups.get(key) ?? []), finding]);
    }
  }
  return groups;
}

function uniqueFindings(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((finding) => {
    const key = finding.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeScenario(value: string): string {
  return value.trim().toLowerCase();
}

function displayStatusForResult(status: string, linkedFindings: Finding[]): string {
  if (status === 'passed' && linkedFindings.length > 0) return 'completed_with_finding';
  return status;
}
