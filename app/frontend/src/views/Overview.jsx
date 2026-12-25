import React from "react";
import LatencyChart from "../components/LatencyChart.jsx";
import Runs from "../components/Runs.jsx";
import { Badge, External, Facts, Icon, PageHead, Panel } from "../components/ui.jsx";
import { REPO_URL, STATUS_TONE, dateTime, duration, isCommit, shortVersion, title } from "../lib.js";

function Stat({ label, value, unit, note }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value ?? "–"}{value != null && unit && <small> {unit}</small>}</strong>
      <p>{note}</p>
    </div>
  );
}

export default function Overview({ live, inventory, runs, refresh }) {
  const { status, samples, online } = live;
  const services = inventory.services || [];
  const healthy = services.filter((service) => service.status === "healthy").length;
  const attention = services.filter((service) => service.status !== "healthy");
  const latencies = samples.map(({ ms }) => ms).sort((a, b) => a - b);
  const median = latencies.length ? latencies[Math.floor(latencies.length / 2)] : null;
  const requests = status?.requests;

  return (
    <>
      <PageHead title="Overview" note="What is running right now, and how it is performing.">
        <button className="button" onClick={refresh}><Icon name="refresh" size={16} />Refresh</button>
      </PageHead>

      <section className="release">
        <div className="release-id">
          <span>Running release</span>
          <strong>{status ? shortVersion(status.version) : "–"}</strong>
          {isCommit(status?.version) && <External href={`${REPO_URL}/commit/${status.version}`}>View commit</External>}
        </div>
        <Facts items={[
          ["Environment", title(status?.environment)],
          ["Started", status && dateTime(status.startedAt)],
          ["Uptime", status && duration(status.uptimeSeconds)],
          ["API", online === null ? "Checking" : online ? "Responding" : "Not responding"]
        ]} />
      </section>

      <section className="stats">
        <Stat label="Response time" value={median} unit="ms" note="Median, from your browser" />
        <Stat label="Requests served" value={requests?.total.toLocaleString()} note="Since this release started" />
        <Stat label="Server errors" value={requests?.serverErrors.toLocaleString()} note="5xx responses since start" />
        <Stat label="Backend memory" value={status?.memoryMb} unit="MB" note={status ? `Node.js ${status.nodeVersion}` : "Node.js"} />
      </section>

      <div className="split">
        <Panel title="API response time" note="Milliseconds, measured every 5 seconds while this page is open">
          <LatencyChart samples={samples} />
        </Panel>
        <Panel title="Monitored services" action={<a className="link" href="#services">Manage</a>}>
          {!inventory.services ? <p className="empty">{inventory.error || "Loading services…"}</p>
            : !services.length ? <p className="empty">No services are monitored yet.</p> : (
            <>
              <p className="tally"><strong>{healthy}</strong> of {services.length} healthy</p>
              <div className="bar" aria-hidden="true">
                {["healthy", "degraded", "down"].map((s) => {
                  const count = services.filter((service) => service.status === s).length;
                  return count ? <i key={s} className={s} style={{ flexGrow: count }} /> : null;
                })}
              </div>
              {attention.length ? (
                <ul className="attention">
                  {attention.slice(0, 4).map((service) => (
                    <li key={service.id}>
                      <div><strong>{service.name}</strong><span>{title(service.environment)}</span></div>
                      <Badge tone={STATUS_TONE[service.status]}>{title(service.status)}</Badge>
                    </li>
                  ))}
                </ul>
              ) : <p className="empty">Nothing needs attention.</p>}
            </>
          )}
        </Panel>
      </div>

      <Panel title="Latest pipeline runs" note="GitHub Actions, main branch" action={<a className="link" href="#pipeline">All runs</a>}>
        <Runs data={runs} version={status?.version} limit={3} />
      </Panel>
    </>
  );
}
