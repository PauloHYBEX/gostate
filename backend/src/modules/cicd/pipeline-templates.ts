export interface PipelineTemplateParams {
  backendUrl: string;
  projectId: string;
  testPlanId?: string;
  suiteId?: string;
  environmentId?: string;
  maxParallel: number;
}

export function buildPipelineTemplates(params: PipelineTemplateParams) {
  const baseUrl = params.backendUrl.replace(/\/+$/, '');
  const payloadObj: Record<string, unknown> = {
    project_id: params.projectId,
    ...(params.testPlanId ? { test_plan_id: params.testPlanId } : {}),
    ...(params.suiteId ? { suite_id: params.suiteId } : {}),
    ...(params.environmentId ? { environment_id: params.environmentId } : {}),
    max_parallel: params.maxParallel,
    browsers: ['chromium'],
  };

  const jsonBodyCompact = JSON.stringify(payloadObj);

  const github = `name: goState Automated Tests
on:
  push:
    branches: [ main, develop ]
  pull_request:

jobs:
  gostate-e2e:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger goState Batch
        id: trigger
        run: |
          RESPONSE=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
            -H "Authorization: Bearer \${{ secrets.GOSTATE_API_TOKEN }}" \\
            -H "Content-Type: application/json" \\
            -d '${jsonBodyCompact.replace(/'/g, "'\\''")}')
          BATCH_ID=$(echo "$RESPONSE" | jq -r '.batchId')
          echo "batch_id=$BATCH_ID" >> $GITHUB_OUTPUT
          for i in $(seq 1 60); do
            STATUS=$(curl -sS -H "Authorization: Bearer \${{ secrets.GOSTATE_API_TOKEN }}" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.status')
            if [ "$STATUS" = "completed" ] || [ "$STATUS" = "cancelled" ]; then break; fi
            sleep 5
          done
          curl -sS -H "Authorization: Bearer \${{ secrets.GOSTATE_API_TOKEN }}" "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -o gostate-junit.xml
          FAILED=$(curl -sS -H "Authorization: Bearer \${{ secrets.GOSTATE_API_TOKEN }}" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.failed_items')
          if [ "$FAILED" != "0" ]; then exit 1; fi
      - name: Publish JUnit Report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: gostate-junit
          path: gostate-junit.xml`;

  const gitlab = `gostate_tests:
  stage: test
  image: alpine:latest
  before_script:
    - apk add --no-cache curl jq
  script:
    - |
      RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
        -H "Authorization: Bearer $GOSTATE_API_TOKEN" \\
        -H "Content-Type: application/json" \\
        -d '${jsonBodyCompact}')
      BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
      for i in $(seq 1 60); do
        STATUS=$(curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.status')
        [ "$STATUS" = "completed" ] && break
        sleep 5
      done
      curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -o junit.xml
      FAILED=$(curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.failed_items')
      [ "$FAILED" = "0" ]
  artifacts:
    when: always
    reports:
      junit: junit.xml`;

  const jenkins = `pipeline {
  agent any
  environment {
    GOSTATE_TOKEN = credentials('gostate-api-token')
  }
  stages {
    stage('goState E2E') {
      steps {
        sh '''
          RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
            -H "Authorization: Bearer $GOSTATE_TOKEN" \\
            -H "Content-Type: application/json" \\
            -d '${jsonBodyCompact}')
          BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
          for i in $(seq 1 60); do
            STATUS=$(curl -sS -H "Authorization: Bearer $GOSTATE_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.status')
            if [ "$STATUS" = "completed" ]; then break; fi
            sleep 5
          done
          curl -sS -H "Authorization: Bearer $GOSTATE_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -o gostate-junit.xml
        '''
      }
      post {
        always {
          junit 'gostate-junit.xml'
        }
      }
    }
  }
}`;

  const azure = `trigger:
  - main

pool:
  vmImage: ubuntu-latest

steps:
  - script: |
      RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
        -H "Authorization: Bearer $(GOSTATE_API_TOKEN)" \\
        -H "Content-Type: application/json" \\
        -d '${jsonBodyCompact}')
      BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
      for i in $(seq 1 60); do
        STATUS=$(curl -sS -H "Authorization: Bearer $(GOSTATE_API_TOKEN)" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.status')
        if [ "$STATUS" = "completed" ]; then break; fi
        sleep 5
      done
      curl -sS -H "Authorization: Bearer $(GOSTATE_API_TOKEN)" "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -o $(System.DefaultWorkingDirectory)/gostate-junit.xml
    displayName: 'Run goState Batch'
  - task: PublishTestResults@2
    condition: succeededOrFailed()
    inputs:
      testResultsFormat: 'JUnit'
      testResultsFiles: '**/gostate-junit.xml'`;

  const bitbucket = `pipelines:
  default:
    - step:
        name: goState E2E
        script:
          - |
            RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
              -H "Authorization: Bearer $GOSTATE_API_TOKEN" \\
              -H "Content-Type: application/json" \\
              -d '${jsonBodyCompact}')
            BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
            for i in $(seq 1 60); do
              STATUS=$(curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.status')
              [ "$STATUS" = "completed" ] && break
              sleep 5
            done
            curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -o test-results/junit.xml`;

  const circleci = `version: 2.1
jobs:
  gostate-e2e:
    docker:
      - image: cimg/base:stable
    steps:
      - run:
          name: Trigger goState Batch
          command: |
            RESP=$(curl -sS -X POST "${baseUrl}/api/cicd/trigger" \\
              -H "Authorization: Bearer $GOSTATE_API_TOKEN" \\
              -H "Content-Type: application/json" \\
              -d '${jsonBodyCompact}')
            BATCH_ID=$(echo "$RESP" | jq -r '.batchId')
            for i in $(seq 1 60); do
              STATUS=$(curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID" | jq -r '.batch.status')
              [ "$STATUS" = "completed" ] && break
              sleep 5
            done
            mkdir -p test-results
            curl -sS -H "Authorization: Bearer $GOSTATE_API_TOKEN" "${baseUrl}/api/cicd/batches/$BATCH_ID/junit.xml" -o test-results/junit.xml
      - store_test_results:
          path: test-results`;

  const curl = `curl -X POST "${baseUrl}/api/cicd/trigger" \\
  -H "Authorization: Bearer $GOSTATE_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(payloadObj, null, 2)}'`;

  const powershell = `$headers = @{ Authorization = "Bearer $env:GOSTATE_API_TOKEN" }
$body = '${jsonBodyCompact}'
$resp = Invoke-RestMethod -Method Post -Uri "${baseUrl}/api/cicd/trigger" -Headers $headers -ContentType "application/json" -Body $body
Write-Host "Batch ID: $($resp.batchId) | Status URL: ${baseUrl}$($resp.statusUrl)"`;

  return { github, gitlab, jenkins, azure, bitbucket, circleci, curl, powershell };
}
