import "dotenv/config";
import Redis from "ioredis";

const redisUrl =
    process.env.REDIS_URL || "redis://127.0.0.1:6379";

export const createProducerConnection = () => {
    const connection = new Redis(redisUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 10000
    });

    connection.on("ready", () => {
        console.log("[Redis] Producer connected");
    });

    connection.on("error", (error) => {
        console.error("[Redis] Producer error:", error.message);
    });

    return connection;
};

export const createWorkerConnection = () => {
    const connection = new Redis(redisUrl, {
        maxRetriesPerRequest: null,
        connectTimeout: 10000
    });

    connection.on("ready", () => {
        console.log("[Redis] Worker connected");
    });

    connection.on("error", (error) => {
        console.error("[Redis] Worker error:", error.message);
    });

    return connection;
};