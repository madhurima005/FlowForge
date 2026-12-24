import "dotenv/config";
import Redis from "ioredis";

const redisUrl =
    process.env.REDIS_URL || "redis://127.0.0.1:6379";

if (
    process.env.NODE_ENV === "production" &&
    !process.env.REDIS_URL
) {
    throw new Error(
        "REDIS_URL is required in production"
    );
}

const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
    connectTimeout: 10000
});

redis.on("ready", () => {
    console.log("[Redis] Session Redis ready");
});

redis.on("error", (error) => {
    console.error(
        "[Redis] Session Redis error:",
        error.message
    );
});

redis.on("reconnecting", () => {
    console.warn("[Redis] Session Redis reconnecting");
});

export default redis;