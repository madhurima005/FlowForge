import {
    useEffect,
    useState
} from "react";

import {
    useParams,
    Link
} from "react-router-dom";

import {
    ArrowLeft,
    Clock,
    Activity,
    CheckCircle2,
    XCircle,
    Inbox
} from "lucide-react";

import {
    getExecutions,
    getExecution
} from "../api/workflow.api";

import "./monitor.css";


const TERMINAL_STATES = new Set([
    "completed",
    "failed"
]);


// ==========================================
// FORMAT DURATION
// ==========================================

function formatDuration(startedAt, completedAt) {

    if (!startedAt) return "—";

    const start = new Date(startedAt).getTime();

    const end = completedAt
        ? new Date(completedAt).getTime()
        : Date.now();

    const seconds = Math.max(
        0,
        (end - start) / 1000
    );

    return `${seconds.toFixed(2)}s`;
}


// ==========================================
// FORMAT DATE
// ==========================================

function formatDate(value) {

    if (!value) return "—";

    return new Date(value).toLocaleString();
}


// ==========================================
// STATUS COMPONENT
// ==========================================

function StatusBadge({ status }) {

    return (

        <span className={`execution-status status-${status}`}>

            <span className="execution-status-dot" />

            {status}

        </span>
    );
}


// ==========================================
// JSON VIEWER
// ==========================================

function JsonViewer({ title, value }) {

    return (

        <details className="json-viewer">

            <summary>{title}</summary>

            <pre>
                {value === undefined
                    ? "No data available"
                    : JSON.stringify(value, null, 2)}
            </pre>

        </details>
    );
}


// ==========================================
// EXECUTION MONITOR
// ==========================================

