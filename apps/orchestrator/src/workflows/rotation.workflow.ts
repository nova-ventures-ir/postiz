import {
  continueAsNew,
  proxyActivities,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import { RotationActivity } from '@gitroom/orchestrator/activities/rotation.activity';

const { nextRotationSlot, runRotationSlot } = proxyActivities<RotationActivity>({
  startToCloseTimeout: '10 minute',
  taskQueue: 'main',
  retry: {
    maximumAttempts: 3,
    backoffCoefficient: 1,
    initialInterval: '2 minutes',
  },
});

const hour = 60 * 60 * 1000;

export async function rotationWorkflow({ id }: { id: string }) {
  let loops = 0;
  while (true) {
    const next = await nextRotationSlot(id);
    if (!next.active) {
      return;
    }
    if (!next.slot) {
      await sleep(hour);
    } else {
      await sleep(Math.max(0, new Date(next.slot).getTime() - Date.now()));
      try {
        await runRotationSlot(id, next.slot);
      } catch (err) {}
    }
    if (++loops >= 24 || workflowInfo().historyLength > 1000) {
      return await continueAsNew<typeof rotationWorkflow>({ id });
    }
  }
}
