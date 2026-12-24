import { Router } from "express";

import {
    Workflow,
    WorkflowVersion,
    Execution,
    TaskExecution
} from "../models/index.js";

import { wrap, protect, fail } from "../middleware/common.js";

import { plan } from "../services/engine.js";

import workflowQueue from "../queues/workflow.queue.js";

const r = Router();

r.use(protect);

// Helper Functions

const owned = async (req) => {
    const w = await Workflow.findOne({
        _id: req.params.id,
        owner: req.user.id
    });

    if (!w) {
        throw fail(404, "Workflow not found");
    }

    return w;
};

const fields = (body = {}, keys) =>
    Object.fromEntries(
        keys
            .filter(k => Object.hasOwn(body, k))
            .map(k => [k, body[k]])
    );

const getVersion = async (w, n) => {
    const v = await WorkflowVersion.findOne({
        workflowId: w._id,
        version: n
    });

    if (!v) {
        throw fail(404, "Version not found");
    }

    return v;
};

// ==========================================
// WORKFLOW CRUD
// ==========================================

// Create Workflow

r.post("/", wrap(async (req, res) => {

    const workflow = await Workflow.create({
        ...fields(req.body, [
            "name",
            "description",
            "nodes",
            "edges"
        ]),
        owner: req.user.id
    });

    res.status(201).json(workflow);
}));

// Get All Workflows

r.get("/", wrap(async (req, res) => {

    const workflows = await Workflow.find({
        owner: req.user.id
    })
    .sort({ updatedAt: -1 })
    .limit(100);

    res.json(workflows);
}));

// Get Single Workflow

r.get("/:id", wrap(async (req, res) => {

    const w = await owned(req);

    res.json(w);
}));

// Update Workflow

r.patch("/:id", wrap(async (req, res) => {

    const w = await owned(req);

    Object.assign(
        w,
        fields(req.body, [
            "name",
            "description",
            "nodes",
            "edges"
        ])
    );

    res.json(await w.save());
}));

// Delete Workflow

r.delete("/:id", wrap(async (req, res) => {

    const w = await owned(req);

    await w.deleteOne();

    res.status(204).end();
}));

// ==========================================
// WORKFLOW VERSIONING
// ==========================================

// Create Version

r.post("/:id/versions", wrap(async (req, res) => {

    const w = await owned(req);

    const updated = await Workflow.findOneAndUpdate(
        {
            _id: w._id,
            owner: req.user.id
        },
        {
            $inc: { latestVersion: 1 }
        },
        {
            new: true
        }
    );

    if (!updated) {
        throw fail(404, "Workflow not found");
    }

    const v = await WorkflowVersion.create({
        workflowId: w._id,
        version: updated.latestVersion,
        nodes: updated.nodes,
        edges: updated.edges
    });

    res.status(201).json(v);
}));

// Get All Versions

r.get("/:id/versions", wrap(async (req, res) => {

    const w = await owned(req);

    const versions = await WorkflowVersion.find({
        workflowId: w._id
    }).sort({ version: -1 });

    res.json(versions);
}));

// Get Specific Version

r.get(
    "/:id/versions/:version",
    wrap(async (req, res) => {

        const w = await owned(req);

        const v = await getVersion(
            w,
            req.params.version
        );

        res.json(v);
    })
);

// Update Draft Version

r.patch(
    "/:id/versions/:version",
    wrap(async (req, res) => {

        const w = await owned(req);

        const v = await WorkflowVersion.findOneAndUpdate(
            {
                workflowId: w._id,
                version: req.params.version,
                status: "draft"
            },
            {
                $set: fields(req.body, ["nodes", "edges"])
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!v) {
            throw fail(
                409,
                "Draft version not found or already published"
            );
        }

        res.json(v);
    })
);

// Publish Version

r.post(
    "/:id/versions/:version/publish",
    wrap(async (req, res) => {

        const w = await owned(req);

        const v = await getVersion(
            w,
            req.params.version
        );

        if (
            v.status === "published" ||
            v.version <= w.publishedVersion
        ) {
            throw fail(
                409,
                "Version already published or outdated"
            );
        }

        plan(v.nodes, v.edges);

        const frozen =
            await WorkflowVersion.findOneAndUpdate(
                {
                    _id: v._id,
                    status: "draft",
                    updatedAt: v.updatedAt
                },
                {
                    $set: { status: "published" }
                },
                {
                    new: true
                }
            );

        if (!frozen) {
            throw fail(409, "Version changed; retry");
        }

        const updated =
            await Workflow.findOneAndUpdate(
                {
                    _id: w._id,
                    publishedVersion: { $lt: v.version }
                },
                {
                    $set: {
                        publishedVersion: v.version,
                        status: "published"
                    }
                },
                {
                    new: true
                }
            );

        if (!updated) {
            throw fail(409, "A newer version was published");
        }

        res.json(frozen);
    })
);

// ==========================================
// ASYNCHRONOUS WORKFLOW EXECUTION — NEW
// ==========================================

r.post("/:id/execute", wrap(async (req, res) => {

    const w = await owned(req);

    if (!w.publishedVersion) {
        throw fail(409, "Publish a version first");
    }

    const v = await getVersion(
        w,
        w.publishedVersion
    );

    if (v.status !== "published") {
        throw fail(409, "Version not published");
    }

    // Validate workflow DAG

    plan(v.nodes, v.edges);

    // Create execution record in MongoDB

    const execution = await Execution.create({
        workflowId: w._id,
        owner: req.user.id,
        version: v.version,
        status: "queued",
        input: req.body?.input ?? {}
    });

    try {

        // Add execution job to BullMQ

        await workflowQueue.add(
            "execute-workflow",
            {
                executionId: execution._id.toString()
            },
            {
                jobId: execution._id.toString(),
                attempts: 1
            }
        );

    } catch (error) {

        console.error("Queue submission error:", error.message);

        await Execution.updateOne(
            {
                _id: execution._id,
                status: "queued"
            },
            {
                $set: {
                    status: "failed",
                    error: "Queue submission failed",
                    completedAt: new Date()
                }
            }
        );

        return res.status(503).json({
            message: "Could not confirm queue submission",
            executionId: execution._id
        });
    }

    // Respond without waiting for execution

    return res.status(202).json({
        message: "Workflow execution queued",
        executionId: execution._id,
        status: "queued"
    });
}));

// ==========================================
// EXECUTION HISTORY
// ==========================================

// Get All Executions of a Workflow

r.get("/:id/executions", wrap(async (req, res) => {

    const w = await owned(req);

    const executions = await Execution.find({
        workflowId: w._id,
        owner: req.user.id
    })
    .sort({ createdAt: -1 })
    .limit(100);

    res.json(executions);
}));

// Get Execution Details and Tasks

r.get(
    "/:id/executions/:executionId",
    wrap(async (req, res) => {

        const w = await owned(req);

        const e = await Execution.findOne({
            _id: req.params.executionId,
            workflowId: w._id,
            owner: req.user.id
        });

        if (!e) {
            throw fail(404, "Execution not found");
        }

        const tasks = await TaskExecution.find({
            executionId: e._id
        }).sort({ createdAt: 1 });

        res.json({
            execution: e,
            tasks
        });
    })
);

export default r;