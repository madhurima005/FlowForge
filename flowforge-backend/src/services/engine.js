import { setTimeout as sleep } from "node:timers/promises";

import {
    Execution,
    TaskExecution
} from "../models/index.js";

import { fail } from "../middleware/common.js";
import { executeWithRetry } from "./retry.js";


// ==========================================
// EXECUTION CONFIGURATION
// ==========================================

const MAX_TASK_ATTEMPTS = 3;

const NODE_CONCURRENCY = Number(
    process.env.NODE_CONCURRENCY ?? 3
);

if (
    !Number.isInteger(NODE_CONCURRENCY) ||
    NODE_CONCURRENCY < 1 ||
    NODE_CONCURRENCY > 32
) {
    throw new Error(
        "NODE_CONCURRENCY must be between 1 and 32"
    );
}

const RECOVERABLE_NODE_TYPES = new Set([
    "trigger",
    "transform",
    "delay",
    "http"
]);


// ==========================================
// LEASE OWNERSHIP ERROR
// ==========================================

export class LeaseLostError extends Error {

    constructor(message = "Execution lease lost") {

        super(message);

        this.name = "LeaseLostError";
    }
}


// ==========================================
// OWNERSHIP VALIDATION
// ==========================================

function checkCancellation(signal) {

    if (signal?.aborted) {

        throw new LeaseLostError(
            "Execution ownership lost or cancelled"
        );
    }
}

function ownershipFilter(execution) {

    return {
        _id: execution._id,
        status: "running",
        claimToken: execution.claimToken,

        leaseExpiresAt: {
            $gt: new Date()
        }
    };
}


// ==========================================
// OWNERSHIP-AWARE TASK WRITES
// ==========================================

async function withOwnership(
    execution,
    signal,
    operation
) {

    checkCancellation(signal);

    return Execution.db.transaction(async (session) => {

        checkCancellation(signal);

        const result = await Execution.updateOne(
            ownershipFilter(execution),
            {
                $inc: {
                    __v: 1
                }
            },
            { session }
        );

        if (result.matchedCount !== 1) {

            throw new LeaseLostError();
        }

        const value = await operation(session);

        checkCancellation(signal);

        return value;
    });
}


// ==========================================
// UPDATE TASK SAFELY
// ==========================================

async function updateTask(
    execution,
    taskId,
    update,
    signal
) {

    return withOwnership(
        execution,
        signal,
        async (session) => {

            const result = await TaskExecution.updateOne(
                {
                    _id: taskId,
                    executionId: execution._id,
                    status: "running"
                },
                update,
                { session }
            );

            if (result.matchedCount !== 1) {

                throw new Error(
                    "Running task record not found"
                );
            }

            return result;
        }
    );
}


// ==========================================
// CREATE OR RECOVER TASK
// ==========================================

async function getOrCreateTask(
    execution,
    node,
    input,
    existingTask,
    signal
) {

    if (existingTask) {

        if (existingTask.status !== "running") {

            throw new Error(
                `Cannot resume task ${node.id} with status ${existingTask.status}`
            );
        }

        if (!(execution.recoveryCount > 0)) {

            throw new Error(
                `Task ${node.id} requires execution recovery`
            );
        }

        return withOwnership(
            execution,
            signal,
            async (session) => {

                const recoveredTask =
                    await TaskExecution.findOne(
                        {
                            _id: existingTask._id,
                            executionId: execution._id,
                            nodeId: node.id,
                            status: "running"
                        },
                        null,
                        { session }
                    );

                if (!recoveredTask) {

                    throw new Error(
                        "Interrupted task is unavailable"
                    );
                }

                console.log(
                    "Recovering interrupted node:",
                    node.id
                );

                console.log(
                    "Previous attempts:",
                    recoveredTask.attempts
                );

                return recoveredTask;
            }
        );
    }

    return withOwnership(
        execution,
        signal,
        async (session) => {

            const [createdTask] =
                await TaskExecution.create(
                    [
                        {
                            executionId: execution._id,
                            nodeId: node.id,
                            input,
                            status: "running",
                            attempts: 0,
                            startedAt: new Date()
                        }
                    ],
                    { session }
                );

            return createdTask;
        }
    );
}


// ==========================================
// DAG PLANNER — TOPOLOGICAL LEVELS
// ==========================================

