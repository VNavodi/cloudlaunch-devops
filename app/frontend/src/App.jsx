import React, { useEffect, useState } from "react";
import { Icon } from "./components/ui.jsx";
import { REPO_URL, useAdmin, useRuns, useServices, useStatus } from "./lib.js";
import Overview from "./views/Overview.jsx";
import Pipeline from "./views/Pipeline.jsx";
import Services from "./views/Services.jsx";

const VIEWS = { overview: "Overview", services: "Services", pipeline: "Pipeline" };

function currentView() {
  const name = window.location.hash.slice(1);
  return name in VIEWS ? name : "overview";
}

export default function App() {
  const [view, setView] = useState(currentView);
  const live = useStatus();
  const inventory = useServices();
  const runs = useRuns();
  const admin = useAdmin();

  useEffect(() => {
    const change = () => { setView(currentView()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);

  useEffect(() => { document.title = `${VIEWS[view]} · CloudLaunch`; }, [view]);

  const refresh = () => { live.check(); inventory.load(); };
  const [tone, label] = live.online === null ? ["wait", "Checking API"]
    : live.online ? ["ok", "API online"] : ["bad", "API offline"];

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#overview">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" /></svg>
          CloudLaunch
        </a>
        <nav aria-label="Main">
          {Object.entries(VIEWS).map(([name, title]) => (
            <a key={name} href={`#${name}`} aria-current={view === name ? "page" : undefined}><Icon name={name} size={17} />{title}</a>
          ))}
        </nav>
        <span className={`connection ${tone}`} role="status"><i />{label}</span>
      </header>

      <main>
        {live.online === false && (
          <p className="alert" role="alert">The API is not responding, so the figures below may be out of date. Retrying every 5 seconds.</p>
        )}
        {view === "overview" && <Overview live={live} inventory={inventory} runs={runs} refresh={refresh} />}
        {view === "services" && <Services inventory={inventory} admin={admin} />}
        {view === "pipeline" && <Pipeline runs={runs} version={live.status?.version} />}
      </main>

      <footer>
        <span>CloudLaunch, a CI/CD project on AWS</span>
        <a href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a>
      </footer>
    </div>
  );
}
