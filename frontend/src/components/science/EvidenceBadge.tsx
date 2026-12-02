import React from "react";
import { Badge } from "@/components/ui/primitives";
import type { EvidenceCategory } from "@/lib/types";
import { Beaker, BookOpen, Cpu, HelpCircle, Sparkles } from "lucide-react";

const CATEGORY_MAP: Record<
  EvidenceCategory,
  { label: string; variant: "emerald" | "indigo" | "amber" | "teal" | "rose"; icon: React.ReactNode }
> = {
  experimental_evidence: {
    label: "Experimental Evidence",
    variant: "emerald",
    icon: <Beaker className="h-3 w-3" />,
  },
  literature_supported: {
    label: "Literature Supported",
    variant: "indigo",
    icon: <BookOpen className="h-3 w-3" />,
  },
  computational_prediction: {
    label: "Computational Prediction",
    variant: "amber",
    icon: <Cpu className="h-3 w-3" />,
  },
  ai_hypothesis: {
    label: "AI Hypothesis",
    variant: "teal",
    icon: <Sparkles className="h-3 w-3" />,
  },
  insufficient_evidence: {
    label: "Insufficient Evidence",
    variant: "rose",
    icon: <HelpCircle className="h-3 w-3" />,
  },
};

export function EvidenceBadge({ category }: { category: string }) {
  const cfg = CATEGORY_MAP[category as EvidenceCategory] || {
    label: category.replace(/_/g, " "),
    variant: "neutral" as const,
    icon: null,
  };
  return (
    <Badge variant={cfg.variant}>
      {cfg.icon}
      {cfg.label}
    </Badge>
  );
}
