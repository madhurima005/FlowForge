import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import auth from "./routes/auth.js";
import workflows from "./routes/workflows.js";

import {
    protect,
    errorHandler
} from "./middleware/common.js";

const app = express();

const isProduction =
    process.env.NODE_ENV === "production";

const clientOrigin = new URL(
    process.env.CLIENT_URL ||
    "http://localhost:5173"
).origin;

if (isProduction) {
    app.set("trust proxy", 1);
}

app.disable("x-powered-by");

app.use(
    cors({
        origin: clientOrigin,
        credentials: true
    })
);

app.use(
    express.json({
        limit: "256kb"
    })
);

app.use(cookieParser());

// Cross-origin request protection
app.use((req, res, next) => {
    const safeMethods = [
        "GET",
        "HEAD",
        "OPTIONS"
    ];

    const requestOrigin = req.get("origin");

    if (
        !safeMethods.includes(req.method) &&
        requestOrigin &&
        requestOrigin !== clientOrigin
    ) {
        return res.status(403).json({
            message: "Origin not allowed"
        });
    }

    next();
});

// Render health check
app.get("/health", (req, res) => {
    res.status(200).json({
        status: "ok"
    });
});

// Authentication
app.use("/api/auth", auth);

// Current user
app.get("/api/me", protect, (req, res) => {
    res.json(req.user);
});

// Workflow routes
app.use("/api/workflows", workflows);

// Unknown routes
app.use((req, res) => {
    res.status(404).json({
        message: "Not found"
    });
});

app.use(errorHandler);

export default app;