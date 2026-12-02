export interface NavItem {
  label: string;
  href: string;
  group: string;
  badge?: string;
}

export const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Overview & Demo",
    items: [
      { label: "Main Dashboard", href: "/dashboard", group: "Overview & Demo" },
      { label: "Presentation Mode", href: "/demo", group: "Overview & Demo", badge: "Rubric" },
    ],
  },
  {
    title: "Biology & Targets",
    items: [
      { label: "Disease Intelligence", href: "/diseases", group: "Biology & Targets" },
      { label: "Unfamiliar Disease", href: "/unfamiliar-disease", group: "Biology & Targets" },
      { label: "Pathophysiology", href: "/pathophysiology", group: "Biology & Targets" },
      { label: "Biochemistry & Pathways", href: "/pathways", group: "Biology & Targets" },
      { label: "Target Discovery", href: "/targets", group: "Biology & Targets" },
      { label: "Target Validation", href: "/target-validation", group: "Biology & Targets" },
      { label: "Pharmacology", href: "/pharmacology", group: "Biology & Targets" },
    ],
  },
  {
    title: "Chemistry & ML",
    items: [
      { label: "Medicinal Chemistry", href: "/medicinal-chemistry", group: "Chemistry & ML" },
      { label: "Molecular Intelligence", href: "/molecules", group: "Chemistry & ML" },
      { label: "Virtual Screening", href: "/virtual-screening", group: "Chemistry & ML" },
      { label: "Drug–Target Prediction", href: "/dti-prediction", group: "Chemistry & ML" },
      { label: "Molecular Optimisation", href: "/optimisation", group: "Chemistry & ML" },
      { label: "ADMET & Toxicity", href: "/admet", group: "Chemistry & ML" },
      { label: "Candidate Ranking", href: "/ranking", group: "Chemistry & ML" },
      { label: "ML Model Evaluation", href: "/ml-evaluation", group: "Chemistry & ML" },
    ],
  },
  {
    title: "Knowledge & Provenance",
    items: [
      { label: "Knowledge Graph", href: "/knowledge-graph", group: "Knowledge & Provenance" },
      { label: "Historical TB Eval", href: "/historical-tb", group: "Knowledge & Provenance", badge: "≤1999" },
      { label: "Research Reports", href: "/reports", group: "Knowledge & Provenance" },
      { label: "Datasets & Sources", href: "/sources", group: "Knowledge & Provenance" },
    ],
  },
  {
    title: "Account & Governance",
    items: [
      { label: "Researcher Profile", href: "/auth", group: "Account & Governance" },
      { label: "Settings & Audit Logs", href: "/settings", group: "Account & Governance" },
    ],
  },
];
