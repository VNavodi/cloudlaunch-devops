// Deploys images that GitHub Actions has pushed to ECR.
//
// Jenkins checks main for new commits, so GitHub never needs to reach Jenkins.
// A new commit is deployed once its images are in ECR, which means CI passed.
//
// Jenkins setup:
//   Global environment variables: AWS_ACCOUNT_ID, INSTANCE_ID
//   Secret text credentials:      aws-access-key-id, aws-secret-access-key
pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 35, unit: 'MINUTES')
    }

    triggers {
        pollSCM('H/2 * * * *')
    }

    parameters {
        string(
            name: 'IMAGE_TAG',
            defaultValue: '',
            description: 'Image tag in ECR (a Git commit SHA). Empty means the latest commit on main.'
        )
        booleanParam(
            name: 'DEPLOY_TO_EC2',
            defaultValue: false,
            description: 'Deploy to EC2. When false, a manual build only validates. New commits always deploy.'
        )
    }

    environment {
        AWS_REGION = 'ap-southeast-2'
    }

    stages {
        stage('Validate') {
            steps {
                sh '''
                    set -eu
                    for script in scripts/*.sh scripts/lib/*.sh; do bash -n "$script"; done
                    ECR_REGISTRY=registry.example IMAGE_TAG="${IMAGE_TAG:-validate}" \
                        docker compose -f app/docker-compose.prod.yml config --quiet
                '''
            }
        }

        stage('Deploy to EC2') {
            when {
                anyOf {
                    triggeredBy 'SCMTrigger'
                    expression { return params.DEPLOY_TO_EC2 }
                }
            }
            environment {
                AWS_ACCESS_KEY_ID = credentials('aws-access-key-id')
                AWS_SECRET_ACCESS_KEY = credentials('aws-secret-access-key')
                DEPLOY_ENABLED = 'true'
            }
            steps {
                // Includes health checks and automatic rollback on EC2.
                sh '''
                    set -eu
                    if [ -z "${IMAGE_TAG:-}" ]; then
                        # GitHub Actions may still be building this commit.
                        IMAGE_TAG="$GIT_COMMIT"
                        export IMAGE_WAIT_SECONDS=900
                    fi
                    bash scripts/deploy-compose.sh "$IMAGE_TAG"
                    echo "Deployed to EC2: $IMAGE_TAG"
                '''
            }
        }
    }

    post {
        success {
            echo 'Pipeline completed.'
        }
        failure {
            echo 'Pipeline failed. The output above says whether the previous release was restored.'
        }
    }
}
