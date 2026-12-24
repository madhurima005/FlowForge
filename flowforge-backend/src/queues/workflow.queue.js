import { Queue } from "bullmq";

import {
    createProducerConnection
} from "../config/queueRedis.js";

export const producerConnection =
    createProducerConnection();

const JOB_RETENTION_SECONDS = 24 * 60 * 60;

const MAX_RETAINED_JOBS = 100;

const workflowQueue = new Queue(
    "workflow-executions",
    {
        connection: producerConnection,

        defaultJobOptions: {
            attempts: 1,

            removeOnComplete: {
                age: JOB_RETENTION_SECONDS,
                count: MAX_RETAINED_JOBS
            },

            removeOnFail: {
                age: JOB_RETENTION_SECONDS,
                count: MAX_RETAINED_JOBS
            }
        }
    }
);

workflowQueue.on("error", (error) => {
    console.error(
        "[Queue] Error:",
        error.message
    );
});

export default workflowQueue;