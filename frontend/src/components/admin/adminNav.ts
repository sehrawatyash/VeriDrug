export interface AdminNavItem {
  key: string;
  label: string;
  href: string;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { key: "overview", label: "Overview", href: "/admin" },
  { key: "architecture", label: "Software Architecture", href: "/admin/architecture" },
  { key: "ml_ops", label: "AI & ML Operations", href: "/admin/ml-ops" },
  { key: "data", label: "Data Management", href: "/admin/data" },
  { key: "models", label: "Model Registry", href: "/admin/models" },
  { key: "training", label: "Training & Experiments", href: "/admin/training" },
  { key: "pipeline", label: "Drug Discovery Pipeline", href: "/admin/pipeline" },
  { key: "sources", label: "Research & Scientific Sources", href: "/admin/sources" },
  { key: "apis", label: "API & Integrations", href: "/admin/apis" },
  { key: "users", label: "Users & Permissions", href: "/admin/users" },
  { key: "company", label: "Company Management", href: "/admin/company" },
  { key: "security", label: "Security & Audit Logs", href: "/admin/security" },
  { key: "monitoring", label: "System Monitoring", href: "/admin/monitoring" },
  { key: "reports", label: "Reports & Analytics", href: "/admin/reports" },
  { key: "settings", label: "Settings", href: "/admin/settings" },
];
