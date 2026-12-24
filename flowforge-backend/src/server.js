import "dotenv/config";
import mongoose from "mongoose";
import app from "./app.js";
import redis from "./config/redis.js";

import {
    User,
    WorkflowVersion,
    TaskExecution
} from "./models/index.js";

const PORT = process.env.PORT || 5000;

const isProduction =
    process.env.NODE_ENV === "production";

async function startServer() {
    try {
        if (isProduction) {
            const requiredVariables = [
                "MONGO_URI",
                "REDIS_URL",
                "CLIENT_URL"
            ];

            for (const variable of requiredVariables) {
                if (!process.env[variable]) {
                    throw new Error(
                        `${variable} is required in production`
                    );
                }
            }
        }

        await mongoose.connect(
            process.env.MONGO_URI ||
            "mongodb://127.0.0.1:27017/flowforge"
        );

        console.log("[Database] MongoDB connected");

        await redis.ping();

        console.log("[Redis] Connection verified");

        await Promise.all([
            User.init(),
            WorkflowVersion.init(),
            TaskExecution.init()
        ]);

        console.log("[Database] Indexes initialized");

        app.listen(PORT, "0.0.0.0", () => {
            console.log(
                `[API] FlowForge running on port ${PORT}`
            );
        });

    } catch (error) {
        console.error(
            "[Startup] Failed:",
            error.message
        );

        process.exit(1);
    }
}

startServer();