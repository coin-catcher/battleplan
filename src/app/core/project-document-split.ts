import type { ChatArtifact, ChatMessage, PendingChange, Project, ProjectAgent } from './models';

export interface ProjectDocumentLike {
  project: Project;
  messages?: ChatMessage[];
  artifacts?: ChatArtifact[];
  pending_changes?: PendingChange[];
  agents?: ProjectAgent[];
  agent_usage_ledger?: Record<string, import('./models').AgentUsageLedger>;
  ui?: import('./project-ui-state').ProjectWorkspaceUiState;
}

export const PROJECT_SECRETS_FILE = 'project.secrets.json';
export const PROJECT_PUBLIC_FILE = 'project.json';

export interface ProjectSecretsDocument {
  github_pat?: string;
  cursor_chat_link?: string;
  agents?: Array<Pick<ProjectAgent, 'agent_id' | 'api_key' | 'admin_api_key'>>;
}

export function extractProjectSecrets(doc: ProjectDocumentLike): ProjectSecretsDocument {
  const project = doc.project;
  const secrets: ProjectSecretsDocument = {};
  if (project.github_pat?.trim()) secrets.github_pat = project.github_pat.trim();
  if (project.cursor_chat_link?.trim()) secrets.cursor_chat_link = project.cursor_chat_link.trim();
  const agents = (doc.agents ?? [])
    .filter((a) => a.api_key?.trim() || a.admin_api_key?.trim())
    .map((a) => ({
      agent_id: a.agent_id,
      ...(a.api_key?.trim() ? { api_key: a.api_key.trim() } : {}),
      ...(a.admin_api_key?.trim() ? { admin_api_key: a.admin_api_key.trim() } : {}),
    }));
  if (agents.length) secrets.agents = agents;
  return secrets;
}

export function stripSecretsFromProjectDocument(doc: ProjectDocumentLike): ProjectDocumentLike {
  const project: Project = { ...doc.project };
  delete project.github_pat;
  if (secretsRedactCursorLink(project)) {
    project.cursor_chat_link = '';
  }
  const agents = (doc.agents ?? []).map((agent) => {
    const next = { ...agent };
    delete next.api_key;
    delete next.admin_api_key;
    return next;
  });
  return { ...doc, project, agents };
}

function secretsRedactCursorLink(project: Project): boolean {
  return Boolean(project.cursor_chat_link?.trim());
}

export function applyProjectSecrets(doc: ProjectDocumentLike, secrets: ProjectSecretsDocument | null): ProjectDocumentLike {
  if (!secrets) return doc;
  const project: Project = { ...doc.project };
  if (secrets.github_pat) project.github_pat = secrets.github_pat;
  if (secrets.cursor_chat_link) project.cursor_chat_link = secrets.cursor_chat_link;
  const agents = [...(doc.agents ?? [])];
  for (const row of secrets.agents ?? []) {
    const index = agents.findIndex((a) => a.agent_id === row.agent_id);
    if (index === -1) continue;
    agents[index] = {
      ...agents[index],
      ...(row.api_key ? { api_key: row.api_key } : {}),
      ...(row.admin_api_key ? { admin_api_key: row.admin_api_key } : {}),
    };
  }
  return { ...doc, project, agents };
}

export function publicProjectDocumentForGit(doc: ProjectDocumentLike): ProjectDocumentLike {
  return stripSecretsFromProjectDocument(doc);
}