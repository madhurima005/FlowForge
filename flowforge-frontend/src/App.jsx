import {
    BrowserRouter,
    Routes,
    Route,
    Navigate
} from "react-router-dom";

import { AuthProvider } from "./context/AuthContext";

import ProtectedRoute from "./components/ProtectedRoute";
import WorkflowLayout from "./components/WorkflowLayout";

import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import Dashboard from "./pages/Dashboard";
import WorkflowBuilder from "./pages/WorkflowBuilder";
import ExecutionMonitor from "./pages/ExecutionMonitor";


export default function App() {

    return (

        <BrowserRouter>

            <AuthProvider>

                <Routes>

                    <Route
                        path="/"
                        element={<LandingPage />}
                    />


                    <Route
                        path="/login"
                        element={
                            <AuthPage
                                key="login"
                                mode="login"
                            />
                        }
                    />


                    <Route
                        path="/register"
                        element={
                            <AuthPage
                                key="register"
                                mode="register"
                            />
                        }
                    />


                    <Route
                        path="/dashboard"
                        element={
                            <ProtectedRoute>
                                <Dashboard />
                            </ProtectedRoute>
                        }
                    />


                    <Route
                        path="/workflows/:id"
                        element={
                            <ProtectedRoute>
                                <WorkflowLayout />
                            </ProtectedRoute>
                        }
                    >

                        <Route
                            index
                            element={<WorkflowBuilder />}
                        />

                        <Route
                            path="executions"
                            element={<ExecutionMonitor />}
                        />

                    </Route>


                    <Route
                        path="*"
                        element={<Navigate to="/" replace />}
                    />

                </Routes>

            </AuthProvider>

        </BrowserRouter>
    );
}