export function plan(nodes, edges) {

    const map = new Map(
        nodes.map(n => [n.id, n])
    );

    if (!nodes.length || map.size !== nodes.length) {

        throw fail(
            400,
            "Nodes must be nonempty with unique IDs"
        );
    }

    const incoming = new Map(
        nodes.map(n => [n.id, []])
    );

    const outgoing = new Map(
        nodes.map(n => [n.id, []])
    );

    for (const edge of edges) {

        if (
            !map.has(edge.source) ||
            !map.has(edge.target)
        ) {

            throw fail(400, "Invalid edge");
        }

        incoming.get(edge.target).push(edge.source);

        outgoing.get(edge.source).push(edge.target);
    }

    const degrees = new Map(
        [...incoming].map(
            ([id, parents]) => [id, parents.length]
        )
    );

    let ready = nodes
        .filter(node => degrees.get(node.id) === 0)
        .map(node => node.id);

    const order = [];

    const levels = [];


    // Process one dependency level at a time

    while (ready.length) {

        const currentLevel = [];

        const nextLevel = [];

        for (const id of ready) {

            const node = map.get(id);

            order.push(node);

            currentLevel.push(node);

            for (const target of outgoing.get(id)) {

                degrees.set(
                    target,
                    degrees.get(target) - 1
                );

                if (degrees.get(target) === 0) {

                    nextLevel.push(target);
                }
            }
        }

        levels.push(currentLevel);

        ready = nextLevel;
    }


    // Cycle detection

    if (order.length !== nodes.length) {

        throw fail(
            400,
            "Workflow contains a cycle"
        );
    }


    // Preserve previous planner functionality

    return {
        order,
        incoming,
        levels
    };
}


// ==========================================
// NODE EXECUTION
// ==========================================

async function executeNode(
    node,
    input,
    signal
) {

    checkCancellation(signal);

    const config = node.config || {};

    switch (node.type) {


        // TRIGGER NODE

        case "trigger":

            return input;


        // TRANSFORM NODE

        case "transform":

            return {
                ...(input && typeof input === "object"
                    ? input
                    : {}),
                ...(config.values || {})
            };


        // DELAY NODE

        case "delay": {

            const duration = config.duration ?? 1000;

            if (
                !Number.isInteger(duration) ||
                duration < 0 ||
                duration > 10000
            ) {

                throw new Error(
                    "Delay must be between 0 and 10000 milliseconds"
                );
            }

            await sleep(
                duration,
                undefined,
                { signal }
            );

            return input;
        }


        // HTTP NODE

        case "http": {

            const allowed = (
                process.env.ALLOWED_HTTP_URLS || ""
            )
                .split(",")
                .map(x => x.trim());

            if (
                typeof config.url !== "string" ||
                !allowed.includes(config.url) ||
                !config.url.startsWith("https://")
            ) {

                throw new Error(
                    "HTTP URL not allowed"
                );
            }

            const timeoutSignal =
                AbortSignal.timeout(10000);

            const requestSignal = signal
                ? AbortSignal.any([
                    signal,
                    timeoutSignal
                ])
                : timeoutSignal;

            const response = await fetch(config.url, {
                method: "GET",
                redirect: "error",
                signal: requestSignal
            });

            if (!response.ok) {

                const error = new Error(
                    `HTTP ${response.status}`
                );

                error.retryable = [
                    500,
                    502,
                    503,
                    504
                ].includes(response.status);

                await response.body?.cancel()
                    .catch(() => {});

                throw error;
            }

            if (!response.body) {

                return null;
            }

            const reader = response.body.getReader();

            let size = 0;

            const chunks = [];

            try {

                while (true) {

                    checkCancellation(signal);

                    const { done, value } =
                        await reader.read();

                    if (done) break;

                    size += value.length;

                    if (size > 1048576) {

                        throw new Error(
                            "Response too large"
                        );
                    }

                    chunks.push(Buffer.from(value));
                }

            } finally {

                await reader.cancel().catch(() => {});

                reader.releaseLock();
            }

            const text = Buffer.concat(chunks).toString();

            try {

                return JSON.parse(text);

            } catch {

                return text;
            }
        }


        // UNSUPPORTED NODE

        default:

            throw new Error(
                `Unsupported node type: ${node.type}`
            );
    }
}


// ==========================================
// EXECUTE ONE WORKFLOW TASK
// ==========================================

async function executeWorkflowTask(
    execution,
    node,
    input,
    signal
) {

    checkCancellation(signal);


    // Detect existing checkpoint

    const existingTask =
        await TaskExecution.findOne({
            executionId: execution._id,
            nodeId: node.id
        });


    // Reuse completed output

    if (existingTask?.status === "completed") {

        console.log(
            "Skipping completed node:",
            node.id
        );

        return existingTask.output === undefined
            ? null
            : existingTask.output;
    }


    // Create or recover task

    const task = await getOrCreateTask(
        execution,
        node,
        input,
        existingTask,
        signal
    );


    try {

        if (
            existingTask &&
            !RECOVERABLE_NODE_TYPES.has(node.type)
        ) {

            throw new Error(
                `Automatic recovery is not supported for ${node.type} nodes`
            );
        }


        // Preserve retry budget

        const previousAttempts =
            task.attempts ?? 0;

        if (
            !Number.isInteger(previousAttempts) ||
            previousAttempts < 0
        ) {

            throw new Error(
                "Invalid task attempt count"
            );
        }

        const remainingAttempts =
            MAX_TASK_ATTEMPTS - previousAttempts;

        if (remainingAttempts <= 0) {

            throw new Error(
                `Maximum attempts exhausted for ${node.id}`
            );
        }


        // Preserve recovered task input

        const taskInput = existingTask
            ? (
                task.input === undefined
                    ? null
                    : task.input
            )
            : input;


        // Execute with retries

        const rawOutput = await executeWithRetry(

            async () => {

                checkCancellation(signal);

                await updateTask(
                    execution,
                    task._id,
                    {
                        $inc: {
                            attempts: 1
                        }
                    },
                    signal
                );

                checkCancellation(signal);

                console.log(
                    "Executing node:",
                    node.id
                );

                return await executeNode(
                    node,
                    taskInput,
                    signal
                );
            },

            {
                maxAttempts: remainingAttempts,
                baseDelay: 1000
            }
        );


        // Normalize missing output

        const output = rawOutput === undefined
            ? null
            : rawOutput;


        // Mark task completed

        await updateTask(
            execution,
            task._id,
            {
                $set: {
                    status: "completed",
                    output,
                    completedAt: new Date()
                }
            },
            signal
        );

        return output;


    } catch (error) {

        if (
            error instanceof LeaseLostError ||
            signal?.aborted
        ) {

            throw error;
        }


        // Mark task failed

        await updateTask(
            execution,
            task._id,
            {
                $set: {
                    status: "failed",
                    error: error.message,
                    completedAt: new Date()
                }
            },
            signal
        );

        throw error;
    }
}


