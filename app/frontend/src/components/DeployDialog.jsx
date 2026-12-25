import React, { useEffect, useRef, useState } from "react";
import { JENKINS_URL } from "../lib.js";
import { Icon } from "./ui.jsx";

const FORM_URL = `${JENKINS_URL}/job/CloudLaunch-Pipeline/build?delay=0sec`;

// Deployment starts in Jenkins, behind its login. This public page only hands
// over the tag, because anyone can open it.
export default function DeployDialog({ run, version, onClose }) {
  const dialog = useRef(null);
  const field = useRef(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { dialog.current.showModal(); }, []);

  // navigator.clipboard is unavailable over plain HTTP, so copy the selection.
  function copy() {
    field.current.focus();
    field.current.select();
    setCopied(document.execCommand("copy"));
  }

  const live = run.head_sha === version;

  return (
    <dialog ref={dialog} className="deploy" aria-labelledby="deploy-title" onClose={onClose}>
      <h2 id="deploy-title">Deploy {run.head_sha.slice(0, 7)}</h2>
      <p className="deploy-name">{run.display_title}</p>

      <label htmlFor="deploy-tag">Image tag</label>
      <div className="copy-row">
        <input id="deploy-tag" ref={field} readOnly value={run.head_sha} />
        <button type="button" className="button" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      </div>

      {live ? <p className="done" role="status">This release is now live.</p> : (
        <>
          <ol>
            <li>Open Jenkins and sign in. The tag is copied for you.</li>
            <li>Paste it into <code>IMAGE_TAG</code> and tick <code>DEPLOY_TO_EC2</code>.</li>
            <li>Select <strong>Build</strong>. This window updates when the release is live.</li>
          </ol>
          <p className="hint">Jenkins address: {JENKINS_URL}. A localhost address only works on the computer running Jenkins.</p>
        </>
      )}

      <div className="dialog-actions">
        <button type="button" className="button" onClick={() => dialog.current.close()}>Close</button>
        {!live && (
          <a className="button primary" href={FORM_URL} target="_blank" rel="noreferrer" onClick={copy}>
            Open Jenkins<Icon name="external" size={14} />
          </a>
        )}
      </div>
    </dialog>
  );
}
