import {
    NavLink,
    Outlet,
    useParams
} from "react-router-dom";

import {
    GitBranch,
    Activity
} from "lucide-react";

import "../pages/monitor.css";

export default function WorkflowLayout() {

    const { id } = useParams();

    return (

        <div className="workflow-shell">

            <nav className="workflow-tabs">

                <NavLink
                    to={`/workflows/${id}`}
                    end
                    className="workflow-tab"
                >

                    <GitBranch size={16} />

                    Builder

                </NavLink>


                <NavLink
                    to={`/workflows/${id}/executions`}
                    className="workflow-tab"
                >

                    <Activity size={16} />

                    Executions

                </NavLink>

            </nav>

            <Outlet />

        </div>
    );
}