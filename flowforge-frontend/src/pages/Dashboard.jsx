import {
    useEffect,
    useState,
    useCallback
} from "react";

import {
    Workflow,
    Plus,
    Play,
    Pencil,
    Trash2,
    LogOut,
    RefreshCw,
    X,
    Search,
    GitBranch
} from "lucide-react";

import {
    useNavigate,
    Link
} from "react-router-dom";

import { useAuth } from "../context/AuthContext";

import {
    getWorkflows,
    createWorkflow,
    updateWorkflow,
    deleteWorkflow,
    executeWorkflow
} from "../api/workflow.api";

import "./dashboard.css";

export default function Dashboard() {

    const { user, logout } = useAuth();

    const navigate = useNavigate();

    const [workflows, setWorkflows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [search, setSearch] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState(null);

    const [form, setForm] = useState({
        name: "",
        description: ""
    });

    const fetchWorkflows = useCallback(async () => {

        setLoading(true);

        try {

            const data = await getWorkflows();

            setWorkflows(data);

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Unable to fetch workflows"
            );

        } finally {

            setLoading(false);
        }

    }, []);

    useEffect(() => {

        fetchWorkflows();

    }, [fetchWorkflows]);

    const openCreateForm = () => {

        setEditingId(null);
        setError("");
        setMessage("");

        setForm({
            name: "",
            description: ""
        });

        setShowForm(true);
    };

    const openEditForm = (workflow) => {

        setEditingId(workflow._id);
        setError("");
        setMessage("");

        setForm({
            name: workflow.name,
            description: workflow.description || ""
        });

        setShowForm(true);
    };

    const closeForm = () => {

        setShowForm(false);
        setEditingId(null);
    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        if (!form.name.trim()) {
            setError("Workflow name is required");
            return;
        }

        setBusy(true);
        setError("");
        setMessage("");

        const payload = {
            name: form.name.trim(),
            description: form.description.trim()
        };

        try {

            if (editingId) {

                await updateWorkflow(
                    editingId,
                    payload
                );

                setMessage("Workflow updated");

                closeForm();

                await fetchWorkflows();

            } else {

                const workflow = await createWorkflow({
                    ...payload,
                    nodes: [],
                    edges: []
                });

                navigate(`/workflows/${workflow._id}`);
            }

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Unable to save workflow"
            );

        } finally {

            setBusy(false);
        }
    };

    const handleDelete = async (workflow) => {

        if (!window.confirm(
            `Delete "${workflow.name}"? You may lose access to its execution history.`
        )) return;

        setBusy(true);
        setError("");
        setMessage("");

        try {

            await deleteWorkflow(workflow._id);

            setMessage("Workflow deleted");

            await fetchWorkflows();

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Unable to delete workflow"
            );

        } finally {

            setBusy(false);
        }
    };

    const handleExecute = async (workflow) => {

        setBusy(true);
        setError("");
        setMessage("");

        try {

            const result = await executeWorkflow(
                workflow._id
            );

            setMessage(
                `Execution queued: ${result.executionId}`
            );

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Unable to execute workflow"
            );

        } finally {

            setBusy(false);
        }
    };

    const handleLogout = async () => {

        setBusy(true);

        try {

            await logout();

            navigate("/login", {
                replace: true
            });

        } catch {

            setError("Unable to log out");

        } finally {

            setBusy(false);
        }
    };

    const publishedCount = workflows.filter(
        workflow => workflow.publishedVersion > 0
    ).length;

    const filteredWorkflows = workflows.filter(
        workflow =>
            workflow.name
                .toLowerCase()
                .includes(search.toLowerCase())
    );

    return (

        <div className="workspace-layout">

            <aside className="workspace-sidebar">

                <div className="sidebar-brand">

                    <span className="brand-icon">
                        <Workflow size={20} />
                    </span>

                    flowforge

                </div>

                <nav className="sidebar-navigation">

                    <div className="sidebar-item active">

                        <Workflow size={18} />

                        Workflows

                    </div>

                </nav>

                <div className="sidebar-bottom">

                    <div className="user-profile">

                        <div className="user-avatar">

                            {(user?.name || "U")
                                .charAt(0)
                                .toUpperCase()}

                        </div>

                        <div className="user-information">

                            <strong>
                                {user?.name || "User"}
                            </strong>

                            <span>{user?.email}</span>

                        </div>

                    </div>

                    <button
                        className="sidebar-logout"
                        onClick={handleLogout}
                        disabled={busy}
                    >

                        <LogOut size={17} />

                        Log out

                    </button>

                </div>

            </aside>

            <main className="workspace-main">

                <header className="workspace-header">

                    <div>

                        <h1>Workflows</h1>

                        <p>Manage and execute your workflows.</p>

                    </div>

                    <button
                        className="btn-primary"
                        onClick={openCreateForm}
                        disabled={busy}
                    >

                        <Plus size={18} />

                        New workflow

                    </button>

                </header>

                <section className="stats-grid">

                    <div className="stat-card">
                        <span>Workflows</span>
                        <strong>{workflows.length}</strong>
                    </div>

                    <div className="stat-card">
                        <span>Published</span>
                        <strong>{publishedCount}</strong>
                    </div>

                    <div className="stat-card">

                        <span>Unpublished</span>

                        <strong>
                            {workflows.length - publishedCount}
                        </strong>

                    </div>

                </section>

                {error && (
                    <div className="error-message" role="alert">
                        {error}
                    </div>
                )}

                {message && (
                    <div className="success-message" role="status">
                        {message}
                    </div>
                )}

                {showForm && (

                    <section className="workflow-form-panel">

                        <div className="panel-heading">

                            <h2>
                                {editingId
                                    ? "Edit workflow"
                                    : "Create workflow"}
                            </h2>

                            <button
                                className="icon-button"
                                onClick={closeForm}
                                disabled={busy}
                                aria-label="Close form"
                            >
                                <X size={20} />
                            </button>

                        </div>

                        <form onSubmit={handleSubmit}>

                            <div className="form-group">

                                <label htmlFor="workflow-name">
                                    Workflow name
                                </label>

                                <input
                                    id="workflow-name"
                                    value={form.name}
                                    onChange={e =>
                                        setForm(previous => ({
                                            ...previous,
                                            name: e.target.value
                                        }))
                                    }
                                    required
                                />

                            </div>

                            <div className="form-group">

                                <label htmlFor="workflow-description">
                                    Description
                                </label>

                                <textarea
                                    id="workflow-description"
                                    rows={3}
                                    value={form.description}
                                    onChange={e =>
                                        setForm(previous => ({
                                            ...previous,
                                            description: e.target.value
                                        }))
                                    }
                                />

                            </div>

                            <div className="form-actions">

                                <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={closeForm}
                                    disabled={busy}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="btn-primary"
                                    disabled={busy}
                                >

                                    {busy
                                        ? "Saving..."
                                        : editingId
                                            ? "Save changes"
                                            : "Create workflow"}

                                </button>

                            </div>

                        </form>

                    </section>
                )}

                <section className="workflow-table-panel">

                    <div className="table-toolbar">

                        <div className="search-field">

                            <Search size={17} />

                            <input
                                value={search}
                                onChange={e =>
                                    setSearch(e.target.value)
                                }
                                placeholder="Search workflows"
                                aria-label="Search workflows"
                            />

                        </div>

                        <button
                            className="icon-button"
                            onClick={() => {
                                setError("");
                                fetchWorkflows();
                            }}
                            disabled={loading || busy}
                            aria-label="Refresh workflows"
                        >
                            <RefreshCw size={18} />
                        </button>

                    </div>

                    {loading ? (

                        <div className="table-empty">
                            Loading workflows...
                        </div>

                    ) : filteredWorkflows.length === 0 ? (

                        <div className="table-empty">

                            <Workflow size={32} />

                            <h3>
                                {search
                                    ? "No matching workflows"
                                    : "No workflows yet"}
                            </h3>

                            {!search && (
                                <button
                                    className="btn-primary"
                                    onClick={openCreateForm}
                                    disabled={busy}
                                >
                                    Create workflow
                                </button>
                            )}

                        </div>

                    ) : (

                        <div className="table-scroll">

                            <table className="workflow-table">

                                <thead>

                                    <tr>
                                        <th>Name</th>
                                        <th>Status</th>
                                        <th>Version</th>
                                        <th>Nodes</th>
                                        <th>Actions</th>
                                    </tr>

                                </thead>

                                <tbody>

                                    {filteredWorkflows.map(workflow => {

                                        const published =
                                            workflow.publishedVersion > 0;

                                        return (

                                            <tr key={workflow._id}>

                                                <td>

                                                    <Link
                                                        className="workflow-name"
                                                        to={`/workflows/${workflow._id}`}
                                                    >

                                                        <span className="workflow-symbol">

                                                            <Workflow size={19} />

                                                        </span>

                                                        <div>

                                                            <strong>
                                                                {workflow.name}
                                                            </strong>

                                                            {workflow.description && (
                                                                <p>
                                                                    {workflow.description}
                                                                </p>
                                                            )}

                                                        </div>

                                                    </Link>

                                                </td>

                                                <td>

                                                    <span className={
                                                        `status-badge ${
                                                            published
                                                                ? "published"
                                                                : "draft"
                                                        }`
                                                    }>

                                                        {published
                                                            ? "Published"
                                                            : "Draft"}

                                                    </span>

                                                </td>

                                                <td className="version-cell">

                                                    {published
                                                        ? `V${workflow.publishedVersion}`
                                                        : "—"}

                                                </td>

                                                <td>
                                                    {workflow.nodes?.length ?? 0}
                                                </td>

                                                <td>

                                                    <div className="workflow-actions">

                                                        <Link
                                                            className="icon-button"
                                                            to={`/workflows/${workflow._id}`}
                                                            title="Open builder"
                                                            aria-label={`Build ${workflow.name}`}
                                                        >
                                                            <GitBranch size={17} />
                                                        </Link>

                                                        <button
                                                            className="icon-button"
                                                            onClick={() =>
                                                                openEditForm(workflow)
                                                            }
                                                            disabled={busy}
                                                            title="Edit workflow details"
                                                        >
                                                            <Pencil size={16} />
                                                        </button>

                                                        <button
                                                            className="icon-button run-button"
                                                            disabled={!published || busy}
                                                            onClick={() =>
                                                                handleExecute(workflow)
                                                            }
                                                            title={
                                                                published
                                                                    ? "Execute workflow"
                                                                    : "Publish first"
                                                            }
                                                        >
                                                            <Play size={17} />
                                                        </button>

                                                        <button
                                                            className="icon-button delete-button"
                                                            onClick={() =>
                                                                handleDelete(workflow)
                                                            }
                                                            disabled={busy}
                                                            title="Delete workflow"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>

                                                    </div>

                                                </td>

                                            </tr>
                                        );
                                    })}

                                </tbody>

                            </table>

                        </div>
                    )}

                </section>

            </main>

        </div>
    );
}