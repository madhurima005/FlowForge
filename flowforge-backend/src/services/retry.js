const sleep = (ms) => {
    return new Promise(resolve => setTimeout(resolve, ms));
};

export async function executeWithRetry(
    taskFunction,
    {
        maxAttempts = 3,
        baseDelay = 1000
    } = {}
) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {

        try {

            console.log(`Task attempt: ${attempt}`);

            return await taskFunction();

        } catch (error) {

            console.error(
                `Attempt ${attempt} failed:`,
                error.message
            );

            if (
                attempt === maxAttempts ||
                error.retryable !== true
            ) {
                throw error;
            }

            const delay = baseDelay * Math.pow(2, attempt - 1);

            console.log(`Retrying in ${delay}ms`);

            await sleep(delay);
        }
    }
}