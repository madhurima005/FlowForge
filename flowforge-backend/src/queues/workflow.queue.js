import { Queue } from "bullmq";
import {
    createProducerConnection
} from "../config/queueRedis.js";

export const producerConnection =
    createProducerConnection();

const workflowQueue = new Queue(
    "workflow-executions",
    {
        connection: producerConnection
    }
);

export default workflowQueue;