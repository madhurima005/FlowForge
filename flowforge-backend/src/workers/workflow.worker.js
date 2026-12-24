import "dotenv/config";
import mongoose from "mongoose";

import {
    Worker,
    DelayedError
} from "bullmq";

import {
    createWorkerConnection
} from "../config/queueRedis.js";

import {
    Execution,
    WorkflowVersion,
    TaskExecution
} from "../models/index.js";

import {
    runExecution,
    LeaseLostError
} from "../services/engine.js";

import {
    createWorkerId,
    claimExecution,
    reclaimExecution,
    startHeartbeat,
    MAX_RECOVERY_COUNT
} from "../services/lease.js";


// ==========================================
// WORKER CONFIGURATION
// ==========================================

const concurrency = Number(
    process.env.WORKER_CONCURRENCY || 1
);

if (!Number.isInteger(concurrency) || concurrency < 1) {

    throw new Error(
        "Invalid WORKER_CONCURRENCY value"
    );
}

const workerId = createWorkerId();


// ==========================================
// DATABASE CONNECTION
// ==========================================

await mongoose.connect(process.env.MONGO_URI);

console.log("Worker connected to MongoDB");

const connection = createWorkerConnection();

console.log("Worker concurrency:", concurrency);

console.log("Worker ID:", workerId);


// ==========================================
// DEFER JOB UNTIL LEASE EXPIRES
// ==========================================

async function deferJob(
    job,
    token,
    execution
) {

    const now = Date.now();

    const expiresAt = execution?.leaseExpiresAt
        ? new Date(execution.leaseExpiresAt).getTime()
        : now + 1000;


    // Recheck within five seconds

    const retryAt = Math.max(
        now + 1000,

        Math.min(
            expiresAt + 200,
            now + 5000
        )
    );

    console.log(
        "Deferring workflow:",
        job.id
    );

    await job.moveToDelayed(
        retryAt,
        token
    );

    throw new DelayedError();
}


// ==========================================
// HANDLE EXHAUSTED RECOVERY LIMIT
// ==========================================

async function failAbandonedExecution(execution) {

    const errorMessage =
        "Maximum workflow recovery attempts exceeded";

    return Execution.db.transaction(
        async (session) => {

            const result = await Execution.updateOne(
                {
                    _id: execution._id,

                    status: "running",

                    claimToken: execution.claimToken,

                    leaseExpiresAt: {
                        $type: "date",
                        $lte: new Date()
                    },

                    recoveryCount: {
                        $gte: MAX_RECOVERY_COUNT
                    }
                },
                {
                    $set: {
                        status: "failed",

                        error: errorMessage,

                        completedAt: new Date(),

                        leaseExpiresAt: null
                    }
                },
                { session }
            );


            if (result.matchedCount !== 1) {

                return false;
            }


            // Mark unfinished tasks as failed

            await TaskExecution.updateMany(
                {
                    executionId: execution._id,

                    status: "running"
                },
                {
                    $set: {
                        status: "failed",

                        error: errorMessage,

                        completedAt: new Date()
                    }
                },
                { session }
            );

            return true;
        }
    );
}


// ==========================================
// WORKFLOW WORKER
// ==========================================

