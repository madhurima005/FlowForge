import "dotenv/config";
import Redis from "ioredis";

const redisUrl =
    process.env.REDIS_URL || "redis://127.0.0.1:6379";

export const createProducerConnection = () =>
    new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false
    });

export const createWorkerConnection = () =>
    new Redis(redisUrl, {
        maxRetriesPerRequest: null
    });