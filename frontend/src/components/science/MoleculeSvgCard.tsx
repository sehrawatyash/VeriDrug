import React from "react";

export function MoleculeSvg({
  svg,
  alt = "2D Molecular Structure",
  className = "",
}: {
  svg?: string;
  alt?: string;
  className?: string;
}) {
  if (!svg) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
        {alt}
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={alt}
      className={`overflow-hidden rounded-lg border border-slate-200 bg-white p-2 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
