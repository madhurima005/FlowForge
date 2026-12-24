import "dotenv/config";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";

import { User } from "../models/index.js";
import redis from "../config/redis.js";

import {
    wrap,
    fail
} from "../middleware/common.js";

const router = Router();

const isProduction =
    process.env.NODE_ENV === "production";

const SESSION_TTL = 7 * 24 * 60 * 60;

const cookie = {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    path: "/"
};

const publicUser = (user) => ({
    id: String(user._id),
    name: user.name,
    email: user.email
});

// Register
router.post(
    "/register",
    wrap(async (req, res) => {
        const { name, email, password } = req.body;

        if (
            typeof name !== "string" ||
            !name.trim() ||
            typeof email !== "string" ||
            !/^\S+@\S+\.\S+$/.test(email.trim()) ||
            typeof password !== "string" ||
            Buffer.byteLength(password) < 8 ||
            Buffer.byteLength(password) > 72
        ) {
            throw fail(
                400,
                "Valid name, email and password (8–72 bytes) required"
            );
        }

        const user = await User.create({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password: await bcrypt.hash(password, 12)
        });

        res.status(201).json({
            user: publicUser(user)
        });
    })
);

// Login
router.post(
    "/login",
    wrap(async (req, res) => {
        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            throw fail(
                400,
                "Email and password required"
            );
        }

        const user = await User.findOne({
            email: email.trim().toLowerCase()
        }).select("+password");

        if (
            !user ||
            !await bcrypt.compare(
                password,
                user.password
            )
        ) {
            throw fail(401, "Invalid credentials");
        }

        // Remove previous session
        if (req.cookies.session) {
            await redis.del(
                `session-${req.cookies.session}`
            );
        }

        // Create new session
        const sessionId = randomUUID();

        const sessionUser = publicUser(user);

        await redis.set(
            `session-${sessionId}`,
            JSON.stringify(sessionUser),
            "EX",
            SESSION_TTL
        );

        res.cookie("session", sessionId, {
            ...cookie,
            maxAge: SESSION_TTL * 1000
        });

        res.json({
            user: sessionUser
        });
    })
);

// Logout
router.post(
    "/logout",
    wrap(async (req, res) => {
        if (req.cookies.session) {
            await redis.del(
                `session-${req.cookies.session}`
            );
        }

        res.clearCookie("session", cookie);

        res.json({
            message: "Logged out"
        });
    })
);

export default router;