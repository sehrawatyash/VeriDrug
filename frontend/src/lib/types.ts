export type EvidenceCategory =
  | "experimental_evidence"
  | "literature_supported"
  | "computational_prediction"
  | "ai_hypothesis"
  | "insufficient_evidence";

export interface User {
  id: number;
  email: string;
  full_name: string;
  organization: string;
  role: "super_admin" | "admin" | "researcher" | "scientist" | "viewer";
  is_active: boolean;
  research_focus?: string | null;
  created_at: string;
}

export interface ResearchProject {
  id: number;
  owner_id?: number | null;
  disease_id?: number | null;
  title: string;
  research_question: string;
  description?: string | null;
  status: string;
  current_stage: string;
  workflow_state: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface DashboardSummary {
  counts: Record<string, number>;
  recent_projects: Array<{
    id: number;
    title: string;
    disease_id?: number | null;
    status: string;
    current_stage: string;
    workflow_state: Record<string, string>;
    updated_at: string;
  }>;
  recent_predictions: Array<{
    id: number;
    smiles: string;
    target_name: string;
    protein_uniprot_id?: string | null;
    raw_score: number;
    calibrated_probability?: number | null;
    predicted_pchembl?: number | null;
    decision_label: string;
    applicability_domain_similarity: number;
    created_at: string;
  }>;
  model_summaries: Array<{
    model_id: number;
    name: string;
    model_type: string;
    version: string;
    task_type: string;
    split_strategy: string;
    dataset_size: number;
    metrics: Record<string, unknown>;
    evaluated_at: string;
  }>;
  evidence_breakdown: Record<string, number>;
  latest_historical_eval?: {
    cutoff_date: string;
    factual_coverage: number;
    evidence_retrieval_rate: number;
    excluded_post_cutoff_count: number;
    post_cutoff_leakage_detected: boolean;
  } | null;
  research_disclaimer: string;
}
