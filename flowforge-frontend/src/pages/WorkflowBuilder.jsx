import {
    useState,
    useEffect,
    useCallback
} from "react";

import {
    ReactFlow,
    Background,
    Controls,
    useNodesState,
    useEdgesState,
    addEdge,
    MarkerType
} from "@xyflow/react";

import {
    ArrowLeft,
    Save,
    Play,
    Upload,
    Zap,
    Globe,
    Timer,
    Braces,
    Trash2
} from "lucide-react";

import {
    useParams,
    useNavigate
} from "react-router-dom";

import {
    getWorkflow,
    updateWorkflow,
    createWorkflowVersion,
    publishWorkflowVersion,
    executeWorkflow
} from "../api/workflow.api";

import "@xyflow/react/dist/style.css";
import "./builder.css";

const NODE_TYPES = [
    {
        type: "trigger",
        label: "Trigger",
        icon: Zap,
        config: {}
    },
    {
        type: "http",
        label: "HTTP Request",
        icon: Globe,
        config: {
            method: "GET",
            url: ""
        }
    },
    {
        type: "delay",
        label: "Delay",
        icon: Timer,
        config: {
            duration: 1000
        }
    },
    {
        type: "transform",
        label: "Transform",
        icon: Braces,
        config: {
            values: {}
        }
    }
];

