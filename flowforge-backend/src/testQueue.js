import workflowQueue, {
    producerConnection
} from "./queues/workflow.queue.js";

try {
    await workflowQueue.waitUntilReady();

    const job = await workflowQueue.add(
        "connection-test",
        {
            workflowName: "Customer Signup"
        },
        {
            removeOnComplete: true
        }
    );

    console.log("Job added:", job.id);

} finally {
    await workflowQueue.close();
    await producerConnection.quit();
}