import test from "node:test";
import assert from "node:assert/strict";

import {
    Execution,
    TaskExecution
} from "../src/models/index.js";

import {
    runExecution,
    LeaseLostError
} from "../src/services/engine.js";


// ==========================================
// TEST FIXTURE
// ==========================================

function setup(t, options = {}) {

    const url = "https://example.com/test";

    const previousAllowedUrls =
        process.env.ALLOWED_HTTP_URLS;

    process.env.ALLOWED_HTTP_URLS = url;

    t.after(() => {

        if (previousAllowedUrls === undefined) {

            delete process.env.ALLOWED_HTTP_URLS;

        } else {

            process.env.ALLOWED_HTTP_URLS =
                previousAllowedUrls;
        }
    });


    // Simulated database state

    const state = {

        apiCalls: 0,

        createdTasks: 0,

        terminalWrites: 0,

        transactions: 0,

        tasks: new Map(),

        execution: {

            _id: "execution-test",

            status: "running",

            workerId: "worker-1",

            claimToken: "claim-token-1",

            leaseExpiresAt: new Date(
                Date.now() + 60000
            ),

            __v: 0
        }
    };


    const session = {
        id: "mock-session"
    };


    // ==================================
    // SIMULATE OWNERSHIP VALIDATION
    // ==================================

    function ownsExecution(filter) {

        return (
            state.execution._id === filter._id &&

            state.execution.status === filter.status &&

            state.execution.claimToken ===
                filter.claimToken &&

            state.execution.leaseExpiresAt
                instanceof Date &&

            state.execution.leaseExpiresAt >
                filter.leaseExpiresAt.$gt
        );
    }


    // ==================================
    // MOCK MONGODB TRANSACTION
    // ==================================

    t.mock.method(
        Execution.db,
        "transaction",
        async (callback) => {

            state.transactions++;

            return await callback(session);
        }
    );


    // ==================================
    // MOCK EXECUTION OWNERSHIP UPDATE
    // ==================================

    t.mock.method(
        Execution,
        "updateOne",
        async (filter, update, config) => {

            assert.equal(
                config.session,
                session
            );

            if (!ownsExecution(filter)) {

                return {
                    matchedCount: 0,
                    modifiedCount: 0
                };
            }

            if (update.$inc?.__v) {

                state.execution.__v +=
                    update.$inc.__v;
            }

            return {
                matchedCount: 1,
                modifiedCount: 1
            };
        }
    );


    // ==================================
    // MOCK EXECUTION FINALIZATION
    // ==================================

    t.mock.method(
        Execution,
        "findOneAndUpdate",
        async (filter, update) => {

            if (!ownsExecution(filter)) {
                return null;
            }

            Object.assign(
                state.execution,
                update.$set
            );

            state.terminalWrites++;

            return structuredClone(state.execution);
        }
    );


    // ==================================
    // MOCK TASK LOOKUP
    // ==================================

    t.mock.method(
        TaskExecution,
        "findOne",
        async (filter) => {

            const task = state.tasks.get(
                filter.nodeId
            );

            if (
                !task ||
                task.executionId !== filter.executionId
            ) {

                return null;
            }

            return structuredClone(task);
        }
    );


    // ==================================
    // MOCK TASK CREATION
    // ==================================

    t.mock.method(
        TaskExecution,
        "create",
        async (documents, config) => {

            assert.equal(
                config.session,
                session
            );

            return documents.map(data => {

                if (state.tasks.has(data.nodeId)) {

                    throw new Error(
                        "Duplicate task record"
                    );
                }

                state.createdTasks++;

                const task = {
                    ...data,
                    _id: data.nodeId
                };

                state.tasks.set(
                    task._id,
                    task
                );

                return structuredClone(task);
            });
        }
    );


    // ==================================
    // MOCK TASK UPDATES
    // ==================================

    t.mock.method(
        TaskExecution,
        "updateOne",
        async (filter, update, config) => {

            assert.equal(
                config.session,
                session
            );

            const task = state.tasks.get(
                filter._id
            );

            if (
                !task ||
                task.status !== filter.status ||
                task.executionId !== filter.executionId
            ) {

                return {
                    matchedCount: 0,
                    modifiedCount: 0
                };
            }


            if (update.$inc?.attempts) {

                task.attempts +=
                    update.$inc.attempts;
            }

            if (update.$set) {

                Object.assign(
                    task,
                    update.$set
                );
            }

            return {
                matchedCount: 1,
                modifiedCount: 1
            };
        }
    );


    // ==================================
    // MOCK EXTERNAL HTTP API
    // ==================================

    t.mock.method(
        globalThis,
        "fetch",
        async () => {

            state.apiCalls++;

            if (options.onFetch) {

                return options.onFetch(state);
            }


            // First two attempts fail

            if (state.apiCalls < 3) {

                return new Response(
                    "Service unavailable",
                    {
                        status: 503
                    }
                );
            }


            // Third attempt succeeds

            return new Response(
                JSON.stringify({
                    message: "API recovered"
                }),
                {
                    status: 200
                }
            );
        }
    );


    // ==================================
    // WORKFLOW DEFINITION
    // ==================================

    const version = {

        nodes: [
            {
                id: "trigger-1",
                type: "trigger",
                config: {}
            },

            {
                id: "http-1",
                type: "http",
                config: {
                    url
                }
            }
        ],

        edges: [
            {
                source: "trigger-1",
                target: "http-1"
            }
        ]
    };


    return {
        state,
        version
    };
}


