import React from "react";
import { REPO_URL, ago, canDeploy, duration } from "../lib.js";
import { Badge } from "./ui.jsx";

function outcome({ status, conclusion }) {
  if (status !== "completed") return ["amber", "Running"];
  if (conclusion === "success") return ["green", "Passed"];
  if (conclusion === "cancelled") return ["grey", "Cancelled"];
  return ["red", "Failed"];
}

export default function Runs({ data, version, limit = 8, onDeploy }) {
  const { runs, error } = data;
  if (!runs) return <p className="empty">{error || "Loading pipeline runs…"}</p>;
  if (!runs.length) return <p className="empty">No pipeline runs on main yet.</p>;

  return (
    <ul className="runs">
      {runs.slice(0, limit).map((run) => {
        const [tone, label] = outcome(run);
        return (
          <li key={run.id}>
            <Badge tone={tone}>{label}</Badge>
            <div className="run-main">
              <a href={run.html_url} target="_blank" rel="noreferrer">{run.display_title}</a>
              <p>
                #{run.run_number} · <a href={`${REPO_URL}/commit/${run.head_sha}`} target="_blank" rel="noreferrer">
                  <code>{run.head_sha.slice(0, 7)}</code></a> · {ago(run.run_started_at)}
              </p>
            </div>
            {run.head_sha === version && <span className="deployed">Deployed here</span>}
            {onDeploy && version && canDeploy(run, version) && (
              <button className="button small" aria-label={`Deploy ${run.head_sha.slice(0, 7)}`} onClick={() => onDeploy(run)}>Deploy</button>
            )}
            <span className="run-time">
              {run.status === "completed" ? duration((new Date(run.updated_at) - new Date(run.run_started_at)) / 1000) : "–"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
