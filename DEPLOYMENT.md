# CloudLaunch deployment guide

## 1. Create the infrastructure

You need Terraform 1.6 or later and AWS CLI credentials for the target account.

```bash
cd terraform
terraform init
terraform plan
terraform apply
terraform output
```

Terraform state is stored locally and is not in Git. Keep it safe. If a `terraform.tfstate` from another AWS account is present, move it elsewhere first.

## 2. Configure GitHub

In **Settings → Secrets and variables → Actions**:

| Type | Name | Value |
|---|---|---|
| Secret | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | IAM user that can push to the two ECR repositories |
| Variable | `AWS_DEPLOY_ENABLED` | `true` to push images to ECR |

GitHub does not contact Jenkins, so Jenkins can stay on a private address.

## 3. Configure Jenkins

```bash
docker build -t cloudlaunch-jenkins jenkins
docker run -d --name cloudlaunch-jenkins-server -p 8081:8080 \
  -v cloudlaunch_jenkins_home:/var/jenkins_home cloudlaunch-jenkins
```

1. Open port 8081 and install the suggested plugins.
2. Under **Manage Jenkins → System**, add global environment variables `AWS_ACCOUNT_ID` and `INSTANCE_ID` (from `terraform output`).
3. Under **Credentials**, add two *Secret text* entries: `aws-access-key-id` and `aws-secret-access-key`.
4. Create two *Pipeline from SCM* jobs for the `main` branch:
   - `CloudLaunch-Pipeline`, script path `Jenkinsfile`
   - `CloudLaunch-Rollback-Pipeline`, script path `Jenkinsfile.rollback`
5. Run each job once with its defaults. This changes nothing on AWS and makes Jenkins load the parameters and start checking `main` for new commits.

The Jenkins IAM user needs `sts:GetCallerIdentity`, `ecr:DescribeImages`, `ssm:SendCommand` and `ssm:GetCommandInvocation`.

## 4. Deploy

Pushing to `main` deploys automatically once steps 1–3 are complete. Jenkins checks for new commits every two minutes, then waits up to 15 minutes for the images. If CI fails, no images appear and the Jenkins build fails without touching EC2. To deploy by hand, run `CloudLaunch-Pipeline` with an `IMAGE_TAG` and `DEPLOY_TO_EC2` selected, or use the script:

```bash
export AWS_ACCOUNT_ID=<account-id> INSTANCE_ID=<instance-id>

# Checks only; EC2 is not changed
./scripts/deploy-compose.sh <commit-sha>

# Real deployment
DEPLOY_ENABLED=true ./scripts/deploy-compose.sh <commit-sha>
```

On EC2, `compose-release.sh` then:

1. Takes a lock, so two operations cannot overlap.
2. Pulls the new images. If this fails, the running containers are not touched.
3. Starts the release and checks `/`, `/health` and `/api/services`.
4. If healthy, records it as current and the old one as previous.
5. If not, restores the old release. The Jenkins build still fails, so the problem is visible.

A failed first deployment has nothing to restore and needs manual attention.

### Admin password

The first deployment creates a password for editing the Services page. Read it on EC2 (see Troubleshooting for how to connect):

```bash
sudo cat /opt/cloudlaunch/admin_token
```

To change it, delete that file and deploy again.

## 5. Roll back manually

Run `CloudLaunch-Rollback-Pipeline` with `ROLLBACK_TO_PREVIOUS` selected, or:

```bash
# Previous release
ROLLBACK_ENABLED=true ./scripts/rollback-compose.sh

# A specific release deployed earlier
ROLLBACK_ENABLED=true ./scripts/rollback-compose.sh <commit-sha>
```

After a rollback the previous release is cleared, so running it twice cannot bring back the bad version.

## Troubleshooting

Connect with `aws ssm start-session --target <instance-id>` (needs the Session Manager plugin), then:

```bash
sudo docker ps -a
sudo docker logs cloudlaunch-backend
sudo cat /opt/cloudlaunch/current_tag /opt/cloudlaunch/previous_tag
sudo cat /var/log/cloudlaunch-bootstrap.log
```

If Jenkins times out, the SSM command may still be running on EC2. Check its status before retrying.

## Legacy scripts

`deploy.sh`, `promote-container.sh`, `rollback.sh`, `rollback-container.sh` and `check-deployment.sh` belong to the earlier single-container design. They are not used by the pipelines and can be removed once the Compose deployment has been proven on AWS.

## Remove the infrastructure

```bash
cd terraform
terraform destroy
```

ECR repositories must be empty before Terraform can delete them.
