import { ExternalLink } from "@/types/database";

export function MetadataBlock({
  description,
  links,
}: {
  description?: string;
  links?: ExternalLink[];
}) {
  if (!description && (!links || links.length === 0)) return null;

  return (
    <div className="my-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
      {description && <p className="whitespace-pre-wrap leading-relaxed">{description}</p>}
      {links && links.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {links.map((link, idx) => (
            <a
              key={idx}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded bg-white px-2.5 py-1 text-xs font-medium text-blue-600 shadow-sm ring-1 ring-slate-200 hover:bg-blue-50"
            >
              {link.label} ↗
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