// ==========================================
// RESOLVE NODE INPUT
// ==========================================

function resolveInput(
    node,
    incoming,
    outputs,
    initialInput
) {

    const parents = incoming.get(node.id);

    if (parents.length === 0) {

        return initialInput === undefined
            ? {}
            : initialInput;
    }

    for (const parent of parents) {

        if (!outputs.has(parent)) {

            throw new Error(
                `Dependency ${parent} has not completed`
            );
        }
    }

    if (parents.length === 1) {

        return outputs.get(parents[0]);
    }

    return Object.fromEntries(
        parents.map(id => [
            id,
            outputs.get(id)
        ])
    );
}


// ==========================================
// FINALIZE EXECUTION SAFELY
// ==========================================

async function finalizeExecution(
    execution,
    status,
    data,
    signal
) {

    checkCancellation(signal);

    const completed = await Execution.findOneAndUpdate(
        ownershipFilter(execution),
        {
            $set: {
                ...data,
                status,
                completedAt: new Date(),
                leaseExpiresAt: null
            }
        },
        {
            new: true
        }
    );

    if (!completed) {

        throw new LeaseLostError(
            "Cannot finalize execution without ownership"
        );
    }

    return completed;
}


// ==========================================
// PARALLEL WORKFLOW EXECUTION ENGINE
// ==========================================

export async function runExecution(
    execution,
    version,
    initialInput,
    { signal } = {}
) {

    if (!execution.claimToken) {

        throw new LeaseLostError(
            "Execution must have a valid claim token"
        );
    }

    const outputs = new Map();

    let executionResult;

    try {

        const {
            order,
            incoming,
            levels
        } = plan(
            version.nodes,
            version.edges
        );

        console.log(
            "Execution levels:",
            levels.length
        );

        console.log(
            "Node concurrency:",
            NODE_CONCURRENCY
        );


        // Execute levels sequentially

        for (let i = 0; i < levels.length; i++) {

            checkCancellation(signal);

            const level = levels[i];

            console.log(
                `Processing level ${i + 1}:`,
                level.map(node => node.id)
            );


            // Split level into bounded parallel batches

            for (
                let start = 0;
                start < level.length;
                start += NODE_CONCURRENCY
            ) {

                checkCancellation(signal);

                const batch = level.slice(
                    start,
                    start + NODE_CONCURRENCY
                );


                // Execute independent nodes concurrently

                const results = await Promise.allSettled(

                    batch.map(async (node) => {

                        const input = resolveInput(
                            node,
                            incoming,
                            outputs,
                            initialInput
                        );

                        const output =
                            await executeWorkflowTask(
                                execution,
                                node,
                                input,
                                signal
                            );

                        return {
                            nodeId: node.id,
                            output
                        };
                    })
                );


                // Wait for every active task to settle

                for (const result of results) {

                    if (result.status === "fulfilled") {

                        outputs.set(
                            result.value.nodeId,
                            result.value.output
                        );
                    }
                }


                // Prioritize ownership-loss errors

                const ownershipFailure = results.find(
                    result =>
                        result.status === "rejected" &&
                        result.reason instanceof LeaseLostError
                );

                if (ownershipFailure) {

                    throw ownershipFailure.reason;
                }

                checkCancellation(signal);


                // Stop subsequent batches if a task failed

                const failedTask = results.find(
                    result => result.status === "rejected"
                );

                if (failedTask) {

                    throw failedTask.reason;
                }
            }

            console.log(
                `Level ${i + 1} completed`
            );
        }


        // Deterministic result ordering

        executionResult = Object.fromEntries(
            order.map(node => [
                node.id,
                outputs.get(node.id)
            ])
        );


    } catch (error) {

        if (
            error instanceof LeaseLostError ||
            signal?.aborted
        ) {

            console.warn(
                "Execution interrupted due to ownership loss:",
                execution._id
            );

            throw error;
        }

        return finalizeExecution(
            execution,
            "failed",
            {
                error: error.message
            },
            signal
        );
    }


    // Mark workflow completed

    return finalizeExecution(
        execution,
        "completed",
        {
            result: executionResult
        },
        signal
    );
}