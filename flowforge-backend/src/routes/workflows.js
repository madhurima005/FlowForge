import "dotenv/config";
import { Router } from "express";
import mongoose from "mongoose";

import {
    Workflow,
    WorkflowVersion,
    Execution,
    TaskExecution
} from "../models/index.js";

import {
    wrap,
    protect,
    fail
} from "../middleware/common.js";

import { plan } from "../services/engine.js";

import workflowQueue from "../queues/workflow.queue.js";

const r = Router();

r.use(protect);

// ==========================================
// CONFIGURATION
// ==========================================

const MAX_WORKFLOW_RESULTS = 100;

const MAX_EXECUTION_RESULTS = 100;

const JOB_RETENTION_SECONDS = 24 * 60 * 60;

const MAX_RETAINED_JOBS = 100;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

const validateId = (id) => {
    if (!mongoose.isObjectIdOrHexString(id)) {
        throw fail(400, "Invalid ID");
    }
};

const owned = async (req) => {

    validateId(req.params.id);

    const workflow = await Workflow.findOne({
        _id: req.params.id,
        owner: req.user.id
    });

    if (!workflow) {
        throw fail(404, "Workflow not found");
    }

    return workflow;
};

const fields = (body = {}, keys) =>
    Object.fromEntries(
        keys
            .filter(k => Object.hasOwn(body, k))
            .map(k => [k, body[k]])
    );

const getVersion = async (workflow, version) => {

    const versionNumber = Number(version);

    if (
        !Number.isSafeInteger(versionNumber) ||
        versionNumber < 1
    ) {
        throw fail(400, "Invalid version number");
    }

    const result = await WorkflowVersion.findOne({
        workflowId: workflow._id,
        version: versionNumber
    });

    if (!result) {
        throw fail(404, "Version not found");
    }

    return result;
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
        .limit(MAX_WORKFLOW_RESULTS);

    res.json(workflows);
}));

// Get Single Workflow

r.get("/:id", wrap(async (req, res) => {

    const workflow = await owned(req);

    res.json(workflow);
}));

// Update Workflow

r.patch("/:id", wrap(async (req, res) => {

    const workflow = await owned(req);

    Object.assign(
        workflow,
        fields(req.body, [
            "name",
            "description",
            "nodes",
            "edges"
        ])
    );

    res.json(await workflow.save());
}));

// Delete Workflow

r.delete("/:id", wrap(async (req, res) => {

    const workflow = await owned(req);

    const activeExecution = await Execution.exists({
        workflowId: workflow._id,
        status: {
            $in: ["queued", "running"]
        }
    });

    if (activeExecution) {
        throw fail(
            409,
            "Cannot delete a workflow with active executions"
        );
    }

    await workflow.deleteOne();

    res.status(204).end();
}));

// ==========================================
// WORKFLOW VERSIONING
// ==========================================

// Create Version

r.post("/:id/versions", wrap(async (req, res) => {

    const workflow = await owned(req);

    const version = await Workflow.db.transaction(
        async (session) => {

            const updated = await Workflow.findOneAndUpdate(
                {
                    _id: workflow._id,
                    owner: req.user.id
                },
                {
                    $inc: {
                        latestVersion: 1
                    }
                },
                {
                    new: true,
                    session
                }
            );

            if (!updated) {
                throw fail(404, "Workflow not found");
            }

            const [createdVersion] =
                await WorkflowVersion.create(
                    [
                        {
                            workflowId: updated._id,
                            version: updated.latestVersion,
                            nodes: updated.nodes,
                            edges: updated.edges
                        }
                    ],
                    { session }
                );

            return createdVersion;
        }
    );

    res.status(201).json(version);
}));

// Get All Versions

r.get("/:id/versions", wrap(async (req, res) => {

    const workflow = await owned(req);

    const versions = await WorkflowVersion.find({
        workflowId: workflow._id
    }).sort({ version: -1 });

    res.json(versions);
}));

// Get Specific Version

r.get(
    "/:id/versions/:version",
    wrap(async (req, res) => {

        const workflow = await owned(req);

        const version = await getVersion(
            workflow,
            req.params.version
        );

        res.json(version);
    })
);

// Update Draft Version

r.patch(
    "/:id/versions/:version",
    wrap(async (req, res) => {

        const workflow = await owned(req);

        const existing = await getVersion(
            workflow,
            req.params.version
        );

        const version =
            await WorkflowVersion.findOneAndUpdate(
                {
                    _id: existing._id,
                    status: "draft"
                },
                {
                    $set: fields(req.body, [
                        "nodes",
                        "edges"
                    ])
                },
                {
                    new: true,
                    runValidators: true
                }
            );

        if (!version) {
            throw fail(
                409,
                "Draft version not found or already published"
            );
        }

        res.json(version);
    })
);

// Publish Version

