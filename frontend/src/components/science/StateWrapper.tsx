import React from "react";
import { AlertCircle, Database, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/primitives";

interface StateWrapperProps {
  isLoading: boolean;
  error?: Error | string | null;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: React.ReactNode;
}

export function StateWrapper({
  isLoading,
  error,
  isEmpty = false,
  emptyTitle = "No scientific records available",
  emptyDescription = "Query an external database, adjust filters, or seed curated records to view results.",
  children,
}: StateWrapperProps) {
  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 py-10 text-sm text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-teal-700" />
          <span>Loading verified scientific records and model state...</span>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    const msg = typeof error === "string" ? error : error.message;
    return (
      <Card className="border-rose-200 bg-rose-50/50">
        <CardContent className="flex items-start gap-3 py-6">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
          <div>
            <p className="text-sm font-semibold text-rose-900">Data Retrieval Error</p>
            <p className="mt-1 text-xs text-rose-700">{msg}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (isEmpty) {
    return (
      <Card className="border-dashed border-slate-300 bg-slate-50/70">
        <CardContent className="flex flex-col items-center justify-center py-10 text-center">
          <Database className="h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-800">{emptyTitle}</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">{emptyDescription}</p>
        </CardContent>
      </Card>
    );
  }

  return <>{children}</>;
}
