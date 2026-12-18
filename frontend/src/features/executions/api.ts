import { api, type Execution, type TestCaseStepDto } from '../../lib/api';

export interface BatchRecord {
  id: string;
  project_id: string;
  test_plan_id?: string | null;
  suite_id?: string | null;
  label?: string | null;
  status: 'queued' | 'running' | 'completed' | 'cancelled';
  trigger_source?: string;
  max_parallel: number;
  environment_id?: string | null;
  browsers?: string;
  total_items: number;
  passed_items: number;
  failed_items: number;
  started_at?: string | null;
  finished_at?: string | null;
  created_at: string;
}

export interface AutomationBaseConfig {
  specKey?: string;
  sprint?: string;
  targetMode?: 'auto' | 'sandbox' | 'live' | 'ephemeral';
  baseUrl?: string;
  liveUrl?: string;
  expectedOriginalStatus?: string;
  expectedHttpStatus?: number;
  simulateRegression?: boolean;
  simulateFix?: boolean;
  maxApiLatencyMs?: number;
  checkpoints?: Array<{ id?: string; name: string; expected?: string }>;
  variables?: Record<string, string>;
  customScript?: string;
}

export interface RerunExecutionPayload {
  automation_base_override?: AutomationBaseConfig;
  scriptContent?: string;
  persist_to_case?: boolean;
  execution_mode?: 'standard' | 'ephemeral';
  ephemeral_config?: {
    template_id?: string;
    base_image?: string;
    memory_mb?: number;
    ttl_seconds?: number;
  };
  environment_id?: string;
  browsers?: string[];
  video_enabled?: boolean;
  screenshot_enabled?: boolean;
  timeout?: number;
}

export const execEngineApi = {
  listBatches: (params?: { project_id?: string; status?: string; limit?: number; offset?: number }) =>
    api.get<{ batches: BatchRecord[]; total: number }>('/api/batches', { params }),
  getBatch: (id: string) =>
    api.get<{ batch: BatchRecord; executions: Execution[] }>(`/api/batches/${encodeURIComponent(id)}`),
  createBatch: (payload: {
    project_id: string;
    suite_id?: string;
    test_plan_id?: string;
    test_case_ids?: string[];
    label?: string;
    trigger_source?: string;
    max_parallel: number;
    environment_id?: string;
    browsers?: string[];
    video_enabled?: boolean;
    screenshot_enabled?: boolean;
    timeout?: number;
  }) => api.post<{ batch: BatchRecord; executions: Execution[] }>('/api/batches', payload),
  cancelBatch: (id: string) =>
    api.post<{ batch: BatchRecord }>(`/api/batches/${encodeURIComponent(id)}/cancel`),
  reviewExecution: (
    id: string,
    payload: { quality_review_status: 'pending' | 'approved' | 'approved_with_remarks' | 'rejected'; quality_review_note?: string }
  ) => api.patch<{ execution: Execution }>(`/api/executions/${encodeURIComponent(id)}/review`, payload),
  getExecutionAutomationBase: (execId: string) =>
    api.get<{
      execution_id: string;
      test_case_id?: string | null;
      execution_mode?: string;
      ephemeral_container_id?: string | null;
      automation_base: AutomationBaseConfig;
      automation_base_override?: AutomationBaseConfig | null;
      resolved_base?: AutomationBaseConfig;
      script_content?: string | null;
    }>(`/api/executions/${encodeURIComponent(execId)}/automation-base`),
  rerunExecution: (execId: string, payload: RerunExecutionPayload) =>
    api.post<{ execution: Execution; rerun_from?: string }>(`/api/executions/${encodeURIComponent(execId)}/rerun`, payload),
  getTestCaseAutomationBase: (tcId: string) =>
    api.get<{
      test_case_id: string;
      title?: string;
      status?: string;
      automation_base: AutomationBaseConfig;
      steps?: TestCaseStepDto[];
      generated_script?: string | null;
    }>(`/api/testcases/${encodeURIComponent(tcId)}/automation-base`),
  updateTestCaseAutomationBase: (tcId: string, payload: { automation_base: AutomationBaseConfig; steps?: TestCaseStepDto[]; status?: string }) =>
    api.put<{ test_case_id: string; automation_base: AutomationBaseConfig; steps?: TestCaseStepDto[]; status?: string }>(
      `/api/testcases/${encodeURIComponent(tcId)}/automation-base`,
      payload
    ),
};
