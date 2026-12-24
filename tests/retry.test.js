import test from "node:test";
import assert from "node:assert/strict";

import { executeWithRetry } from "../src/services/retry.js";

test("Retries temporary failures and eventually succeeds", async () => {

    let count = 0;

    const result = await executeWithRetry(async () => {

        count++;

        if (count < 3) {
            const error = new Error("Temporary API failure");

            error.retryable = true;

            throw error;
        }

        return "Success";

    }, {
        maxAttempts: 3,
        baseDelay: 10
    });

    assert.equal(result, "Success");
    assert.equal(count, 3);
});

test("Does not retry permanent failures", async () => {

    let count = 0;

    await assert.rejects(
        executeWithRetry(async () => {
            count++;
            throw new Error("Invalid configuration");
        }),
        /Invalid configuration/
    );

    assert.equal(count, 1);
});