// ==========================================
// TEST 1 — AUTOMATIC RETRY AND CHECKPOINT REUSE
// ==========================================

test(
    "Workflow retries HTTP failures and reuses completed checkpoints",
    async (t) => {

        const { state, version } = setup(t);

        const execution = structuredClone(
            state.execution
        );


        // First execution

        const result = await runExecution(
            execution,
            version,
            {}
        );


        // Verify successful recovery

        assert.equal(
            result.status,
            "completed"
        );

        assert.equal(
            state.apiCalls,
            3
        );

        assert.equal(
            state.createdTasks,
            2
        );

        assert.equal(
            state.tasks.get("trigger-1").attempts,
            1
        );

        assert.equal(
            state.tasks.get("http-1").attempts,
            3
        );

        assert.equal(
            state.tasks.get("http-1").status,
            "completed"
        );

        assert.deepEqual(
            result.result["http-1"],
            {
                message: "API recovered"
            }
        );

        assert.equal(
            state.execution.leaseExpiresAt,
            null
        );

        console.log(
            "Automatic retry assertions passed"
        );


        // Save previous output

        const originalResult = structuredClone(
            result.result
        );


        // Simulate a recovered execution whose tasks
        // completed before workflow finalization

        state.execution.status = "running";

        state.execution.workerId = "worker-2";

        state.execution.claimToken = "claim-token-2";

        state.execution.leaseExpiresAt = new Date(
            Date.now() + 60000
        );

        delete state.execution.result;

        delete state.execution.completedAt;


        const recoveredExecution = structuredClone(
            state.execution
        );


        // Replay using the new ownership token

        const replayed = await runExecution(
            recoveredExecution,
            version,
            {}
        );


        // Verify no additional task execution

        assert.equal(
            replayed.status,
            "completed"
        );

        assert.equal(
            state.apiCalls,
            3
        );

        assert.equal(
            state.createdTasks,
            2
        );

        assert.equal(
            state.tasks.get("trigger-1").attempts,
            1
        );

        assert.equal(
            state.tasks.get("http-1").attempts,
            3
        );

        assert.deepEqual(
            replayed.result,
            originalResult
        );

        assert.equal(
            state.terminalWrites,
            2
        );

        console.log(
            "Checkpoint reuse assertions passed"
        );
    }
);


// ==========================================
// TEST 2 — REJECT OUTDATED WORKER
// ==========================================

test(
    "Worker with an outdated claim token cannot create tasks",
    async (t) => {

        const { state, version } = setup(t);

        const outdatedExecution = structuredClone(
            state.execution
        );


        // Simulate another worker acquiring ownership

        state.execution.workerId = "worker-2";

        state.execution.claimToken = "claim-token-2";


        // Old worker must be rejected

        await assert.rejects(

            runExecution(
                outdatedExecution,
                version,
                {}
            ),

            LeaseLostError
        );


        assert.equal(
            state.createdTasks,
            0
        );

        assert.equal(
            state.apiCalls,
            0
        );

        assert.equal(
            state.terminalWrites,
            0
        );

        assert.equal(
            state.execution.status,
            "running"
        );

        assert.equal(
            state.execution.claimToken,
            "claim-token-2"
        );

        console.log(
            "Outdated worker rejected successfully"
        );
    }
);


// ==========================================
// TEST 3 — OWNERSHIP LOST DURING HTTP EXECUTION
// ==========================================

test(
    "Worker cannot save a task result after losing ownership",
    async (t) => {

        const { state, version } = setup(t, {

            onFetch: (state) => {


                // Simulate ownership takeover during HTTP call

                state.execution.workerId = "worker-2";

                state.execution.claimToken = "claim-token-2";


                return new Response(
                    JSON.stringify({
                        message: "HTTP request completed"
                    }),
                    {
                        status: 200
                    }
                );
            }
        });


        const execution = structuredClone(
            state.execution
        );


        await assert.rejects(

            runExecution(
                execution,
                version,
                {}
            ),

            LeaseLostError
        );


        // Trigger completed before ownership loss

        assert.equal(
            state.tasks.get("trigger-1").status,
            "completed"
        );


        // Old worker could not save the HTTP result

        assert.equal(
            state.tasks.get("http-1").status,
            "running"
        );

        assert.equal(
            state.tasks.get("http-1").output,
            undefined
        );


        // Old worker could not finalize execution

        assert.equal(
            state.terminalWrites,
            0
        );

        assert.equal(
            state.execution.claimToken,
            "claim-token-2"
        );

        assert.equal(
            state.execution.status,
            "running"
        );

        assert.equal(
            state.apiCalls,
            1
        );

        console.log(
            "Stale worker result successfully rejected"
        );
    }
);