import path from 'node:path';
import { bundleWorkflowCode } from '@temporalio/worker';
import { describe, expect, it } from 'vitest';

const WORKFLOWS_PATH = path.join(__dirname, '..', 'src', 'temporal', 'workflows.ts');

describe('workflow code', () => {
  it('bundles for the Temporal sandbox (no non-deterministic imports)', async () => {
    const { code } = await bundleWorkflowCode({ workflowsPath: WORKFLOWS_PATH });
    expect(code).toContain('hotelOfferWorkflow');
  });
});
