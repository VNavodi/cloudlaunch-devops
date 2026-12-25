import React, { useState } from "react";
import DeployDialog from "../components/DeployDialog.jsx";
import Runs from "../components/Runs.jsx";
import { External, Facts, Icon, PageHead, Panel } from "../components/ui.jsx";
import { REPO_URL } from "../lib.js";

const STAGES = [
  ["GitHub Actions", "Runs the tests, builds both images and smoke tests the full stack."],
  ["Amazon ECR", "Stores the images, tagged with the commit SHA. Tags cannot be overwritten."],
  ["Jenkins", "Confirms both images exist, then starts the deployment through AWS SSM."],
  ["Amazon EC2", "Pulls the images and replaces the containers with Docker Compose."],
  ["Health check", "Tests the page and the API. If they fail, the previous release is restored."]
];

export default function Pipeline({ runs, version }) {
  const [deploying, setDeploying] = useState(null);

  return (
    <>
      <PageHead title="Pipeline" note="How a commit reaches this server, and the recent runs that got it here.">
        <button className="button" onClick={runs.load} disabled={runs.loading}><Icon name="refresh" size={16} />Refresh runs</button>
      </PageHead>

      <ol className="stages">
        {STAGES.map(([name, text]) => <li key={name}><h2>{name}</h2><p>{text}</p></li>)}
      </ol>

      {runs.runs && runs.error && <p className="alert" role="alert">{runs.error}</p>}
      <Panel title="Pipeline runs" note="GitHub Actions, main branch. Jenkins deploys separately, so a passed run is not always live."
        action={<External href={`${REPO_URL}/actions`}>GitHub</External>}>
        <Runs data={runs} version={version} onDeploy={setDeploying} />
      </Panel>
      {deploying && <DeployDialog run={deploying} version={version} onClose={() => setDeploying(null)} />}

      <div className="split even">
        <Panel title="Infrastructure" note="Defined in Terraform" action={<External href={`${REPO_URL}/tree/main/terraform`}>Code</External>}>
          <Facts items={[
            ["Region", "ap-southeast-2 (Sydney)"],
            ["Server", "EC2 t3.micro, Ubuntu 24.04"],
            ["Network", "VPC with public and private subnets"],
            ["Open ports", "80 (HTTP) only"],
            ["Admin access", "AWS Systems Manager, no SSH"]
          ]} />
        </Panel>
        <Panel title="Application" note="Two containers on a private network" action={<External href={`${REPO_URL}/tree/main/app`}>Code</External>}>
          <Facts items={[
            ["Frontend", "React and Vite, served by nginx"],
            ["Backend", "Express on Node.js, non-root user"],
            ["Routing", <>nginx forwards <code>/api</code> to the backend</>],
            ["Health", <><code>/health</code>, checked every 10 seconds</>],
            ["Storage", "SQLite, on a Docker volume"]
          ]} />
        </Panel>
      </div>
    </>
  );
}
