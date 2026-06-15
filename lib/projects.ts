import type {
  CandidateProfile,
  CandidateStatus,
  ExtractedCriteria,
  RecommendedAction,
} from "@/lib/candidates";
import {
  normalizeSourcingMode,
  type SourcingMode,
} from "@/lib/sourcing-modes";

const STORAGE_KEY = "resumex-sourcing-projects";

export interface SourcingSearch {
  query: string;
  sourceType: string;
  section?: string;
  searchLabel?: string;
}

export interface ProjectFilters {
  minScore: number;
  actionFilter: RecommendedAction | "All";
  statusFilter: CandidateStatus | "All";
}

export interface SavedProject {
  project_id: string;
  project_name: string;
  job_description: string;
  sourcing_mode?: SourcingMode;
  extracted_criteria: ExtractedCriteria | null;
  generated_searches: SourcingSearch[];
  candidate_results: CandidateProfile[];
  filters: ProjectFilters;
  created_at: string;
  updated_at: string;
}

export function generateProjectId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `project-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function getAllProjects(): SavedProject[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedProject[];
    if (!Array.isArray(parsed)) return [];

    const migrated = parsed.map((project) => ({
      ...project,
      sourcing_mode: normalizeSourcingMode(project.sourcing_mode),
    }));

    const needsPersist = parsed.some(
      (project, index) => project.sourcing_mode !== migrated[index]?.sourcing_mode,
    );
    if (needsPersist) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    }

    return migrated.sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    );
  } catch {
    return [];
  }
}

export function saveProject(project: SavedProject): void {
  const normalizedProject: SavedProject = {
    ...project,
    sourcing_mode: normalizeSourcingMode(project.sourcing_mode),
  };
  const projects = getAllProjects();
  const index = projects.findIndex(
    (p) => p.project_id === normalizedProject.project_id,
  );

  if (index >= 0) {
    projects[index] = normalizedProject;
  } else {
    projects.unshift(normalizedProject);
  }

  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

export function deleteProject(projectId: string): void {
  const projects = getAllProjects().filter((p) => p.project_id !== projectId);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}

export function formatProjectDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}