export default function WorkflowBuilder() {

    const { id } = useParams();

    const navigate = useNavigate();

    const [workflow, setWorkflow] = useState(null);

    const [nodes, setNodes, onNodesChange] =
        useNodesState([]);

    const [edges, setEdges, onEdgesChange] =
        useEdgesState([]);

    const [selectedId, setSelectedId] = useState(null);

    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const [executionInput, setExecutionInput] =
        useState("{}");

    const selectedNode = nodes.find(
        node => node.id === selectedId
    );

    // ======================================
    // LOAD WORKFLOW
    // ======================================

    useEffect(() => {

        let active = true;

        async function loadWorkflow() {

            setLoading(true);
            setError("");

            try {

                const data = await getWorkflow(id);

                if (!active) return;

                setWorkflow(data);

                const backendNodes = data.nodes || [];

                // Convert MongoDB nodes into React Flow nodes

                const flowNodes = backendNodes.map(
                    (node, index) => {

                        const config = node.config || {};

                        const savedPosition = config._layout;

                        const position = (
                            Number.isFinite(savedPosition?.x) &&
                            Number.isFinite(savedPosition?.y)
                        )
                            ? savedPosition
                            : {
                                x: 80 + (index % 3) * 200,
                                y: 80 + Math.floor(index / 3) * 140
                            };

                        return {
                            id: node.id,

                            type: node.type === "trigger"
                                ? "input"
                                : "default",

                            position,

                            data: {
                                label: node.name || node.type,

                                kind: node.type,

                                config,

                                valuesText: JSON.stringify(
                                    config.values ?? {},
                                    null,
                                    2
                                )
                            }
                        };
                    }
                );

                const flowEdges = (data.edges || []).map(
                    edge => ({
                        id: `${edge.source}-${edge.target}`,

                        source: edge.source,

                        target: edge.target,

                        type: "smoothstep",

                        markerEnd: {
                            type: MarkerType.ArrowClosed
                        }
                    })
                );

                setNodes(flowNodes);
                setEdges(flowEdges);

            } catch (error) {

                if (!active) return;

                setError(
                    error.response?.data?.message ||
                    "Unable to load workflow"
                );

            } finally {

                if (active) setLoading(false);
            }
        }

        loadWorkflow();

        return () => {
            active = false;
        };

    }, [id, setNodes, setEdges]);

    // ======================================
    // ADD NODE
    // ======================================

    const addNode = (definition) => {

        const nodeId =
            `${definition.type}-${crypto.randomUUID()}`;

        const newNode = {

            id: nodeId,

            type: definition.type === "trigger"
                ? "input"
                : "default",

            position: {
                x: 80 + (nodes.length % 3) * 200,
                y: 80 + Math.floor(nodes.length / 3) * 140
            },

            data: {
                label: definition.label,

                kind: definition.type,

                config: structuredClone(definition.config),

                valuesText: JSON.stringify(
                    definition.config.values ?? {},
                    null,
                    2
                )
            }
        };

        setNodes(previous => [
            ...previous,
            newNode
        ]);

        setSelectedId(nodeId);

        setMessage("");
    };

    // ======================================
    // VALIDATE NODE CONNECTION
    // ======================================

    const isValidConnection = useCallback(
        connection => {

            const { source, target } = connection;

            if (!source || !target || source === target) {

                return false;
            }

            // Prevent duplicate connections

            if (
                edges.some(edge =>
                    edge.source === source &&
                    edge.target === target
                )
            ) {
                return false;
            }

            // Check whether the new connection creates a cycle

            const visited = new Set();
            const stack = [target];

            while (stack.length) {

                const current = stack.pop();

                if (current === source) {
                    return false;
                }

                if (visited.has(current)) continue;

                visited.add(current);

                edges
                    .filter(edge => edge.source === current)
                    .forEach(edge => stack.push(edge.target));
            }

            return true;

        },
        [edges]
    );

    // ======================================
    // CONNECT NODES
    // ======================================

    const onConnect = useCallback(connection => {

        setEdges(previous =>
            addEdge(
                {
                    ...connection,

                    type: "smoothstep",

                    markerEnd: {
                        type: MarkerType.ArrowClosed
                    }
                },

                previous
            )
        );

    }, [setEdges]);

    // ======================================
    // UPDATE NODE NAME
    // ======================================

    const updateNodeName = (value) => {

        setNodes(previous =>
            previous.map(node =>
                node.id === selectedId
                    ? {
                        ...node,
                        data: {
                            ...node.data,
                            label: value
                        }
                    }
                    : node
            )
        );
    };

    // ======================================
    // UPDATE NODE CONFIGURATION
    // ======================================

    const updateNodeConfig = (key, value) => {

        setNodes(previous =>
            previous.map(node =>
                node.id === selectedId
                    ? {
                        ...node,

                        data: {
                            ...node.data,

                            config: {
                                ...node.data.config,

                                [key]: value
                            }
                        }
                    }
                    : node
            )
        );
    };

    // ======================================
    // UPDATE TRANSFORM JSON
    // ======================================

    const updateTransformValues = (value) => {

        setNodes(previous =>
            previous.map(node =>
                node.id === selectedId
                    ? {
                        ...node,

                        data: {
                            ...node.data,

                            valuesText: value
                        }
                    }
                    : node
            )
        );
    };

    // ======================================
    // DELETE NODE
    // ======================================

    const deleteSelectedNode = () => {

        setNodes(previous =>
            previous.filter(
                node => node.id !== selectedId
            )
        );

        setEdges(previous =>
            previous.filter(
                edge =>
                    edge.source !== selectedId &&
                    edge.target !== selectedId
            )
        );

        setSelectedId(null);
    };

    // ======================================
    // CONVERT CANVAS INTO BACKEND FORMAT
    // ======================================

    const serializeWorkflow = (publishing = false) => {

        const backendNodes = nodes.map(node => {

            const config = {

                ...node.data.config,

                // Store visual position in MongoDB

                _layout: {
                    x: node.position.x,
                    y: node.position.y
                }
            };

            if (node.data.kind === "transform") {

                let values;

                try {
                    values = JSON.parse(
                        node.data.valuesText
                    );
                } catch {
                    throw new Error(
                        `Invalid JSON in ${node.data.label}`
                    );
                }

                if (
                    !values ||
                    typeof values !== "object" ||
                    Array.isArray(values)
                ) {
                    throw new Error(
                        "Transform values must be a JSON object"
                    );
                }

                config.values = values;
            }

            if (node.data.kind === "delay") {

                if (
                    config.duration === "" ||
                    !Number.isInteger(Number(config.duration)) ||
                    Number(config.duration) < 0 ||
                    Number(config.duration) > 10000
                ) {
                    throw new Error(
                        "Delay must be between 0 and 10000 ms"
                    );
                }

                config.duration =
                    Number(config.duration);
            }

            if (node.data.kind === "http") {

                config.method = "GET";

                if (
                    publishing &&
                    !config.url?.startsWith("https://")
                ) {

                    throw new Error(
                        "HTTP nodes require an HTTPS URL"
                    );
                }
            }

            return {

                id: node.id,

                type: node.data.kind,

                name: node.data.label.trim() ||
                    node.data.kind,

                config
            };
        });

        const backendEdges = edges.map(edge => ({
            source: edge.source,
            target: edge.target
        }));

        return {
            nodes: backendNodes,
            edges: backendEdges
        };
    };

    // ======================================
    // SAVE WORKFLOW
    // ======================================

    const handleSave = async () => {

        setBusy(true);
        setError("");
        setMessage("");

        try {

            const payload = serializeWorkflow();

            const saved = await updateWorkflow(
                id,
                payload
            );

            setWorkflow(saved);

            setMessage("Workflow saved");

        } catch (error) {

            setError(
                error.response?.data?.message ||
                error.message
            );

        } finally {

            setBusy(false);
        }
    };

    // ======================================
    // PUBLISH NEW VERSION
    // ======================================

    const handlePublish = async () => {

        setBusy(true);
        setError("");
        setMessage("");

        try {

            if (nodes.length === 0) {
                throw new Error(
                    "Add at least one node before publishing"
                );
            }

            // Step 1 — Save current workflow

            const payload = serializeWorkflow(true);

            const saved = await updateWorkflow(
                id,
                payload
            );

            setWorkflow(saved);

            // Step 2 — Create immutable snapshot

            const version = await createWorkflowVersion(id);

            if (!version.version) {
                throw new Error(
                    "Invalid version response"
                );
            }

            // Step 3 — Publish snapshot

            await publishWorkflowVersion(
                id,
                version.version
            );

            setWorkflow(previous => ({
                ...previous,

                latestVersion: version.version,

                publishedVersion: version.version,

                status: "published"
            }));

            setMessage(
                `Version ${version.version} published successfully`
            );

        } catch (error) {

            setError(
                error.response?.data?.message ||
                error.message
            );

        } finally {

            setBusy(false);
        }
    };

    // ======================================
    // EXECUTE PUBLISHED WORKFLOW
    // ======================================

    const handleExecute = async () => {

        setBusy(true);
        setError("");
        setMessage("");

        try {

            let input;

            try {

                input = JSON.parse(executionInput);

            } catch {

                throw new Error(
                    "Execution input must be valid JSON"
                );
            }

            if (
                !input ||
                typeof input !== "object" ||
                Array.isArray(input)
            ) {
                throw new Error(
                    "Execution input must be a JSON object"
                );
            }

            const result = await executeWorkflow(
                id,
                input
            );

            setMessage(
                `Execution queued: ${result.executionId}`
            );

        } catch (error) {

            setError(
                error.response?.data?.message ||
                error.message
            );

        } finally {

            setBusy(false);
        }
    };

    // ======================================
    // LOADING AND ERROR STATES
    // ======================================

    if (loading) {

        return (
            <div className="center-screen">
                Loading workflow...
            </div>
        );
    }

    if (!workflow) {

        return (
            <div className="center-screen">

                <div>

                    <p>{error || "Workflow not found"}</p>

                    <button
                        className="btn-primary"
                        onClick={() => navigate("/dashboard")}
                    >
                        Back to dashboard
                    </button>

                </div>

            </div>
        );
    }

    // ======================================
    // BUILDER INTERFACE
    // ======================================

    return (

        <div className="builder-layout">

            {/* TOP TOOLBAR */}

            <header className="builder-toolbar">

                <div className="builder-heading">

                    <button
                        className="builder-back"
                        onClick={() => navigate("/dashboard")}
                        aria-label="Back to dashboard"
                        disabled={busy}
                    >

                        <ArrowLeft size={20} />

                    </button>

                    <div>

                        <h2>{workflow.name}</h2>

                        <span>

                            {workflow.publishedVersion
                                ? `Published V${workflow.publishedVersion}`
                                : "Unpublished workflow"}

                        </span>

                    </div>

                </div>

                <div className="builder-actions">

                    <button
                        className="builder-button"
                        disabled={busy}
                        onClick={handleSave}
                    >

                        <Save size={16} />

                        Save

                    </button>

                    <button
                        className="btn-primary"
                        disabled={busy}
                        onClick={handlePublish}
                    >

                        <Upload size={16} />

                        Publish

                    </button>

                    <button
                        className="btn-secondary"
                        disabled={
                            busy ||
                            !workflow.publishedVersion
                        }
                        onClick={handleExecute}
                    >

                        <Play size={16} />

                        Run

                    </button>

                </div>

            </header>

            {/* STATUS */}

            {(error || message || busy) && (

                <div
                    className={
                        `builder-notification ${
                            error ? "failed" : ""
                        }`
                    }
                    role={error ? "alert" : "status"}
                >

                    {error || message || "Processing..."}

                </div>
            )}

            <div className="builder-body">

                {/* LEFT NODE PALETTE */}

                <aside className="node-palette">

                    <h3>Nodes</h3>

                    <p>Click to add a node.</p>

                    {NODE_TYPES.map(definition => {

                        const Icon = definition.icon;

                        return (

                            <button
                                key={definition.type}
                                className="palette-item"
                                onClick={() => addNode(definition)}
                                disabled={busy}
                            >

                                <Icon size={18} />

                                {definition.label}

                            </button>
                        );
                    })}

                </aside>

                {/* WORKFLOW CANVAS */}

                <main className="workflow-canvas">

                    <ReactFlow

                        nodes={nodes}

                        edges={edges}

                        onNodesChange={onNodesChange}

                        onEdgesChange={onEdgesChange}

                        onConnect={onConnect}

                        isValidConnection={isValidConnection}

                        onNodeClick={(_, node) =>
                            setSelectedId(node.id)
                        }

                        onPaneClick={() =>
                            setSelectedId(null)
                        }

                        nodesDraggable={!busy}

                        nodesConnectable={!busy}

                        elementsSelectable={!busy}

                        deleteKeyCode={
                            busy ? null : ["Backspace", "Delete"]
                        }

                        fitView

                        colorMode="dark"

                    >

                        <Background
                            gap={22}
                            size={1}
                            color="#454b55"
                        />

                        <Controls />

                    </ReactFlow>

                    {!nodes.length && (

                        <div className="canvas-empty">
                            Add a node to start building.
                        </div>
                    )}

                </main>

                {/* RIGHT CONFIGURATION PANEL */}

                <aside className="configuration-panel">

                    <h3>Configuration</h3>

                    {selectedNode ? (

                        <fieldset
                            className="node-settings"
                            disabled={busy}
                        >

                            <div className="selected-node-type">
                                {selectedNode.data.kind}
                            </div>

                            <div className="form-group">

                                <label htmlFor="node-name">
                                    Node name
                                </label>

                                <input
                                    id="node-name"
                                    value={selectedNode.data.label}
                                    onChange={e =>
                                        updateNodeName(e.target.value)
                                    }
                                />

                            </div>

                            {/* HTTP CONFIGURATION */}

                            {selectedNode.data.kind === "http" && (

                                <>

                                    <div className="form-group">

                                        <label>Method</label>

                                        <input
                                            value="GET"
                                            readOnly
                                        />

                                    </div>

                                    <div className="form-group">

                                        <label htmlFor="http-url">
                                            URL
                                        </label>

                                        <input
                                            id="http-url"
                                            value={
                                                selectedNode.data.config.url || ""
                                            }
                                            placeholder="https://..."
                                            onChange={e =>
                                                updateNodeConfig(
                                                    "url",
                                                    e.target.value
                                                )
                                            }
                                        />

                                        <small>
                                            Must be allowlisted on the backend.
                                        </small>

                                    </div>

                                </>
                            )}

                            {/* DELAY CONFIGURATION */}

                            {selectedNode.data.kind === "delay" && (

                                <div className="form-group">

                                    <label htmlFor="delay-duration">
                                        Duration (ms)
                                    </label>

                                    <input
                                        id="delay-duration"
                                        type="number"
                                        min={0}
                                        max={10000}
                                        value={
                                            selectedNode.data.config.duration
                                                ?? 1000
                                        }
                                        onChange={e =>
                                            updateNodeConfig(
                                                "duration",
                                                e.target.value
                                            )
                                        }
                                    />

                                </div>
                            )}

                            {/* TRANSFORM CONFIGURATION */}

                            {selectedNode.data.kind === "transform" && (

                                <div className="form-group">

                                    <label htmlFor="transform-values">
                                        Values (JSON)
                                    </label>

                                    <textarea
                                        id="transform-values"
                                        rows={6}
                                        value={
                                            selectedNode.data.valuesText
                                        }
                                        onChange={e =>
                                            updateTransformValues(
                                                e.target.value
                                            )
                                        }
                                    />

                                </div>
                            )}

                            <button
                                className="remove-node-button"
                                onClick={deleteSelectedNode}
                                type="button"
                            >

                                <Trash2 size={16} />

                                Delete node

                            </button>

                        </fieldset>

                    ) : (

                        <p className="configuration-empty">

                            Select a node to edit its settings.

                        </p>
                    )}

                    {/* EXECUTION INPUT */}

                    <div className="execution-input-panel">

                        <h3>Execution input</h3>

                        <p>
                            Run uses the latest published version.
                        </p>

                        <textarea
                            rows={5}
                            aria-label="Execution input JSON"
                            value={executionInput}
                            disabled={busy}
                            onChange={e =>
                                setExecutionInput(e.target.value)
                            }
                        />

                    </div>

                </aside>

            </div>

        </div>
    );
}