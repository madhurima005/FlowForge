import crypto from "node:crypto";
import os from "node:os";

import { Execution } from "../models/index.js";


// ==========================================
// LEASE CONFIGURATION
// ==========================================

export const LEASE_DURATION = 60 * 1000;

export const HEARTBEAT_INTERVAL = 10 * 1000;

export const MAX_RECOVERY_COUNT = 1;


// ==========================================
// GENERATE UNIQUE WORKER ID
// ==========================================

export function createWorkerId() {

    return `${os.hostname()}-${process.pid}-${crypto.randomUUID()}`;
}


// ==========================================
// ATOMIC EXECUTION CLAIM
// ==========================================

export async function claimExecution(
    executionId,
    workerId
) {

    const now = new Date();

    const claimToken = crypto.randomUUID();

    const leaseExpiresAt = new Date(
        now.getTime() + LEASE_DURATION
    );

    const execution = await Execution.findOneAndUpdate(
        {
            _id: executionId,
            status: "queued"
        },
        {
            $set: {
                status: "running",
                workerId,
                claimToken,
                heartbeatAt: now,
                leaseExpiresAt,
                startedAt: now
            }
        },
        {
            new: true
        }
    );

    return execution;
}


// ==========================================
// RECLAIM ABANDONED EXECUTION — NEW
// ==========================================

export async function reclaimExecution(
    executionId,
    workerId
) {

    const now = new Date();

    const claimToken = crypto.randomUUID();

    const leaseExpiresAt = new Date(
        now.getTime() + LEASE_DURATION
    );


    // Atomically claim expired execution

    const execution = await Execution.findOneAndUpdate(
        {
            _id: executionId,

            status: "running",

            leaseExpiresAt: {
                $type: "date",
                $lte: now
            },

            $or: [
                {
                    recoveryCount: {
                        $lt: MAX_RECOVERY_COUNT
                    }
                },
                {
                    recoveryCount: {
                        $exists: false
                    }
                }
            ]
        },
        {
            $set: {
                workerId,
                claimToken,
                heartbeatAt: now,
                leaseExpiresAt
            },

            $inc: {
                recoveryCount: 1
            }
        },
        {
            new: true
        }
    );


    if (execution) {

        console.log(
            "Abandoned execution reclaimed:",
            executionId
        );

        console.log(
            "New worker:",
            workerId
        );

        console.log(
            "Recovery count:",
            execution.recoveryCount
        );
    }

    return execution;
}


// ==========================================
// RENEW EXECUTION LEASE
// ==========================================

export async function renewLease(
    executionId,
    claimToken
) {

    const now = new Date();

    const leaseExpiresAt = new Date(
        now.getTime() + LEASE_DURATION
    );

    const result = await Execution.updateOne(
        {
            _id: executionId,

            status: "running",

            claimToken,

            leaseExpiresAt: {
                $gt: now
            }
        },
        {
            $set: {
                heartbeatAt: now,
                leaseExpiresAt
            }
        }
    );

    return result.matchedCount === 1;
}


// ==========================================
// AUTOMATIC HEARTBEAT
// ==========================================

export function startHeartbeat(
    executionId,
    claimToken
) {

    let stopped = false;

    let timer;

    let inFlight = Promise.resolve();

    const controller = new AbortController();


    // Schedule next heartbeat

    function schedule() {

        timer = setTimeout(() => {

            inFlight = heartbeat();

        }, HEARTBEAT_INTERVAL);
    }


    // Renew worker ownership

    async function heartbeat() {

        try {

            const renewed = await renewLease(
                executionId,
                claimToken
            );


            if (!renewed) {

                stopped = true;

                controller.abort(
                    new Error("Execution lease lost")
                );

                console.warn(
                    "Execution lease lost:",
                    executionId
                );

                return;
            }

            console.log(
                "Heartbeat renewed:",
                executionId
            );

        } catch (error) {

            stopped = true;

            controller.abort(error);

            console.error(
                "Heartbeat error:",
                error.message
            );

        } finally {

            if (!stopped) {
                schedule();
            }
        }
    }


    // Start heartbeat scheduling

    schedule();


    // Return heartbeat controls

    return {

        signal: controller.signal,

        async stop() {

            stopped = true;

            clearTimeout(timer);

            await inFlight;
        }
    };
}