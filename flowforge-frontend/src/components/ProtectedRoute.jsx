import { Navigate } from "react-router-dom";

import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children }) {

    const { user, loading, authError } = useAuth();

    if (loading) {
        return (
            <div className="center-screen">
                Loading FlowForge...
            </div>
        );
    }

    if (authError) {
        return (
            <div className="center-screen">
                <div>
                    <p>{authError}</p>

                    <button
                        className="btn-primary"
                        onClick={() => window.location.reload()}
                    >
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    if (!user) {
        return <Navigate to="/login" replace />;
    }

    return children;
}