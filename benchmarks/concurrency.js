import "dotenv/config";
import { setTimeout as sleep } from "node:timers/promises";

const BASE_URL = "http://127.0.0.1:5000/api";

const WORKFLOW_ID = process.env.BENCHMARK_WORKFLOW_ID;
const EMAIL = process.env.BENCHMARK_EMAIL;
const PASSWORD = process.env.BENCHMARK_PASSWORD;

const TOTAL_JOBS = 6;

if (!WORKFLOW_ID || !EMAIL || !PASSWORD) {
    throw new Error("Missing benchmark configuration");
}

let cookie;


// ==========================================
// LOGIN
// ==========================================

async function login() {

    const response = await fetch(
        `${BASE_URL}/auth/login`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                email: EMAIL,
                password: PASSWORD
            }),
            signal: AbortSignal.timeout(5000)
        }
    );

    if (!response.ok) {
        throw new Error("Benchmark login failed");
    }

    cookie = response.headers
        .get("set-cookie")
        ?.split(";")[0];

    if (!cookie) {
        throw new Error("Session cookie not received");
    }

    console.log("Benchmark login successful");
}


// ==========================================
// SUBMIT WORKFLOW
// ==========================================

async function submitWorkflow(index) {

    const start = performance.now();

    const response = await fetch(
        `${BASE_URL}/workflows/${WORKFLOW_ID}/execute`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Cookie: cookie
            },
            body: JSON.stringify({
                input: {
                    benchmarkJob: index
                }
            }),
            signal: AbortSignal.timeout(5000)
        }
    );

    const data = await response.json();

    if (response.status !== 202) {
        throw new Error(
            `Job ${index} submission failed: ${response.status}`
        );
    }

    return {
        executionId: data.executionId,
        latency: performance.now() - start
    };
}


// ==========================================
// WAIT FOR EXECUTION COMPLETION
// ==========================================

async function waitForExecution(executionId) {

    const deadline = Date.now() + 90000;

    while (Date.now() < deadline) {

        const response = await fetch(
            `${BASE_URL}/workflows/${WORKFLOW_ID}/executions/${executionId}`,
            {
                headers: {
                    Cookie: cookie
                },
                signal: AbortSignal.timeout(5000)
            }
        );

        if (!response.ok) {
            throw new Error(
                `Failed to retrieve execution: ${executionId}`
            );
        }

        const data = await response.json();

        const status = data.execution.status;

        if (
            status === "completed" ||
            status === "failed"
        ) {
            return status;
        }

        await sleep(200);
    }

    return "timeout";
}


// ==========================================
// RUN BENCHMARK
// ==========================================

async function benchmark() {

    await login();

    console.log(`Submitting ${TOTAL_JOBS} workflows...`);

    const start = performance.now();

    const jobs = await Promise.all(
        Array.from(
            { length: TOTAL_JOBS },
            (_, i) => submitWorkflow(i + 1)
        )
    );

    const results = await Promise.all(
        jobs.map(job =>
            waitForExecution(job.executionId)
        )
    );

    const totalTime = (performance.now() - start) / 1000;

    const successful = results.filter(
        status => status === "completed"
    ).length;

    const failed = results.filter(
        status => status === "failed"
    ).length;

    const timedOut = results.filter(
        status => status === "timeout"
    ).length;

    const avgLatency =
        jobs.reduce((sum, job) => sum + job.latency, 0)
        / jobs.length;

    console.table({
        totalJobs: TOTAL_JOBS,
        successful,
        failed,
        timedOut,
        batchTime: `${totalTime.toFixed(2)} seconds`,
        averageApiLatency: `${avgLatency.toFixed(2)} ms`,
        throughput: `${(successful / totalTime).toFixed(2)} jobs/sec`,
        successRate: `${(successful / TOTAL_JOBS * 100).toFixed(2)}%`
    });
}

benchmark().catch(error => {
    console.error("Benchmark failed:", error);
    console.error("Error cause:", error.cause);
    process.exitCode = 1;
});