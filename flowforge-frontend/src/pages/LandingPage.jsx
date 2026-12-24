import { Link } from "react-router-dom";

import {
    Workflow,
    ArrowRight,
    GitBranch,
    Activity,
    ShieldCheck
} from "lucide-react";

export default function LandingPage() {

    return (

        <div className="landing-page">

            <nav className="navbar">

                <Link to="/" className="brand">

                    <span className="brand-icon">
                        <Workflow size={20} />
                    </span>

                    flowforge

                </Link>

                <div className="nav-actions">

                    <Link to="/login" className="nav-link">
                        Log in
                    </Link>

                    <Link
                        to="/register"
                        className="btn-dark"
                    >
                        Get started
                        <ArrowRight size={15} />
                    </Link>

                </div>

            </nav>

            <main className="landing-main">

                <section className="hero">

                    <div className="hero-content">

                        <h1>
                            Automate
                            <br />
                            the complex.
                            <br />

                            <span>
                                Control every step.
                            </span>
                        </h1>

                        <p>
                            Design, execute and monitor workflows
                            with parallel task processing, automatic
                            retries and fault-tolerant recovery.
                        </p>

                        <Link
                            to="/register"
                            className="btn-primary hero-button"
                        >
                            Build a workflow
                            <ArrowRight size={18} />
                        </Link>

                    </div>

                    <div className="workflow-preview">

                        <div className="preview-header">

                            <div className="window-controls">
                                <span />
                                <span />
                                <span />
                            </div>

                            <span>Example workflow</span>

                        </div>

                        <div className="preview-canvas">

                            <div className="preview-node trigger-node">

                                <span className="node-dot orange" />

                                Trigger

                            </div>

                            <div className="connector" />

                            <div className="branch-connector" />

                            <div className="preview-branches">

                                <div className="preview-node">

                                    <span className="node-dot" />

                                    Fetch data

                                </div>

                                <div className="preview-node">

                                    <span className="node-dot" />

                                    Transform

                                </div>

                            </div>

                            <div className="merge-connector" />

                            <div className="connector" />

                            <div className="preview-node merge-node">

                                <span className="node-dot orange" />

                                Merge results

                            </div>

                        </div>

                    </div>

                </section>

                <section className="feature-grid">

                    <article className="feature-card">

                        <GitBranch size={22} />

                        <h3>Parallel execution</h3>

                        <p>
                            Process independent tasks concurrently
                            while respecting workflow dependencies.
                        </p>

                    </article>

                    <article className="feature-card">

                        <ShieldCheck size={22} />

                        <h3>Fault tolerance</h3>

                        <p>
                            Recover interrupted workflows using
                            persistent checkpoints and worker leases.
                        </p>

                    </article>

                    <article className="feature-card">

                        <Activity size={22} />

                        <h3>Execution monitoring</h3>

                        <p>
                            Inspect task results, execution status,
                            retries and recovery history.
                        </p>

                    </article>

                </section>

            </main>

            <footer className="landing-footer">
                FlowForge — Workflow orchestration engine
            </footer>

        </div>
    );
}