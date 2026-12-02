import React from "react";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";

export function DashboardStatCard({
  label,
  value,
  subtext,
  icon,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
}) {
  return (
    <Card className="border-slate-200/90">
      <CardContent className="flex items-center justify-between gap-3 pt-5">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            {value}
          </p>
          {subtext && <p className="mt-0.5 truncate text-[11px] text-slate-500">{subtext}</p>}
        </div>
        <div className="shrink-0 rounded-xl bg-slate-100 p-2.5 text-sky-700">{icon}</div>
      </CardContent>
    </Card>
  );
}

export function SystemHealthCard({
  title,
  status,
  metric,
  detail,
}: {
  title: string;
  status: string;
  metric: string;
  detail?: string;
}) {
  const variant =
    status === "healthy" || status === "operational" || status === "connected"
      ? "emerald"
      : status === "degraded"
      ? "amber"
      : "rose";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">{title}</span>
        <Badge variant={variant}>{status}</Badge>
      </div>
      <p className="mt-2 text-lg font-bold text-slate-900">{metric}</p>
      {detail && <p className="mt-0.5 text-[11px] text-slate-500">{detail}</p>}
    </div>
  );
}

export function ActivityTimeline({
  items,
}: {
  items: Array<{
    id: number;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    status_code: number;
    actor: string;
    timestamp: string;
  }>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Live Administrative &amp; Security Activity Feed</CardTitle>
        <CardDescription>Real-time audited platform operations, registrations, model changes, and API events</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {items.length === 0 ? (
          <p className="text-xs text-slate-500">No audited activity recorded yet.</p>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-900">
                  {item.action.replace(/_/g, " ")}{" "}
                  <span className="font-mono font-normal text-slate-500">
                    ({item.resource_type}
                    {item.resource_id ? ` #${item.resource_id}` : ""})
                  </span>
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  Actor: {item.actor} · {new Date(item.timestamp).toLocaleString()}
                </p>
              </div>
              <Badge variant={item.status_code < 400 ? "emerald" : "rose"}>
                HTTP {item.status_code}
              </Badge>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