const worker = new Worker(
    "workflow-executions",

    async (job, token) => {

        if (job.name !== "execute-workflow") {

            throw new Error(
                "Unsupported job type"
            );
        }

        const { executionId } = job.data;

        console.log(
            "Processing execution:",
            executionId
        );


        // ==================================
        // NORMAL EXECUTION CLAIM
        // ==================================

        let execution = await claimExecution(
            executionId,
            workerId
        );


        // ==================================
        // RECOVER ABANDONED EXECUTION — NEW
        // ==================================

        if (!execution) {

            execution = await reclaimExecution(
                executionId,
                workerId
            );
        }


        // ==================================
        // HANDLE UNAVAILABLE EXECUTION
        // ==================================

        if (!execution) {

            const existing =
                await Execution.findById(executionId);

            if (!existing) {

                throw new Error(
                    "Execution not found"
                );
            }


            // Execution already completed

            if (existing.status === "completed") {

                return {
                    executionId,

                    status: "completed",

                    message: "Execution already completed"
                };
            }


            // Execution already failed

            if (existing.status === "failed") {

                throw new Error(
                    existing.error ||
                    "Workflow execution failed"
                );
            }


            // Handle queued execution race

            if (existing.status === "queued") {

                return deferJob(
                    job,
                    token,
                    existing
                );
            }


            if (existing.status === "running") {


                // Legacy executions without a lease
                // cannot be recovered automatically

                if (!existing.leaseExpiresAt) {

                    throw new Error(
                        "Running execution has no valid lease"
                    );
                }


                const leaseExpired =
                    new Date(
                        existing.leaseExpiresAt
                    ).getTime() <= Date.now();


                const recoveryExhausted =
                    existing.recoveryCount >=
                    MAX_RECOVERY_COUNT;


                // Recovery limit exhausted

                if (
                    leaseExpired &&
                    recoveryExhausted
                ) {

                    const failed =
                        await failAbandonedExecution(
                            existing
                        );

                    if (failed) {

                        throw new Error(
                            "Maximum workflow recovery attempts exceeded"
                        );
                    }
                }


                // Another worker may still own execution

                return deferJob(
                    job,
                    token,
                    existing
                );
            }

            throw new Error(
                "Execution cannot be claimed"
            );
        }


        console.log(
            "Execution claimed:",
            executionId
        );

        console.log(
            "Recovery count:",
            execution.recoveryCount ?? 0
        );

        console.log(
            "Lease expires at:",
            execution.leaseExpiresAt
        );


        // ==================================
        // START HEARTBEAT
        // ==================================

        const heartbeat = startHeartbeat(
            executionId,

            execution.claimToken
        );


        try {


            // Retrieve exact published version

            const version = await WorkflowVersion.findOne({
                workflowId: execution.workflowId,

                version: execution.version,

                status: "published"
            });

            if (!version) {

                throw new Error(
                    "Workflow version not found"
                );
            }


            heartbeat.signal.throwIfAborted();


            // ==================================
            // EXECUTE OR RESUME WORKFLOW
            // ==================================

            const result = await runExecution(
                execution,

                version,

                execution.input,

                {
                    signal: heartbeat.signal
                }
            );


            if (result.status === "failed") {

                throw new Error(
                    result.error ||
                    "Workflow execution failed"
                );
            }


            if (result.status !== "completed") {

                throw new Error(
                    "Unexpected execution status"
                );
            }


            return {
                executionId,

                status: result.status,

                recoveryCount:
                    result.recoveryCount ?? 0
            };


        } catch (error) {


            // ==================================
            // HANDLE OWNERSHIP LOSS
            // ==================================

            if (
                error instanceof LeaseLostError ||
                heartbeat.signal.aborted
            ) {

                console.warn(
                    "Worker lost execution ownership:",
                    executionId
                );

                await heartbeat.stop();

                const existing =
                    await Execution.findById(executionId);


                // Another worker may have completed it

                if (existing?.status === "completed") {

                    return {
                        executionId,

                        status: "completed"
                    };
                }


                if (existing?.status === "failed") {

                    throw new Error(
                        existing.error ||
                        "Workflow execution failed"
                    );
                }


                // Retry after current lease expires

                if (
                    existing?.status === "running" &&
                    existing.leaseExpiresAt
                ) {

                    return deferJob(
                        job,
                        token,
                        existing
                    );
                }

                throw error;
            }


            // ==================================
            // OWNERSHIP-AWARE FAILURE UPDATE
            // ==================================

            await Execution.updateOne(
                {
                    _id: executionId,

                    status: "running",

                    claimToken: execution.claimToken,

                    leaseExpiresAt: {
                        $gt: new Date()
                    }
                },
                {
                    $set: {
                        status: "failed",

                        error: error.message,

                        completedAt: new Date(),

                        leaseExpiresAt: null
                    }
                }
            );

            throw error;


        } finally {

            await heartbeat.stop();

            console.log(
                "Heartbeat stopped:",
                executionId
            );
        }
    },


    // ==================================
    // WORKER OPTIONS
    // ==================================

    {
        connection,

        concurrency,

        maxStalledCount: 2
    }
);


// ==========================================
// WORKER EVENTS
// ==========================================

worker.on("active", job => {

    console.log(
        "Workflow active:",
        job.id
    );
});


worker.on("stalled", jobId => {

    console.warn(
        "Stalled workflow detected:",
        jobId
    );
});


worker.on("completed", job => {

    console.log(
        "Workflow completed:",
        job.id
    );
});


worker.on("failed", (job, error) => {

    console.error(
        "Workflow failed:",
        job?.id,
        error.message
    );
});


worker.on("error", error => {

    console.error(
        "Worker error:",
        error.message
    );
});


// ==========================================
// GRACEFUL SHUTDOWN
// ==========================================

async function shutdown() {

    console.log("Shutting down worker...");

    await worker.close();

    await connection.quit();

    await mongoose.disconnect();
}

process.once("SIGINT", shutdown);

process.once("SIGTERM", shutdown);


// ==========================================
// WORKER STARTUP
// ==========================================

console.log("Workflow worker is running");

console.log("Worker process ID:", process.pid);