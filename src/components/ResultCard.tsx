import { ChevronDown, FunctionSquare } from "lucide-react";
import type { ScopeResult } from "../types";

export default function ResultCard({ result }: { result: ScopeResult }) {
  return (
    <article className="card result-card">
      <header className="result-heading">
        <div>
          <h2>{result.title}</h2>
          <p>{result.summary}</p>
        </div>
        {result.status && (
          <span className={`badge ${result.statusTone === "caution" ? "badge-yellow" : "badge-green"}`}>
            {result.status}
          </span>
        )}
      </header>
      <div className={`result-values ${result.values.length > 4 ? "result-values-many" : ""}`}>
        {result.values.length === 0 ? (
          <p className="muted result-empty">No results yet. Add the required values and calculate again.</p>
        ) : result.values.map(({ label, value }) => (
          <div className="result-value" key={`${result.id}-${label}`}>
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <details className="computation">
        <summary>
          <span><FunctionSquare size={17} aria-hidden="true" /> Show computation</span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        <ol>
          {result.breakdown.map((line, index) => <li key={`${result.id}-step-${index}`}>{line}</li>)}
        </ol>
      </details>
    </article>
  );
}
