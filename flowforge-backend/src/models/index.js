import mongoose from "mongoose";

const { Schema, model } = mongoose;

const oid = Schema.Types.ObjectId;
const mixed = Schema.Types.Mixed;


// ==========================================
// NODE SCHEMA
// ==========================================

const node = new Schema(
    {
        id: { type: String, required: true },
        type: { type: String, required: true },
        name: String,
        config: {
            type: mixed,
            default: () => ({})
        }
    },
    { _id: false }
);


// ==========================================
// EDGE SCHEMA
// ==========================================

const edge = new Schema(
    {
        source: { type: String, required: true },
        target: { type: String, required: true }
    },
    { _id: false }
);


// ==========================================
// USER MODEL
// ==========================================

export const User = model(
    "User",
    new Schema(
        {
            name: {
                type: String,
                required: true
            },

            email: {
                type: String,
                required: true,
                unique: true,
                lowercase: true,
                trim: true
            },

            password: {
                type: String,
                required: true,
                select: false
            }
        },
        { timestamps: true }
    )
);


// ==========================================
// WORKFLOW MODEL
// ==========================================

const workflow = new Schema(
    {
        name: {
            type: String,
            required: true
        },

        description: String,

        owner: {
            type: oid,
            ref: "User",
            required: true
        },

        status: {
            type: String,
            enum: ["draft", "published"],
            default: "draft"
        },

        latestVersion: {
            type: Number,
            default: 0
        },

        publishedVersion: {
            type: Number,
            default: 0
        },

        nodes: [node],
        edges: [edge]
    },
    { timestamps: true }
);

workflow.index({
    owner: 1,
    updatedAt: -1
});

export const Workflow = model("Workflow", workflow);


// ==========================================
// WORKFLOW VERSION MODEL
// ==========================================

const version = new Schema(
    {
        workflowId: {
            type: oid,
            ref: "Workflow",
            required: true
        },

        version: {
            type: Number,
            required: true
        },

        status: {
            type: String,
            enum: ["draft", "published"],
            default: "draft"
        },

        nodes: [node],
        edges: [edge]
    },
    { timestamps: true }
);

version.index(
    { workflowId: 1, version: 1 },
    { unique: true }
);

export const WorkflowVersion = model(
    "WorkflowVersion",
    version
);


// ==========================================
// EXECUTION MODEL — PHASE 7.6
// ==========================================

const execution = new Schema(
    {
        workflowId: {
            type: oid,
            required: true
        },

        owner: {
            type: oid,
            required: true
        },

        version: {
            type: Number,
            required: true
        },

        status: {
            type: String,
            enum: [
                "queued",
                "running",
                "completed",
                "failed"
            ],
            default: "queued"
        },

        input: {
            type: mixed,
            default: () => ({})
        },


        // Worker Ownership — NEW

        workerId: {
            type: String,
            default: null
        },

        claimToken: {
            type: String,
            default: null
        },


        // Lease Management — NEW

        heartbeatAt: {
            type: Date,
            default: null
        },

        leaseExpiresAt: {
            type: Date,
            default: null
        },


        // Recovery Tracking — NEW

        recoveryCount: {
            type: Number,
            default: 0,
            min: 0
        },


        // Execution Details

        startedAt: Date,
        completedAt: Date,

        result: mixed,
        error: String
    },
    { timestamps: true }
);


// Execution History Index

execution.index({
    owner: 1,
    workflowId: 1,
    createdAt: -1
});


// Abandoned Execution Lookup Index — NEW

execution.index({
    status: 1,
    leaseExpiresAt: 1
});

export const Execution = model("Execution", execution);


// ==========================================
// TASK EXECUTION MODEL
// ==========================================

const task = new Schema(
    {
        executionId: {
            type: oid,
            required: true
        },

        nodeId: {
            type: String,
            required: true
        },

        status: {
            type: String,
            enum: [
                "running",
                "completed",
                "failed"
            ],
            default: "running"
        },

        attempts: {
            type: Number,
            default: 0,
            min: 0
        },

        input: mixed,
        output: mixed,
        error: String,

        startedAt: Date,
        completedAt: Date
    },
    { timestamps: true }
);

task.index(
    { executionId: 1, nodeId: 1 },
    { unique: true }
);

export const TaskExecution = model(
    "TaskExecution",
    task
);