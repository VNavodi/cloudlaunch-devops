import React, { useRef, useState } from "react";
import { Badge, Icon, PageHead } from "../components/ui.jsx";
import { AWS_REGION, INSTANCE_ID, STATUS_TONE, ago, api, title } from "../lib.js";

const ENVIRONMENTS = ["production", "staging", "development"];
const BLANK = { name: "", url: "", environment: "production" };

export default function Services({ inventory, admin }) {
  const { services, error, load } = inventory;
  const editor = useRef(null);
  const login = useRef(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [environment, setEnvironment] = useState("all");
  const [confirming, setConfirming] = useState(null);
  const [actionError, setActionError] = useState("");
  const [form, setForm] = useState(BLANK);
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const search = query.trim().toLowerCase();
  const shown = (services || []).filter((service) =>
    (service.name.toLowerCase().includes(search) || service.url.toLowerCase().includes(search)) &&
    (status === "all" || service.status === status) &&
    (environment === "all" || service.environment === environment));

  function open(dialog, values) {
    setFormError("");
    setPassword("");
    if (values) setForm(values);
    dialog.current.showModal();
  }

  async function submit(event, dialog, action) {
    event.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      await action();
      dialog.current.close();
    } catch (failure) {
      setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const { id, name, url, environment } = form;
    await api(id ? `/api/services/${id}` : "/api/services", {
      method: id ? "PATCH" : "POST", body: { name, url, environment }, token: admin.token
    });
    await load();
  }

  async function remove(id) {
    setActionError("");
    try {
      await api(`/api/services/${id}`, { method: "DELETE", token: admin.token });
    } catch (failure) {
      setActionError(failure.message);
    }
    setConfirming(null);
    await load();
  }

  const field = (name) => ({ id: name, value: form[name], onChange: (event) => setForm({ ...form, [name]: event.target.value }) });

  return (
    <>
      <PageHead title="Services" note="Each address is checked by the backend every 30 seconds.">
        {admin.token ? (
          <>
            <button className="button" onClick={admin.signOut}>Sign out</button>
            <button className="button primary" onClick={() => open(editor, BLANK)}><Icon name="plus" size={16} />Add service</button>
          </>
        ) : <button className="button" onClick={() => open(login)}>Sign in to edit</button>}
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
          {["healthy", "degraded", "down"].map((s) => <option key={s} value={s}>{title(s)}</option>)}
        </select>
        <select aria-label="Filter by environment" value={environment} onChange={(event) => setEnvironment(event.target.value)}>
          <option value="all">All environments</option>
          {ENVIRONMENTS.map((e) => <option key={e} value={e}>{title(e)}</option>)}
        </select>
        {services && <span className="count">{shown.length} of {services.length}</span>}
      </div>

      <section className="panel table-panel">
        {!services ? <p className="empty">{error ? "Services could not be loaded." : "Loading services…"}</p>
          : !shown.length ? (
            <p className="empty">{services.length ? "No services match these filters."
              : `No services are monitored yet. ${admin.token ? "Add the first one." : "Sign in to add the first one."}`}</p>
          ) : (
            <table>
              <thead><tr><th>Service</th><th>Environment</th><th>Status</th><th>Last check</th>{admin.token && <th><span className="sr">Actions</span></th>}</tr></thead>
              <tbody>
                {shown.map((service) => (
                  <tr key={service.id}>
                    <td className="name">{service.name}<a href={service.url} target="_blank" rel="noreferrer">{service.url}</a></td>
                    <td>{service.environment}</td>
                    <td>
                      <Badge tone={STATUS_TONE[service.status]}>{title(service.status)}</Badge>
                      {service.status !== "healthy" && service.detail && <span className="detail">{service.detail}</span>}
                    </td>
                    <td className="when">
                      {service.checkedAt ? ago(service.checkedAt) : "–"}{service.responseMs !== null && `, ${service.responseMs} ms`}
                    </td>
                    {admin.token && (
                      <td className="row-action">
                        {confirming === service.id ? (
                          <>
                            <button className="text danger" onClick={() => remove(service.id)}>Delete</button>
                            <button className="text" onClick={() => setConfirming(null)}>Keep</button>
                          </>
                        ) : (
                          <>
                            <button className="text" aria-label={`Edit ${service.name}`} onClick={() => open(editor, service)}>Edit</button>
                            <button className="icon-button" aria-label={`Delete ${service.name}`} onClick={() => setConfirming(service.id)}>
                              <Icon name="trash" size={17} />
                            </button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </section>

      <dialog ref={editor} aria-labelledby="editor-title">
        <form onSubmit={(event) => submit(event, editor, save)}>
          <h2 id="editor-title">{form.id ? "Edit service" : "Add service"}</h2>
          <label htmlFor="name">Name</label>
          <input {...field("name")} required maxLength={60} autoComplete="off" />
          <label htmlFor="url">Address to check</label>
          <input {...field("url")} type="url" required maxLength={500} autoComplete="off" placeholder="https://" />
          <label htmlFor="environment">Environment</label>
          <select {...field("environment")}>
            {ENVIRONMENTS.map((e) => <option key={e}>{e}</option>)}
          </select>
          {formError && <p className="alert" role="alert">{formError}</p>}
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => editor.current.close()}>Cancel</button>
            <button className="button primary" disabled={busy}>{busy ? "Checking…" : form.id ? "Save changes" : "Add service"}</button>
          </div>
        </form>
      </dialog>

      <dialog ref={login} className="login" aria-labelledby="login-title">
        <form onSubmit={(event) => submit(event, login, () => admin.signIn(password))}>
          <h2 id="login-title">Sign in to edit</h2>
          <label htmlFor="password">Admin password</label>
          <input id="password" type="password" required autoComplete="current-password" value={password}
            onChange={(event) => setPassword(event.target.value)} />
          {formError && <p className="alert" role="alert">{formError}</p>}
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => login.current.close()}>Cancel</button>
            <button className="button primary" disabled={busy}>Sign in</button>
          </div>
        </form>
        <section className="help">
          <h3>How to get the admin password</h3>
          <p>You need access to the AWS account, and the AWS Session Manager plugin. Connect to the server:</p>
          <pre><code>aws ssm start-session --target {INSTANCE_ID} --region {AWS_REGION}</code></pre>
          <p>Then, on the server:</p>
          <pre><code>sudo cat /opt/cloudlaunch/admin_token</code></pre>
        </section>
      </dialog>
    </>
  );
}
