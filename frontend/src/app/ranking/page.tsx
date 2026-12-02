"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { AppShell } from "@/components/layout/AppShell";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface RankedCandidate {
  rank: number;
  name: string;
  chembl_id?: string;
  composite_score: number;
  potency_source: string;
  qed_score?: number;
  admet_score?: number;
  pchembl_value?: number;
  factor_contributions: {
    potency_or_dti: number;
    qed_druglikeness: number;
    admet_safety: number;
    target_validation: number;
  };
}

interface RankResp {
  total_candidates: number;
  ranked_candidates: RankedCandidate[];
}

export default function RankingPage() {
  const [wPotency, setWPotency] = useState(0.4);
  const [wQed, setWQed] = useState(0.25);
  const [wAdmet, setWAdmet] = useState(0.25);
  const [wVal, setWVal] = useState(0.1);

  const { data, isLoading, error } = useQuery({
    queryKey: ["candidate-rank", wPotency, wQed, wAdmet, wVal],
    queryFn: () =>
      apiFetch<RankResp>("/compounds/rank", {
        method: "POST",
        body: JSON.stringify({
          weights: {
            potency_or_dti: wPotency,
            qed_druglikeness: wQed,
            admet_safety: wAdmet,
            target_validation: wVal,
          },
        }),
      }),
  });

  const chartData =
    data?.ranked_candidates.slice(0, 10).map((c) => ({
      name: c.name,
      Potency: c.factor_contributions.potency_or_dti,
      QED: c.factor_contributions.qed_druglikeness,
      ADMET: c.factor_contributions.admet_safety,
      Validation: c.factor_contributions.target_validation,
    })) || [];

  return (
    <AppShell
      title="Multi-Criteria Candidate Ranking"
      subtitle="Transparent, weight-configurable candidate prioritization showing exact numeric contribution of every factor"
    >
      <Card>
        <CardHeader>
          <CardTitle>Configure Ranking Factor Weights</CardTitle>
          <CardDescription>Adjust weights to prioritize potency, drug-likeness, ADMET safety, or target validation</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-4 text-xs">
          {[
            ["Potency / DTI Weight", wPotency, setWPotency],
            ["QED Drug-Likeness", wQed, setWQed],
            ["ADMET Safety", wAdmet, setWAdmet],
            ["Target Validation", wVal, setWVal],
          ].map(([label, val, setter]) => (
            <div key={String(label)}>
              <div className="flex justify-between font-medium">
                <span>{String(label)}</span>
                <span>{Number(val).toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={Number(val)}
                onChange={(e) => (setter as (v: number) => void)(Number(e.target.value))}
                className="mt-1.5 w-full accent-teal-700"
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data || data.ranked_candidates.length === 0}>
        {data && (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Top 10 Candidate Factor Attribution</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 16, left: -8, bottom: 28 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="name"
                        interval={0}
                        angle={-25}
                        textAnchor="end"
                        height={64}
                        tick={{ fontSize: 11 }}
                      />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend verticalAlign="top" height={32} />
                      <Bar dataKey="Potency" stackId="a" fill="#0f766e" />
                      <Bar dataKey="QED" stackId="a" fill="#3730a3" />
                      <Bar dataKey="ADMET" stackId="a" fill="#059669" />
                      <Bar dataKey="Validation" stackId="a" fill="#d97706" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Ranked Candidate Table</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 whitespace-nowrap">
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 pr-3">Candidate</th>
                      <th className="py-2 pr-3">Composite</th>
                      <th className="py-2 pr-3">Potency Contrib</th>
                      <th className="py-2 pr-3">QED Contrib</th>
                      <th className="py-2 pr-3">ADMET Contrib</th>
                      <th className="py-2">Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.ranked_candidates.map((c) => (
                      <tr key={`${c.rank}-${c.name}`} className="border-b border-slate-100">
                        <td className="py-2 pr-3 font-bold">#{c.rank}</td>
                        <td className="py-2 pr-3 font-semibold">{c.name} <span className="font-mono text-slate-400">{c.chembl_id}</span></td>
                        <td className="py-2 pr-3"><Badge variant="teal">{c.composite_score.toFixed(3)}</Badge></td>
                        <td className="py-2 pr-3">{c.factor_contributions.potency_or_dti.toFixed(3)}</td>
                        <td className="py-2 pr-3">{c.factor_contributions.qed_druglikeness.toFixed(3)}</td>
                        <td className="py-2 pr-3">{c.factor_contributions.admet_safety.toFixed(3)}</td>
                        <td className="py-2">{c.potency_source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
