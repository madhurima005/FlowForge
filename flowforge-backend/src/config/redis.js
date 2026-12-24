import "dotenv/config";
import Redis from "ioredis";

const redis = new Redis(
    process.env.REDIS_URL ||
    "redis://127.0.0.1:6379",
    {
        maxRetriesPerRequest: 1,

        lazyConnect: true
    }
);

redis.on("connect", () => {

    console.log("Session Redis connected");
});

redis.on("error", (error) => {

    console.error(
        "Session Redis error:",
        error.message
    );
});

export default redis;