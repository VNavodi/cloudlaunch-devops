// Deploys images that GitHub Actions has already pushed to ECR.
//
// Jenkins setup:
//   Global environment variables: AWS_ACCOUNT_ID, INSTANCE_ID
//   Secret text credentials:      aws-access-key-id, aws-secret-access-key
pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        timeout(time: 25, unit: 'MINUTES')
    }

    parameters {
        string(
            name: 'IMAGE_TAG',
            defaultValue: '',
            description: 'Image tag in ECR (the Git commit SHA). Required to deploy.'
        )
        booleanParam(
            name: 'DEPLOY_TO_EC2',
            defaultValue: false,
            description: 'Deploy to EC2. When false, only validation runs.'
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
                expression { return params.DEPLOY_TO_EC2 }
            }
            environment {
                AWS_ACCESS_KEY_ID = credentials('aws-access-key-id')
                AWS_SECRET_ACCESS_KEY = credentials('aws-secret-access-key')
                DEPLOY_ENABLED = 'true'
            }
            steps {
                // Includes health checks and automatic rollback on EC2.
                sh 'bash scripts/deploy-compose.sh "$IMAGE_TAG"'
            }
        }
    }

    post {
        success {
            echo "Pipeline completed. Deployed to EC2: ${params.DEPLOY_TO_EC2}"
        }
        failure {
            echo 'Pipeline failed. The output above says whether the previous release was restored.'
        }
    }
}
