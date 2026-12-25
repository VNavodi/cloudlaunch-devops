import React, { useRef, useState } from "react";
import { Icon, PageHead } from "../components/ui.jsx";
import { ago, api, title } from "../lib.js";

const STATUSES = ["healthy", "degraded", "down"];
const ENVIRONMENTS = ["production", "staging", "development"];

export default function Services({ inventory }) {
  const { services, error, load } = inventory;
  const dialog = useRef(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [environment, setEnvironment] = useState("all");
  const [confirming, setConfirming] = useState(null);
  const [actionError, setActionError] = useState("");
  const [form, setForm] = useState({ name: "", environment: "staging" });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const shown = (services || []).filter((service) =>
    service.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (status === "all" || service.status === status) &&
    (environment === "all" || service.environment === environment));

  async function act(path, options) {
    setActionError("");
    try {
      await api(path, options);
    } catch (failure) {
      setActionError(failure.message);
    }
    setConfirming(null);
    await load();
  }

  async function add(event) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await api("/api/services", { method: "POST", body: form });
      dialog.current.close();
      setForm({ name: "", environment: "staging" });
      await load();
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHead title="Services" note="A demo inventory. Statuses are set by hand, and entries reset when the backend restarts.">
        <button className="button primary" onClick={() => { setFormError(""); dialog.current.showModal(); }}>
          <Icon name="plus" size={16} />Add service
        </button>
      </PageHead>

      {(error || actionError) && <p className="alert" role="alert">{actionError || error}</p>}

      <div className="filters">
        <label className="search">
          <Icon name="search" size={16} />
          <input type="search" aria-label="Search services" placeholder="Search services" value={query}
            onChange={(event) => setQuery(event.target.value)} />
        </label>
        <select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{title(s)}</option>)}
        </select>
        <select aria-label="Filter by environment" value={environment} onChange={(event) => setEnvironment(event.target.value)}>
          <option value="all">All environments</option>
          {ENVIRONMENTS.map((e) => <option key={e} value={e}>{title(e)}</option>)}
        </select>
        {services && <span className="count">{shown.length} of {services.length}</span>}
      </div>

      <section className="panel table-panel">
        {!services ? <p className="empty">{error ? "Services could not be loaded." : "Loading services…"}</p>
          : !shown.length ? <p className="empty">{services.length ? "No services match these filters." : "No services yet. Add the first one."}</p>
          : (
            <table>
              <thead><tr><th>Service</th><th>Environment</th><th>Status</th><th>Updated</th><th><span className="sr">Actions</span></th></tr></thead>
              <tbody>
                {shown.map((service) => (
                  <tr key={service.id}>
                    <td className="name">{service.name}</td>
                    <td>{service.environment}</td>
                    <td>
                      <select className={`status ${service.status}`} aria-label={`Status of ${service.name}`} value={service.status}
                        onChange={(event) => act(`/api/services/${service.id}`, { method: "PATCH", body: { status: event.target.value } })}>
                        {STATUSES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="when">{ago(service.updatedAt)}</td>
                    <td className="row-action">
                      {confirming === service.id ? (
                        <>
                          <button className="text danger" onClick={() => act(`/api/services/${service.id}`, { method: "DELETE" })}>Delete</button>
                          <button className="text" onClick={() => setConfirming(null)}>Keep</button>
                        </>
                      ) : (
                        <button className="icon-button" aria-label={`Delete ${service.name}`} onClick={() => setConfirming(service.id)}>
                          <Icon name="trash" size={17} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </section>

      <dialog ref={dialog} aria-labelledby="add-title">
        <form onSubmit={add}>
          <h2 id="add-title">Add service</h2>
          <label htmlFor="name">Name</label>
          <input id="name" required maxLength={60} autoComplete="off" placeholder="e.g. Billing API" value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <label htmlFor="environment">Environment</label>
          <select id="environment" value={form.environment} onChange={(event) => setForm({ ...form, environment: event.target.value })}>
            {ENVIRONMENTS.map((e) => <option key={e}>{e}</option>)}
          </select>
          {formError && <p className="alert" role="alert">{formError}</p>}
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => dialog.current.close()}>Cancel</button>
            <button className="button primary" disabled={saving || !form.name.trim()}>{saving ? "Adding…" : "Add service"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