r.post(
    "/:id/versions/:version/publish",
    wrap(async (req, res) => {

        const workflow = await owned(req);

        const version = await getVersion(
            workflow,
            req.params.version
        );

        const publishedVersion =
            await Workflow.db.transaction(
                async (session) => {

                    const currentWorkflow =
                        await Workflow.findOne({
                            _id: workflow._id,
                            owner: req.user.id
                        }).session(session);

                    if (!currentWorkflow) {
                        throw fail(
                            404,
                            "Workflow not found"
                        );
                    }

                    const currentVersion =
                        await WorkflowVersion.findOne({
                            _id: version._id,
                            workflowId: workflow._id
                        }).session(session);

                    if (!currentVersion) {
                        throw fail(
                            404,
                            "Version not found"
                        );
                    }

                    if (
                        currentVersion.status === "published" ||
                        currentVersion.version <=
                            currentWorkflow.publishedVersion
                    ) {
                        throw fail(
                            409,
                            "Version already published or outdated"
                        );
                    }

                    // Validate DAG before publishing

                    plan(
                        currentVersion.nodes,
                        currentVersion.edges
                    );

                    const frozen =
                        await WorkflowVersion.findOneAndUpdate(
                            {
                                _id: currentVersion._id,
                                status: "draft",
                                updatedAt:
                                    currentVersion.updatedAt
                            },
                            {
                                $set: {
                                    status: "published"
                                }
                            },
                            {
                                new: true,
                                session
                            }
                        );

                    if (!frozen) {
                        throw fail(
                            409,
                            "Version changed; retry"
                        );
                    }

                    const updated =
                        await Workflow.findOneAndUpdate(
                            {
                                _id: currentWorkflow._id,

                                publishedVersion: {
                                    $lt: currentVersion.version
                                }
                            },
                            {
                                $set: {
                                    publishedVersion:
                                        currentVersion.version,

                                    status: "published"
                                }
                            },
                            {
                                new: true,
                                session
                            }
                        );

                    if (!updated) {
                        throw fail(
                            409,
                            "A newer version was published"
                        );
                    }

                    return frozen;
                }
            );

        res.json(publishedVersion);
    })
);

// ==========================================
// ASYNCHRONOUS WORKFLOW EXECUTION
// ==========================================

r.post("/:id/execute", wrap(async (req, res) => {

    const workflow = await owned(req);

    if (!workflow.publishedVersion) {
        throw fail(
            409,
            "Publish a version first"
        );
    }

    const version = await getVersion(
        workflow,
        workflow.publishedVersion
    );

    if (version.status !== "published") {
        throw fail(
            409,
            "Version not published"
        );
    }

    // Validate workflow DAG

    plan(
        version.nodes,
        version.edges
    );

    // Create execution record

    const execution = await Execution.create({
        workflowId: workflow._id,

        owner: req.user.id,

        version: version.version,

        status: "queued",

        input: req.body?.input ?? {}
    });

    try {

        // Submit workflow to BullMQ

        await workflowQueue.add(
            "execute-workflow",
            {
                executionId:
                    execution._id.toString()
            },
            {
                jobId:
                    execution._id.toString(),

                attempts: 1,

                removeOnComplete: {
                    age: JOB_RETENTION_SECONDS,
                    count: MAX_RETAINED_JOBS
                },

                removeOnFail: {
                    age: JOB_RETENTION_SECONDS,
                    count: MAX_RETAINED_JOBS
                }
            }
        );

    } catch (error) {

        console.error(
            "[Queue] Submission error:",
            error.message
        );

        await Execution.updateOne(
            {
                _id: execution._id,
                status: "queued"
            },
            {
                $set: {
                    status: "failed",

                    error:
                        "Queue submission could not be confirmed",

                    completedAt: new Date()
                }
            }
        );

        return res.status(503).json({
            message:
                "Could not confirm queue submission",

            executionId: execution._id
        });
    }

    return res.status(202).json({
        message: "Workflow execution queued",

        executionId: execution._id,

        status: "queued"
    });
}));

// ==========================================
// EXECUTION HISTORY
// ==========================================

// Get All Executions

r.get("/:id/executions", wrap(async (req, res) => {

    const workflow = await owned(req);

    const executions = await Execution.find({
        workflowId: workflow._id,
        owner: req.user.id
    })
        .sort({ createdAt: -1 })
        .limit(MAX_EXECUTION_RESULTS);

    res.json(executions);
}));

// Get Execution Details and Tasks

r.get(
    "/:id/executions/:executionId",
    wrap(async (req, res) => {

        const workflow = await owned(req);

        validateId(req.params.executionId);

        const execution = await Execution.findOne({
            _id: req.params.executionId,

            workflowId: workflow._id,

            owner: req.user.id
        });

        if (!execution) {
            throw fail(
                404,
                "Execution not found"
            );
        }

        const tasks = await TaskExecution.find({
            executionId: execution._id
        }).sort({ createdAt: 1 });

        res.json({
            execution,
            tasks
        });
    })
);

export default r;