export default function ExecutionMonitor() {

    const { id } = useParams();

    const [executions, setExecutions] = useState([]);

    const [selectedId, setSelectedId] = useState(null);

    const [details, setDetails] = useState(null);

    const [historyLoading, setHistoryLoading] =
        useState(true);

    const [historyError, setHistoryError] =
        useState("");

    const [detailError, setDetailError] =
        useState("");


    // ======================================
    // POLL EXECUTION HISTORY
    // ======================================

    useEffect(() => {

        const controller = new AbortController();

        let timer;

        setHistoryLoading(true);
        setExecutions([]);
        setSelectedId(null);


        async function loadExecutions() {

            try {

                const data = await getExecutions(
                    id,
                    controller.signal
                );

                if (controller.signal.aborted) return;

                setExecutions(data);

                setHistoryError("");


                // Select most recent execution initially

                setSelectedId(previous => {

                    if (
                        previous &&
                        data.some(item =>
                            item._id === previous
                        )
                    ) {
                        return previous;
                    }

                    return data[0]?._id ?? null;
                });

            } catch (error) {

                if (controller.signal.aborted) return;

                setHistoryError(
                    error.response?.data?.message ||
                    "Unable to fetch execution history"
                );

            } finally {

                if (!controller.signal.aborted) {

                    setHistoryLoading(false);


                    // Poll again after previous request finishes

                    timer = setTimeout(
                        loadExecutions,
                        3000
                    );
                }
            }
        }

        loadExecutions();


        return () => {

            controller.abort();

            clearTimeout(timer);
        };

    }, [id]);


    // ======================================
    // POLL SELECTED EXECUTION
    // ======================================

    useEffect(() => {

        setDetails(null);

        setDetailError("");

        if (!selectedId) return;

        const controller = new AbortController();

        let timer;


        async function loadDetails() {

            let continuePolling = true;

            try {

                const data = await getExecution(
                    id,
                    selectedId,
                    controller.signal
                );

                if (controller.signal.aborted) return;

                setDetails(data);

                setDetailError("");


                // Stop polling once execution is terminal

                continuePolling =
                    !TERMINAL_STATES.has(
                        data.execution.status
                    );

            } catch (error) {

                if (controller.signal.aborted) return;

                setDetailError(
                    error.response?.data?.message ||
                    "Unable to fetch execution details"
                );

            } finally {

                if (
                    !controller.signal.aborted &&
                    continuePolling
                ) {

                    timer = setTimeout(
                        loadDetails,
                        2000
                    );
                }
            }
        }

        loadDetails();


        return () => {

            controller.abort();

            clearTimeout(timer);
        };

    }, [id, selectedId]);


    const execution = details?.execution?._id === selectedId

        ? details.execution

        : null;


    const tasks = execution
        ? details.tasks || []
        : [];


    const completedTasks = tasks.filter(
        task => task.status === "completed"
    ).length;

    const failedTasks = tasks.filter(
        task => task.status === "failed"
    ).length;


    // ======================================
    // USER INTERFACE
    // ======================================

    return (

        <div className="monitor-layout">


            {/* EXECUTION HISTORY */}

            <aside className="history-sidebar">

                <Link
                    to="/dashboard"
                    className="history-back"
                >

                    <ArrowLeft size={16} />

                    Dashboard

                </Link>


                <h2>Execution history</h2>


                {historyError && (

                    <div className="error-message">
                        {historyError}
                    </div>
                )}


                {historyLoading ? (

                    <p className="history-empty">
                        Loading executions...
                    </p>

                ) : executions.length === 0 ? (

                    <div className="history-empty">

                        <Inbox size={25} />

                        <p>No execution history yet.</p>

                    </div>

                ) : (

                    <div className="history-list">

                        {executions.map(item => (

                            <button
                                key={item._id}
                                className={
                                    `history-item ${
                                        selectedId === item._id
                                            ? "selected"
                                            : ""
                                    }`
                                }
                                onClick={() =>
                                    setSelectedId(item._id)
                                }
                                aria-pressed={
                                    selectedId === item._id
                                }
                            >

                                <div className="history-item-header">

                                    <strong>
                                        #{item._id.slice(-8)}
                                    </strong>

                                    <StatusBadge
                                        status={item.status}
                                    />

                                </div>


                                <span className="history-date">

                                    {formatDate(item.createdAt)}

                                </span>


                                <span className="history-version">

                                    Version {item.version}

                                </span>

                            </button>
                        ))}

                    </div>
                )}

            </aside>


            {/* EXECUTION DETAILS */}

            <main className="monitor-main">


                {detailError && (

                    <div className="error-message" role="alert">

                        {detailError}

                    </div>
                )}


                {!selectedId ? (

                    <div className="monitor-empty">

                        <Activity size={36} />

                        <h3>No execution selected</h3>

                        <p>
                            Run a published workflow to view its execution.
                        </p>

                        <Link
                            className="btn-primary"
                            to={`/workflows/${id}`}
                        >
                            Open workflow builder
                        </Link>

                    </div>

                ) : !execution ? (

                    <div className="monitor-empty">

                        <p>Loading execution details...</p>

                    </div>

                ) : (

                    <>

                        {/* EXECUTION HEADER */}

                        <header className="monitor-header">

                            <div>

                                <h1>Execution details</h1>

                                <p className="execution-id">

                                    {execution._id}

                                </p>

                            </div>


                            <div className="monitor-header-status">

                                {!TERMINAL_STATES.has(
                                    execution.status
                                ) && (

                                    <span className="live-indicator">

                                        <span />

                                        Live

                                    </span>
                                )}

                                <StatusBadge
                                    status={execution.status}
                                />

                            </div>

                        </header>


                        {/* EXECUTION STATISTICS */}

                        <section className="execution-stats">

                            <div className="execution-stat-card">

                                <Clock size={18} />

                                <span>Duration</span>

                                <strong>

                                    {formatDuration(
                                        execution.startedAt,
                                        execution.completedAt
                                    )}

                                </strong>

                            </div>


                            <div className="execution-stat-card">

                                <Activity size={18} />

                                <span>Version</span>

                                <strong>
                                    V{execution.version}
                                </strong>

                            </div>


                            <div className="execution-stat-card">

                                <CheckCircle2 size={18} />

                                <span>Completed tasks</span>

                                <strong>{completedTasks}</strong>

                            </div>


                            <div className="execution-stat-card">

                                <XCircle size={18} />

                                <span>Failed tasks</span>

                                <strong>{failedTasks}</strong>

                            </div>


                            <div className="execution-stat-card">

                                <Activity size={18} />

                                <span>Recoveries</span>

                                <strong>
                                    {execution.recoveryCount ?? 0}
                                </strong>

                            </div>

                        </section>


                        {/* WORKER INFORMATION */}

                        <section className="execution-metadata">

                            <div>

                                <span>Started at</span>

                                <strong>
                                    {formatDate(execution.startedAt)}
                                </strong>

                            </div>


                            <div>

                                <span>Completed at</span>

                                <strong>
                                    {formatDate(execution.completedAt)}
                                </strong>

                            </div>


                            <div>

                                <span>Worker</span>

                                <strong>
                                    {execution.workerId || "Not assigned"}
                                </strong>

                            </div>

                        </section>


                        {execution.error && (

                            <div
                                className="error-message"
                                role="alert"
                            >

                                {execution.error}

                            </div>
                        )}


                        {/* TASK TABLE */}

                        <section className="task-panel">

                            <div className="task-panel-header">

                                <h2>Tasks</h2>

                                <span>{tasks.length} recorded</span>

                            </div>


                            {tasks.length === 0 ? (

                                <div className="monitor-empty">

                                    No tasks have started yet.

                                </div>

                            ) : (

                                <div className="task-table-scroll">

                                    <table className="task-table">

                                        <thead>

                                            <tr>
                                                <th>Node</th>
                                                <th>Status</th>
                                                <th>Attempts</th>
                                                <th>Duration</th>
                                            </tr>

                                        </thead>


                                        <tbody>

                                            {tasks.map(task => (

                                                <tr key={task._id}>

                                                    <td className="task-node-id">

                                                        {task.nodeId}

                                                    </td>


                                                    <td>

                                                        <StatusBadge
                                                            status={task.status}
                                                        />

                                                    </td>


                                                    <td>

                                                        <span className={
                                                            task.attempts > 1
                                                                ? "retried-count"
                                                                : ""
                                                        }>

                                                            {task.attempts ?? 0}

                                                        </span>

                                                    </td>


                                                    <td>

                                                        {formatDuration(
                                                            task.startedAt,
                                                            task.completedAt
                                                        )}

                                                    </td>

                                                </tr>
                                            ))}

                                        </tbody>

                                    </table>

                                </div>
                            )}

                        </section>


                        {/* EXECUTION INPUT AND OUTPUT */}

                        <section className="execution-data">

                            <h2>Execution data</h2>

                            <JsonViewer
                                title="Execution input"
                                value={execution.input}
                            />

                            <JsonViewer
                                title="Execution output"
                                value={execution.result}
                            />

                        </section>


                        {/* INDIVIDUAL TASK OUTPUTS */}

                        {tasks.length > 0 && (

                            <section className="execution-data">

                                <h2>Task data</h2>

                                {tasks.map(task => (

                                    <JsonViewer
                                        key={task._id}
                                        title={`${task.nodeId} — input / output`}
                                        value={{
                                            input: task.input,
                                            output: task.output,
                                            error: task.error
                                        }}
                                    />

                                ))}

                            </section>
                        )}

                    </>
                )}

            </main>

        </div>
    );
}