"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Expand, Search, ZoomIn, ZoomOut } from "lucide-react";

import { AppShell } from "@/components/layout/AppShell";
import { EvidenceBadge } from "@/components/science/EvidenceBadge";
import { StateWrapper } from "@/components/science/StateWrapper";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Select } from "@/components/ui/primitives";
import { apiFetch } from "@/lib/api";

interface GraphNode {
  id: string;
  node_type: string;
  node_key: string;
  label: string;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
  evidence_category: string;
  is_experimental: boolean;
  confidence_note: string;
  source_ref: string;
  stable_identifier: string;
}

interface GraphResp {
  total_nodes: number;
  total_edges: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const LAYER_ORDER: Record<string, number> = {
  disease: 0,
  pathway: 1,
  gene: 2,
  protein: 3,
  target: 4,
  compound: 5,
  drug: 6,
};

const NODE_COLORS: Record<string, { fill: string; stroke: string; text: string }> = {
  disease: { fill: "#ffe4e6", stroke: "#be123c", text: "#881337" },
  pathway: { fill: "#e0e7ff", stroke: "#3730a3", text: "#1e1b4b" },
  gene: { fill: "#fef3c7", stroke: "#b45309", text: "#78350f" },
  protein: { fill: "#ccfbf1", stroke: "#0f766e", text: "#134e4a" },
  target: { fill: "#d1fae5", stroke: "#047857", text: "#064e3b" },
  compound: { fill: "#e0f2fe", stroke: "#0369a1", text: "#0c4a6e" },
  drug: { fill: "#f3e8ff", stroke: "#7e22ce", text: "#581c87" },
};

export default function KnowledgeGraphPage() {
  const [q, setQ] = useState("");
  const [nodeType, setNodeType] = useState("");
  const [evFilter, setEvFilter] = useState("all");
  const [zoom, setZoom] = useState(1);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<GraphEdge | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["knowledge-graph", q, nodeType, evFilter, focusKey],
    queryFn: () =>
      focusKey
        ? apiFetch<GraphResp>(`/graph/expand?node_key=${encodeURIComponent(focusKey)}`)
        : apiFetch<GraphResp>(
            `/graph/query?q=${encodeURIComponent(q)}&node_type=${encodeURIComponent(nodeType)}&evidence_filter=${encodeURIComponent(evFilter)}`
          ),
  });

  const positioned = useMemo(() => {
    if (!data) return { coords: {} as Record<string, { x: number; y: number }>, width: 1280, height: 640 };
    const buckets: Record<number, GraphNode[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    for (const n of data.nodes) {
      const col = LAYER_ORDER[n.node_type] ?? 3;
      buckets[col].push(n);
    }
    const maxRows = Math.max(1, ...Object.values(buckets).map((b) => b.length));
    const width = 1280;
    const height = Math.max(580, maxRows * 60 + 90);
    const coords: Record<string, { x: number; y: number }> = {};
    for (const [colStr, arr] of Object.entries(buckets)) {
      const col = Number(colStr);
      const x = 95 + col * 180;
      const step = height / Math.max(1, arr.length + 1);
      arr.forEach((node, idx) => {
        coords[node.id] = { x, y: (idx + 1) * step };
      });
    }
    return { coords, width, height };
  }, [data]);

  return (
    <AppShell
      title="Interactive Scientific Knowledge Graph"
      subtitle="Trace Disease → Pathway/Gene → Protein → Target → Compound → Drug relationships with strict edge provenance"
      actions={
        focusKey && (
          <Button size="sm" variant="outline" onClick={() => setFocusKey(null)}>
            Reset Full Graph
          </Button>
        )
      }
    >
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 pt-5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search node label, ChEMBL ID, UniProt ID, or relation..."
              value={q}
              onChange={(e) => {
                setFocusKey(null);
                setQ(e.target.value);
              }}
            />
          </div>
          <Select className="w-44" value={nodeType} onChange={(e) => setNodeType(e.target.value)}>
            <option value="">All Node Types</option>
            <option value="disease">Disease</option>
            <option value="pathway">Pathway</option>
            <option value="gene">Gene</option>
            <option value="protein">Protein</option>
            <option value="target">Target</option>
            <option value="compound">Compound</option>
            <option value="drug">Drug</option>
          </Select>
          <Select className="w-48" value={evFilter} onChange={(e) => setEvFilter(e.target.value)}>
            <option value="all">All Evidence Categories</option>
            <option value="experimental">Experimental Only</option>
            <option value="literature">Literature Supported</option>
            <option value="computational">Computational Predictions</option>
          </Select>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))}>
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.min(1.6, z + 0.15))}>
              <ZoomIn className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <StateWrapper isLoading={isLoading} error={error as Error | null} isEmpty={!data || data.nodes.length === 0}>
        {data && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2 overflow-hidden">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>
                      Biomedical Graph ({data.total_nodes} nodes · {data.total_edges} edges)
                    </CardTitle>
                    <CardDescription>
                      Solid lines = experimental/literature support · Dashed amber lines = computational predictions
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {Object.entries(NODE_COLORS).map(([t, c]) => (
                      <span
                        key={t}
                        className="rounded-full border px-2 py-0.5 font-medium capitalize"
                        style={{ backgroundColor: c.fill, borderColor: c.stroke, color: c.text }}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="overflow-auto bg-slate-50/70 p-2">
                <svg
                  width={positioned.width * zoom}
                  height={positioned.height * zoom}
                  viewBox={`0 0 ${positioned.width} ${positioned.height}`}
                  className="mx-auto block rounded-lg bg-white"
                >
                  {data.edges.map((ed) => {
                    const p1 = positioned.coords[ed.source];
                    const p2 = positioned.coords[ed.target];
                    if (!p1 || !p2) return null;
                    const isPred = ed.evidence_category === "computational_prediction";
                    const strokeColor = isPred ? "#d97706" : ed.is_experimental ? "#0f766e" : "#4f46e5";
                    return (
                      <g
                        key={ed.id}
                        className="cursor-pointer"
                        onClick={() => {
                          setSelectedEdge(ed);
                          setSelectedNode(null);
                        }}
                      >
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke={strokeColor}
                          strokeWidth={selectedEdge?.id === ed.id ? 3 : 1.5}
                          strokeDasharray={isPred ? "5,4" : undefined}
                          strokeOpacity={0.75}
                        />
                      </g>
                    );
                  })}

                  {data.nodes.map((node) => {
                    const pos = positioned.coords[node.id];
                    if (!pos) return null;
                    const col = NODE_COLORS[node.node_type] || NODE_COLORS.target;
                    const isSel = selectedNode?.id === node.id;
                    return (
                      <g
                        key={node.id}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        className="cursor-pointer"
                        onClick={() => {
                          setSelectedNode(node);
                          setSelectedEdge(null);
                        }}
                      >
                        <rect
                          x={-72}
                          y={-17}
                          width={144}
                          height={34}
                          rx={8}
                          fill={col.fill}
                          stroke={isSel ? "#0f172a" : col.stroke}
                          strokeWidth={isSel ? 2.5 : 1.5}
                        />
                        <title>{node.label}</title>
                        <text
                          textAnchor="middle"
                          dy="4"
                          fontSize="10"
                          fontWeight="600"
                          fill={col.text}
                        >
                          {node.label.length > 18 ? `${node.label.slice(0, 16)}…` : node.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Node & Edge Evidence Inspector</CardTitle>
                <CardDescription>Click any node or connecting edge in the graph</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {selectedNode ? (
                  <div className="space-y-3">
                    <Badge variant="indigo" className="capitalize">{selectedNode.node_type}</Badge>
                    <p className="text-sm font-semibold text-slate-900">{selectedNode.label}</p>
                    <p className="font-mono text-[11px] text-slate-500">Identifier: {selectedNode.node_key}</p>
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() => setFocusKey(selectedNode.node_key)}
                    >
                      <Expand className="h-4 w-4" />
                      Expand Connected Subgraph
                    </Button>
                  </div>
                ) : selectedEdge ? (
                  <div className="space-y-3">
                    <EvidenceBadge category={selectedEdge.evidence_category} />
                    <p className="font-semibold text-slate-900">{selectedEdge.relation_type}</p>
                    <p className="text-slate-600">{selectedEdge.confidence_note}</p>
                    <p className="text-slate-500">
                      <strong>Source:</strong> {selectedEdge.source_ref} ({selectedEdge.stable_identifier})
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-500">
                    Select a node to expand relationships or click an edge to verify its source database and evidence classification.
                  </p>
                )}

                <div className="border-t border-slate-200 pt-3">
                  <p className="font-semibold text-slate-800 mb-2">Visible Edges ({data.edges.slice(0, 8).length})</p>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {data.edges.slice(0, 15).map((ed) => (
                      <button
                        key={ed.id}
                        onClick={() => {
                          setSelectedEdge(ed);
                          setSelectedNode(null);
                        }}
                        className="w-full rounded border border-slate-200 p-2 text-left hover:bg-slate-50"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="min-w-0 truncate font-semibold text-slate-800">{ed.relation_type}</span>
                          <EvidenceBadge category={ed.evidence_category} />
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-500">
                          {ed.source.split(":")[1]} → {ed.target.split(":")[1]} ({ed.source_ref})
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </StateWrapper>
    </AppShell>
  );
}
