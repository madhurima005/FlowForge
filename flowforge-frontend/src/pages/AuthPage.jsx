import { useState } from "react";

import {
    Link,
    Navigate,
    useNavigate
} from "react-router-dom";

import {
    Workflow,
    ArrowRight
} from "lucide-react";

import { useAuth } from "../context/AuthContext";

export default function AuthPage({ mode }) {

    const isRegister = mode === "register";

    const navigate = useNavigate();

    const {
        user,
        loading,
        login,
        register
    } = useAuth();

    const [form, setForm] = useState({
        name: "",
        email: "",
        password: ""
    });

    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const handleChange = (e) => {

        const { name, value } = e.target;

        setForm(previous => ({
            ...previous,
            [name]: value
        }));
    };

    const handleSubmit = async (e) => {

        e.preventDefault();

        setError("");
        setSubmitting(true);

        try {

            if (isRegister) {

                await register(form);

                navigate("/login", {
                    replace: true
                });

            } else {

                await login({
                    email: form.email,
                    password: form.password
                });

                navigate("/dashboard", {
                    replace: true
                });
            }

        } catch (error) {

            setError(
                error.response?.data?.message ||
                "Something went wrong. Please try again."
            );

        } finally {

            setSubmitting(false);
        }
    };

    if (!loading && user) {

        return <Navigate to="/dashboard" replace />;
    }

    return (

        <main className="auth-page">

            <aside className="auth-aside">

                <Link to="/" className="brand">

                    <span className="brand-icon">
                        <Workflow size={20} />
                    </span>

                    flowforge

                </Link>

                <div className="auth-aside-content">

                    <Workflow size={42} />

                    <h2>
                        Orchestrate
                        <br />
                        with
                        <br />
                        <span>confidence.</span>
                    </h2>

                </div>

                <p className="aside-footer">
                    Workflow orchestration engine
                </p>

            </aside>

            <section className="auth-content">

                <div className="auth-card">

                    <h1>
                        {isRegister
                            ? "Create your workspace."
                            : "Welcome back."}
                    </h1>

                    <p className="auth-description">
                        {isRegister
                            ? "Create an account to get started."
                            : "Log in to your workspace."}
                    </p>

                    {error && (

                        <div
                            className="error-message"
                            role="alert"
                        >
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit}>

                        {isRegister && (

                            <div className="form-group">

                                <label htmlFor="name">
                                    Full name
                                </label>

                                <input
                                    id="name"
                                    name="name"
                                    value={form.name}
                                    onChange={handleChange}
                                    placeholder="Your name"
                                    autoComplete="name"
                                    required
                                />

                            </div>
                        )}

                        <div className="form-group">

                            <label htmlFor="email">
                                Email address
                            </label>

                            <input
                                id="email"
                                type="email"
                                name="email"
                                value={form.email}
                                onChange={handleChange}
                                placeholder="you@example.com"
                                autoComplete="email"
                                required
                            />

                        </div>

                        <div className="form-group">

                            <label htmlFor="password">
                                Password
                            </label>

                            <input
                                id="password"
                                type="password"
                                name="password"
                                value={form.password}
                                onChange={handleChange}
                                placeholder="Enter password"
                                autoComplete={
                                    isRegister
                                        ? "new-password"
                                        : "current-password"
                                }
                                minLength={
                                    isRegister ? 8 : undefined
                                }
                                required
                            />

                        </div>

                        <button
                            type="submit"
                            className="btn-primary full-width"
                            disabled={submitting || loading}
                        >

                            {submitting
                                ? "Please wait..."
                                : isRegister
                                    ? "Create account"
                                    : "Log in"}

                            <ArrowRight size={17} />

                        </button>

                    </form>

                    <p className="auth-footer">

                        {isRegister
                            ? "Already have an account?"
                            : "New to FlowForge?"}

                        {" "}

                        <Link
                            to={
                                isRegister
                                    ? "/login"
                                    : "/register"
                            }
                        >
                            {isRegister
                                ? "Log in"
                                : "Create account"}
                        </Link>

                    </p>

                </div>

            </section>

        </main>
    );
}