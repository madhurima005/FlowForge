import {
    createContext,
    useContext,
    useEffect,
    useState
} from "react";

import api from "../api/axios";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {

    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState("");

    useEffect(() => {

        const controller = new AbortController();

        async function checkAuth() {

            try {

                const { data } = await api.get("/me", {
                    signal: controller.signal
                });

                setUser(data.user ?? data);

            } catch (error) {

                if (controller.signal.aborted) return;

                setUser(null);

                if (error.response?.status !== 401) {
                    setAuthError(
                        "Unable to connect to FlowForge."
                    );
                }

            } finally {

                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        checkAuth();

        return () => controller.abort();

    }, []);


    const login = async (credentials) => {

        const { data } = await api.post(
            "/auth/login",
            credentials
        );

        setUser(data.user ?? data);
        setAuthError("");

        return data;
    };


    const register = async (credentials) => {

        const { data } = await api.post(
            "/auth/register",
            credentials
        );

        return data;
    };


    const logout = async () => {

        await api.post("/auth/logout");

        setUser(null);
    };


    return (
        <AuthContext.Provider
            value={{
                user,
                loading,
                authError,
                login,
                register,
                logout
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {

    return useContext(AuthContext);
}