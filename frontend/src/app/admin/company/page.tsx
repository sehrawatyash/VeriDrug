"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, RefreshCw, Save, ShieldAlert } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
} from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface CompanyProfile {
  id: number;
  company_name: string;
  tagline: string;
  description: string;
  mission: string;
  vision: string;
  industry: string;
  website?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  registered_address?: string | null;
  departments: Array<{ name: string; head?: string; focus?: string }>;
  subscription_tier: string;
  usage_limits: Record<string, unknown>;
  software_version: string;
  release_history: Array<{ version: string; date?: string; summary?: string }>;
  updated_at: string;
}

export default function AdminCompanyPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    company_name: "",
    tagline: "",
    description: "",
    mission: "",
    vision: "",
    industry: "",
    website: "",
    contact_email: "",
    contact_phone: "",
    registered_address: "",
    subscription_tier: "",
  });
  const [banner, setBanner] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery<CompanyProfile>({
    queryKey: ["admin-center-company"],
    queryFn: () => apiFetch<CompanyProfile>("/admin-center/company"),
  });

  useEffect(() => {
    if (!data) return;
    setForm({
      company_name: data.company_name ?? "",
      tagline: data.tagline ?? "",
      description: data.description ?? "",
      mission: data.mission ?? "",
      vision: data.vision ?? "",
      industry: data.industry ?? "",
      website: data.website ?? "",
      contact_email: data.contact_email ?? "",
      contact_phone: data.contact_phone ?? "",
      registered_address: data.registered_address ?? "",
      subscription_tier: data.subscription_tier ?? "",
    });
  }, [data]);

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch<{ status: string; updated_at: string }>("/admin-center/company", {
        method: "PATCH",
        body: JSON.stringify({
          company_name: form.company_name,
          tagline: form.tagline,
          description: form.description,
          mission: form.mission,
          vision: form.vision,
          industry: form.industry,
          website: form.website || null,
          contact_email: form.contact_email || null,
          contact_phone: form.contact_phone || null,
          registered_address: form.registered_address || null,
          subscription_tier: form.subscription_tier,
        }),
      }),
    onSuccess: (res) => {
      setBanner({
        kind: "ok",
        text: `Company profile saved (${new Date(res.updated_at).toLocaleString()}).`,
      });
      qc.invalidateQueries({ queryKey: ["admin-center-company"] });
    },
    onError: (err: Error) => setBanner({ kind: "err", text: err.message }),
  });

  return (
    <AdminShell
      title="Company Management & Platform Metadata"
      subtitle="Configure VeriDrug AI organization profile, departments, subscription limits, and software release ledger"
      actions={
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Reload
        </Button>
      }
    >
      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data}>
        {data && (
          <div className="space-y-6">
            {banner && (
              <div
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
                  banner.kind === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-200 bg-rose-50 text-rose-900"
                }`}
              >
                <span>{banner.text}</span>
                <button type="button" onClick={() => setBanner(null)} className="font-semibold underline">
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Unconfigured legal/contact fields (such as external address, phone, or website) are intentionally left
                empty until entered by an administrator rather than fabricating corporate details.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-teal-700" />
                    Organization Identity &amp; Profile
                  </CardTitle>
                  <CardDescription>
                    Last modified: {new Date(data.updated_at).toLocaleString()} · Platform v{data.software_version}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveMut.mutate();
                    }}
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                  >
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Company Name</label>
                      <Input
                        value={form.company_name}
                        onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Industry Sector</label>
                      <Input
                        value={form.industry}
                        onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Tagline</label>
                      <Input
                        value={form.tagline}
                        onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
                      <Textarea
                        value={form.description}
                        onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Mission</label>
                      <Textarea
                        value={form.mission}
                        onChange={(e) => setForm((f) => ({ ...f, mission: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Vision</label>
                      <Textarea
                        value={form.vision}
                        onChange={(e) => setForm((f) => ({ ...f, vision: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Website (Not configured)</label>
                      <Input
                        value={form.website}
                        onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                        placeholder="Not configured"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Contact Email</label>
                      <Input
                        value={form.contact_email}
                        onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))}
                        placeholder="Not configured"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Contact Phone</label>
                      <Input
                        value={form.contact_phone}
                        onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
                        placeholder="Not configured"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Registered Address</label>
                      <Input
                        value={form.registered_address}
                        onChange={(e) => setForm((f) => ({ ...f, registered_address: e.target.value }))}
                        placeholder="Not configured"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Subscription Tier</label>
                      <Input
                        value={form.subscription_tier}
                        onChange={(e) => setForm((f) => ({ ...f, subscription_tier: e.target.value }))}
                      />
                    </div>
                    <div className="flex items-end justify-end">
                      <Button type="submit" disabled={saveMut.isPending}>
                        <Save className="h-3.5 w-3.5" />
                        {saveMut.isPending ? "Saving..." : "Save Organization Profile"}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <div className="space-y-5 lg:col-span-5">
                <Card>
                  <CardHeader>
                    <CardTitle>Departments &amp; Usage Quotas</CardTitle>
                    <CardDescription>Configured research units and tenant capacity bounds</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="space-y-2">
                      {(data.departments ?? []).map((dept, i) => (
                        <div key={i} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                          <p className="font-semibold text-slate-900">{dept.name}</p>
                          <p className="text-[11px] text-slate-600">
                            {dept.focus || "General research"} {dept.head ? `· Lead: ${dept.head}` : ""}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div>
                      <p className="mb-1.5 font-semibold text-slate-800">Usage Quotas &amp; Subscription Tier</p>
                      <Badge variant="teal" className="mb-2">
                        {data.subscription_tier}
                      </Badge>
                      <pre className="rounded-lg bg-slate-950 p-3 text-[11px] text-emerald-300">
                        {JSON.stringify(data.usage_limits, null, 2)}
                      </pre>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Software Release History</CardTitle>
                    <CardDescription>Audited platform version ledger</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    {(data.release_history ?? []).map((rel, i) => (
                      <div key={i} className="rounded-lg border border-slate-200 bg-white p-3">
                        <div className="flex justify-between font-semibold text-slate-900">
                          <span className="font-mono">v{rel.version}</span>
                          <span className="text-slate-500">{rel.date || "Active"}</span>
                        </div>
                        {rel.summary && <p className="mt-1 text-slate-600">{rel.summary}</p>}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        )}
      </StateWrapper>
    </AdminShell>
  );
}
